import type { Publisher } from "@/social/lib/publishing/engine";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_RETRIES, decideAfterError, retryDelayMs } from "@/social/lib/publishing/retry";
import { PlatformError } from "@/social/lib/platforms/errors";
import { hasDb, makeFixture, resetDb, scheduledPost } from "./db-helpers";

describe("retry policy", () => {
  it("retries temporary errors up to 3 times with growing delays", () => {
    expect(MAX_RETRIES).toBe(3);
    expect(decideAfterError("temporary", 1)).toEqual({ action: "retry", delayMs: retryDelayMs(1) });
    expect(decideAfterError("temporary", 3).action).toBe("retry");
    expect(decideAfterError("temporary", 4).action).toBe("fail");
    expect(retryDelayMs(1)).toBeLessThan(retryDelayMs(2));
    expect(retryDelayMs(2)).toBeLessThan(retryDelayMs(3));
  });
  it("fails permanent and auth errors immediately", () => {
    expect(decideAfterError("permanent", 1).action).toBe("fail");
    expect(decideAfterError("auth", 1).action).toBe("fail");
  });
});

describe.skipIf(!hasDb)("engine retries (database)", async () => {
  const { prisma } = await import("@/social/lib/db");
  const engine = await import("@/social/lib/publishing/engine");
  beforeEach(resetDb);

  async function runOnce(publisher: Publisher, worker = "w1") {
    // Pretend the retry time has arrived.
    await prisma.postTarget.updateMany({ where: { status: "RETRY_WAIT" }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    await prisma.socialAccount.updateMany({ data: { lastPublishAt: null } });
    const ids = await engine.claimTargets(worker);
    for (const id of ids) await engine.processTarget(id, worker, publisher);
    return ids.length;
  }

  it("retries a temporary failure and then succeeds", async () => {
    const { user, brand, accounts } = await makeFixture(1);
    const post = await scheduledPost(brand.id, user.id, [accounts[0].id]);
    await engine.queueDuePosts();
    let calls = 0;
    const flaky: Publisher = async () => {
      calls++;
      if (calls < 3) throw new PlatformError("temporary", "busy");
      return { platformPostId: "p1", permalink: null, simulated: true };
    };
    await runOnce(flaky);
    let t = await prisma.postTarget.findFirstOrThrow({ where: { postId: post.id } });
    expect(t.status).toBe("RETRY_WAIT");
    expect(t.attempts).toBe(1);
    await runOnce(flaky);
    await runOnce(flaky);
    t = await prisma.postTarget.findFirstOrThrow({ where: { postId: post.id } });
    expect(t.status).toBe("PUBLISHED");
    expect(t.attempts).toBe(3);
    expect((await prisma.post.findUniqueOrThrow({ where: { id: post.id } })).status).toBe("PUBLISHED");
  });

  it("gives up after 1 try + 3 retries", async () => {
    const { user, brand, accounts } = await makeFixture(1);
    const post = await scheduledPost(brand.id, user.id, [accounts[0].id]);
    await engine.queueDuePosts();
    const alwaysBusy: Publisher = async () => {
      throw new PlatformError("temporary", "busy");
    };
    for (let i = 0; i < 6; i++) await runOnce(alwaysBusy);
    const t = await prisma.postTarget.findFirstOrThrow({ where: { postId: post.id } });
    expect(t.status).toBe("FAILED");
    expect(t.attempts).toBe(4);
    expect((await prisma.post.findUniqueOrThrow({ where: { id: post.id } })).status).toBe("FAILED");
  });

  it("fails permanent errors immediately with the platform message", async () => {
    const { user, brand, accounts } = await makeFixture(1);
    const post = await scheduledPost(brand.id, user.id, [accounts[0].id]);
    await engine.queueDuePosts();
    await runOnce(async () => {
      throw new PlatformError("permanent", "Image too large");
    });
    const t = await prisma.postTarget.findFirstOrThrow({ where: { postId: post.id } });
    expect(t.status).toBe("FAILED");
    expect(t.attempts).toBe(1);
    expect(t.errorMessage).toBe("Image too large");
  });

  it("one platform failing doesn't block the others (partly published)", async () => {
    const { user, brand, accounts } = await makeFixture(2);
    const post = await scheduledPost(brand.id, user.id, accounts.map((a) => a.id));
    await engine.queueDuePosts();
    const failSecond: Publisher = async (targetId) => {
      const t = await prisma.postTarget.findUniqueOrThrow({ where: { id: targetId } });
      if (t.accountId === accounts[1].id) throw new PlatformError("permanent", "nope");
      return { platformPostId: "ok", simulated: true };
    };
    await runOnce(failSecond);
    expect((await prisma.post.findUniqueOrThrow({ where: { id: post.id } })).status).toBe("PARTIALLY_PUBLISHED");
    // Retry button re-queues only the failed target.
    expect(await engine.retryTargets(post.id)).toBe(1);
    await runOnce(async () => ({ platformPostId: "ok2", simulated: true }));
    expect((await prisma.post.findUniqueOrThrow({ where: { id: post.id } })).status).toBe("PUBLISHED");
  });

  it("auth errors mark the account as needing reconnect", async () => {
    const { user, brand, accounts } = await makeFixture(1);
    await scheduledPost(brand.id, user.id, [accounts[0].id]);
    await engine.queueDuePosts();
    await runOnce(async () => {
      throw new PlatformError("auth", "token revoked");
    });
    expect((await prisma.socialAccount.findUniqueOrThrow({ where: { id: accounts[0].id } })).status).toBe("NEEDS_RECONNECT");
    expect(await prisma.notification.count({ where: { type: "account.needs_reconnect" } })).toBeGreaterThan(0);
  });
});
