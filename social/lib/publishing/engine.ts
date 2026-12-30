import { Prisma } from "@prisma/client";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { prisma } from "../db";
import { env } from "../env";
import { getAdapter } from "../platforms";
import { PlatformError, classifyUnknownError } from "../platforms/errors";
import { effectiveText, type PlatformKey } from "../platforms/rules";
import type { PublishInput, PublishResult } from "../platforms/types";
import { dryRunPublish } from "../platforms/dry-run";
import { ensureFreshToken, markNeedsReconnect } from "../accounts";
import { mediaUrl } from "../storage";
import { brandManagerIds, notify } from "../notifications";
import { logActivity } from "../activity";
import { decideAfterError } from "./retry";

// The publishing engine.
//
// HOW it avoids double-publishing, even with two server processes running:
// every step that "takes" work is a single conditional SQL UPDATE, e.g.
// "set status=PUBLISHING WHERE id=X AND status=QUEUED". PostgreSQL guarantees
// only one process can win that update; the other sees 0 rows and moves on.

export const WORKER_ID = `${os.hostname()}-${process.pid}-${randomUUID().slice(0, 6)}`;
// A publish runs inside one short server request (max ~60s on Vercel), so a
// lock older than this means that request was cut off.
const STALE_LOCK_MS = 5 * 60_000;

/** Step 1: due SCHEDULED posts become PUBLISHING and their targets QUEUED. */
export async function queueDuePosts(now = new Date()): Promise<string[]> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      UPDATE social."Post" SET status = 'PUBLISHING', "updatedAt" = ${now}
      WHERE id IN (
        SELECT id FROM social."Post"
        WHERE status = 'SCHEDULED' AND "scheduledAt" <= ${now}
        ORDER BY "scheduledAt" LIMIT 50
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id`;
    const ids = rows.map((r) => r.id);
    if (ids.length) {
      await tx.postTarget.updateMany({
        where: { postId: { in: ids }, status: "WAITING" },
        data: { status: "QUEUED", nextAttemptAt: now, attempts: 0, errorMessage: null },
      });
    }
    return ids;
  });
}

/**
 * Step 2: claim up to `limit` targets that are due, at most ONE per account
 * per round, and only if that account hasn't published in the last
 * PUBLISH_MIN_GAP_SECONDS. This spaces out bulk posting (rate limits).
 */
export async function claimTargets(workerId: string, now = new Date(), limit = 10): Promise<string[]> {
  const gapStart = new Date(now.getTime() - env.publishGapSeconds * 1000);
  const rows = await prisma.$queryRaw<{ id: string; accountId: string }[]>`
    UPDATE social."PostTarget" t
    SET status = 'PUBLISHING', "lockedAt" = ${now}, "lockedBy" = ${workerId}, "updatedAt" = ${now}
    WHERE t.id IN (
      SELECT DISTINCT ON (t2."accountId") t2.id
      FROM social."PostTarget" t2 JOIN social."SocialAccount" a ON a.id = t2."accountId"
      WHERE t2.status IN ('QUEUED', 'RETRY_WAIT') AND t2."nextAttemptAt" <= ${now}
        AND (a."lastPublishAt" IS NULL OR a."lastPublishAt" < ${gapStart})
      ORDER BY t2."accountId", t2."nextAttemptAt"
      LIMIT ${limit}
    )
    AND t.status IN ('QUEUED', 'RETRY_WAIT')
    RETURNING t.id, t."accountId"`;
  if (rows.length) {
    await prisma.socialAccount.updateMany({
      where: { id: { in: rows.map((r) => r.accountId) } },
      data: { lastPublishAt: now },
    });
  }
  return rows.map((r) => r.id);
}

/** The function that actually talks to the platform. Swappable in tests. */
export type Publisher = (targetId: string) => Promise<PublishResult & { simulated: boolean }>;

export const defaultPublisher: Publisher = async (targetId) => {
  const t = await prisma.postTarget.findUniqueOrThrow({
    where: { id: targetId },
    include: { account: true, post: { include: { media: { include: { media: true }, orderBy: { position: "asc" } } } } },
  });
  const platform = t.account.platform as PlatformKey;
  const input: PublishInput = {
    text: effectiveText(platform, t.post.text, (t.post.platformText ?? {}) as Record<string, string>),
    firstComment: t.post.firstComment,
    media: t.post.media.map(({ media: m }) => ({
      id: m.id,
      name: m.originalName,
      kind: m.kind,
      mimeType: m.mimeType,
      sizeBytes: m.sizeBytes,
      width: m.width,
      height: m.height,
      durationSec: m.durationSec,
      publicUrl: mediaUrl(m.storageKey),
    })),
    state: (t.platformState ?? null) as Record<string, unknown> | null,
  };

  if (env.publishMode === "dry-run") {
    return { ...(await dryRunPublish(targetId, platform, input)), simulated: true };
  }
  if (t.account.simulated) {
    throw new PlatformError("permanent", "This is a simulated (demo) account. Connect the real account on the Accounts page to publish live.");
  }
  if (t.account.status !== "CONNECTED") {
    throw new PlatformError("auth", "This account needs to be reconnected on the Accounts page.");
  }
  const creds = await ensureFreshToken(t.account);
  // Last safety net: re-validate right before sending.
  const issues = getAdapter(platform).validate(input);
  if (issues.length) throw new PlatformError("permanent", issues.map((i) => i.message).join(" "));
  return { ...(await getAdapter(platform).publish(creds, input)), simulated: false };
};

/** Step 3: publish one claimed target and record the outcome. */
export async function processTarget(targetId: string, workerId: string, publisher: Publisher = defaultPublisher) {
  const target = await prisma.postTarget.findUnique({ where: { id: targetId }, include: { account: true } });
  if (!target || target.status !== "PUBLISHING" || target.lockedBy !== workerId) return;
  const attempts = target.attempts + 1;
  const mine = { id: targetId, status: "PUBLISHING" as const, lockedBy: workerId };

  try {
    const r = await publisher(targetId);
    await prisma.postTarget.updateMany({
      where: mine,
      data: {
        status: "PUBLISHED",
        attempts,
        platformPostId: r.platformPostId,
        permalink: r.permalink ?? null,
        simulated: r.simulated,
        firstCommentError: r.firstCommentError ?? null,
        errorMessage: null,
        platformState: Prisma.DbNull,
        publishedAt: new Date(),
        lockedAt: null,
        lockedBy: null,
      },
    });
  } catch (e) {
    const err = classifyUnknownError(e);
    if (err.kind === "auth") await markNeedsReconnect(target.account, err.message);
    const decision = decideAfterError(err.kind, attempts);
    await prisma.postTarget.updateMany({
      where: mine,
      data:
        decision.action === "retry"
          ? {
              status: "RETRY_WAIT",
              attempts,
              nextAttemptAt: new Date(Date.now() + decision.delayMs),
              errorMessage: `${err.message} (attempt ${attempts}, retrying)`,
              lockedAt: null,
              lockedBy: null,
              ...(err.state ? { platformState: err.state as Prisma.InputJsonValue } : {}),
            }
          : { status: "FAILED", attempts, errorMessage: err.message.slice(0, 1000), lockedAt: null, lockedBy: null, platformState: Prisma.DbNull },
    });
  }
  await finalizePost(target.postId);
}

/** When every target is done, set the post's overall status (once) and notify. */
export async function finalizePost(postId: string) {
  const targets = await prisma.postTarget.findMany({ where: { postId }, include: { account: true } });
  if (targets.some((t) => ["WAITING", "QUEUED", "PUBLISHING", "RETRY_WAIT"].includes(t.status))) return;
  const ok = targets.filter((t) => t.status === "PUBLISHED");
  const status = ok.length === targets.length ? "PUBLISHED" : ok.length === 0 ? "FAILED" : "PARTIALLY_PUBLISHED";
  const res = await prisma.post.updateMany({
    where: { id: postId, status: "PUBLISHING" },
    data: { status, publishedAt: ok.length ? new Date() : null },
  });
  if (res.count !== 1) return; // someone else already finalized it

  const post = await prisma.post.findUniqueOrThrow({ where: { id: postId } });
  const simulated = ok.length > 0 && ok.every((t) => t.simulated);
  const failedNames = targets.filter((t) => t.status === "FAILED").map((t) => `${t.account.platform} (${t.account.name})`);
  const preview = post.text.slice(0, 50) || "(no text)";

  if (status === "PUBLISHED") {
    await logActivity({
      brandId: post.brandId,
      action: "post.published",
      summary: `Post "${preview}" published${simulated ? " (simulated)" : ""} to ${ok.length} account(s)`,
      targetType: "post",
      targetId: postId,
    });
  } else {
    const msg =
      status === "FAILED"
        ? `Post "${preview}" failed to publish.`
        : `Post "${preview}" was only partly published. Failed: ${failedNames.join(", ")}.`;
    await notify([post.authorId ?? "", ...(await brandManagerIds(post.brandId))], "post.failed", msg, `/dashboard/social/posts/${postId}`);
    await logActivity({ brandId: post.brandId, action: "post.failed", summary: msg, targetType: "post", targetId: postId });
  }
}

/** If a server crashed mid-publish, don't leave posts stuck forever. */
export async function recoverStaleLocks(now = new Date()) {
  const stale = await prisma.postTarget.findMany({
    where: { status: "PUBLISHING", lockedAt: { lt: new Date(now.getTime() - STALE_LOCK_MS) } },
    select: { id: true, postId: true },
  });
  for (const t of stale) {
    // We can't know if the platform received it, so we DON'T auto-retry (that
    // could double-post). A human checks the platform and presses Retry.
    const r = await prisma.postTarget.updateMany({
      where: { id: t.id, status: "PUBLISHING" },
      data: {
        status: "FAILED",
        lockedAt: null,
        lockedBy: null,
        errorMessage: "Publishing was interrupted (the server request ran out of time). Check the platform before pressing Retry, so it isn't posted twice.",
      },
    });
    if (r.count) await finalizePost(t.postId);
  }
}

/** Make a post's targets ready to publish at its scheduled time. */
export async function armTargets(tx: Prisma.TransactionClient, postId: string) {
  await tx.postTarget.updateMany({
    where: { postId, status: { not: "PUBLISHED" } },
    data: { status: "WAITING", attempts: 0, nextAttemptAt: null, errorMessage: null, lockedAt: null, lockedBy: null, platformState: Prisma.DbNull },
  });
}

/** Retry button: put failed targets back in the queue right away. */
export async function retryTargets(postId: string, targetIds?: string[]) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.postTarget.updateMany({
      where: { postId, status: "FAILED", ...(targetIds ? { id: { in: targetIds } } : {}) },
      data: { status: "QUEUED", attempts: 0, nextAttemptAt: new Date(), errorMessage: null, platformState: Prisma.DbNull },
    });
    if (r.count) {
      await tx.post.update({ where: { id: postId }, data: { status: "PUBLISHING" } });
    }
    return r.count;
  });
}
