import type { Publisher } from "@/social/lib/publishing/engine";
import { beforeEach, describe, expect, it } from "vitest";
import { hasDb, makeFixture, resetDb, scheduledPost } from "./db-helpers";

// Simulates several scheduler workers running at the same time. Their queries
// run concurrently on separate pooled database connections, which is the same
// race two server processes would have. Every post/account pair must be
// published exactly once.
describe.skipIf(!hasDb)("scheduler locking (database)", async () => {
  const { prisma } = await import("@/social/lib/db");
  const engine = await import("@/social/lib/publishing/engine");
  beforeEach(resetDb);

  it("never claims the same post twice, even with concurrent workers", async () => {
    const { user, brand, accounts } = await makeFixture(4);
    for (let i = 0; i < 25; i++) await scheduledPost(brand.id, user.id, accounts.map((a) => a.id));

    // Step 1 in parallel: 5 workers try to queue the same due posts.
    const queued = await Promise.all(Array.from({ length: 5 }, () => engine.queueDuePosts()));
    const allQueued = queued.flat();
    expect(allQueued.length).toBe(25);
    expect(new Set(allQueued).size).toBe(25);

    // Step 2: 6 workers race to claim and publish.
    const publishCount = new Map<string, number>();
    const publisher: Publisher = async (targetId) => {
      publishCount.set(targetId, (publishCount.get(targetId) ?? 0) + 1);
      await new Promise((r) => setTimeout(r, 5));
      return { platformPostId: targetId, simulated: true };
    };
    const claimed: string[] = [];
    await Promise.all(
      Array.from({ length: 6 }, async (_x, w) => {
        const worker = `worker-${w}`;
        for (;;) {
          const ids = await engine.claimTargets(worker, new Date(), 10);
          if (ids.length === 0) {
            const left = await prisma.postTarget.count({ where: { status: { in: ["QUEUED", "PUBLISHING"] } } });
            if (left === 0) break;
            await new Promise((r) => setTimeout(r, 10));
            continue;
          }
          claimed.push(...ids);
          for (const id of ids) await engine.processTarget(id, worker, publisher);
        }
      }),
    );

    expect(claimed.length).toBe(100);
    expect(new Set(claimed).size).toBe(100);
    expect(Array.from(publishCount.values()).every((n) => n === 1)).toBe(true);
    expect(await prisma.post.count({ where: { status: "PUBLISHED" } })).toBe(25);
  });

  it("a worker can't finish a target another worker owns", async () => {
    const { user, brand, accounts } = await makeFixture(1);
    await scheduledPost(brand.id, user.id, [accounts[0].id]);
    await engine.queueDuePosts();
    const [id] = await engine.claimTargets("owner");
    let called = false;
    await engine.processTarget(id, "intruder", async () => {
      called = true;
      return { platformPostId: "x", simulated: true };
    });
    expect(called).toBe(false);
    expect((await prisma.postTarget.findUniqueOrThrow({ where: { id } })).status).toBe("PUBLISHING");
  });

  it("posts scheduled in the future are not picked up", async () => {
    const { user, brand, accounts } = await makeFixture(1);
    await scheduledPost(brand.id, user.id, [accounts[0].id], new Date(Date.now() + 3600_000));
    expect(await engine.queueDuePosts()).toEqual([]);
  });

  it("interrupted publishes are failed (not auto-retried) to avoid double posts", async () => {
    const { user, brand, accounts } = await makeFixture(1);
    const post = await scheduledPost(brand.id, user.id, [accounts[0].id]);
    await engine.queueDuePosts();
    const [id] = await engine.claimTargets("crashed");
    await prisma.postTarget.update({ where: { id }, data: { lockedAt: new Date(Date.now() - 60 * 60_000) } });
    await engine.recoverStaleLocks();
    expect((await prisma.postTarget.findUniqueOrThrow({ where: { id } })).status).toBe("FAILED");
    expect((await prisma.post.findUniqueOrThrow({ where: { id: post.id } })).status).toBe("FAILED");
  });
});
