"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/social/lib/db";
import { action, UserError } from "@/social/lib/action";
import { assert, requireUser } from "@/social/lib/session";
import {
  canApprove,
  canCreatePost,
  canDeletePost,
  canEditPostWithBrand,
  canPublishDirectly,
  canRetryPost,
  canViewBrand,
} from "@/social/lib/permissions";
import { postInput, localDateTime, id as idSchema } from "@/social/lib/validation/schemas";
import { effectiveText, validateFor, type PlatformKey } from "@/social/lib/platforms/rules";
import { localInputToUtc } from "@/social/lib/tz";
import { nextFreeSlot } from "@/social/lib/publishing/slots";
import { armTargets, retryTargets } from "@/social/lib/publishing/engine";
import { kick } from "@/social/lib/publishing/scheduler";
import { logActivity } from "@/social/lib/activity";
import { brandManagerIds, notify } from "@/social/lib/notifications";

const preview = (t: string) => (t.trim().slice(0, 50) || "(no text)").replace(/\s+/g, " ");

function revalidateAll() {
  for (const p of ["/dashboard/social/posts", "/dashboard/social/calendar", "/dashboard/social/approvals", "/dashboard/social/compose"]) revalidatePath(p);
}

async function loadPost(postId: string) {
  const post = await prisma.post.findUnique({ where: { id: postId }, include: { brand: true } });
  if (!post) throw new UserError("This post no longer exists.");
  return post;
}

/** Validates content against every selected platform; throws a readable list. */
async function validateContent(
  accountIds: string[],
  brandId: string,
  text: string,
  platformText: Partial<Record<PlatformKey, string>>,
  mediaIds: string[],
  firstComment: string | null | undefined,
  requireConnected: boolean,
) {
  const accounts = await prisma.socialAccount.findMany({ where: { id: { in: accountIds }, brandId } });
  if (accounts.length !== accountIds.length) throw new UserError("One of the selected accounts doesn't belong to this brand.");
  if (requireConnected) {
    const broken = accounts.filter((a) => a.status !== "CONNECTED");
    if (broken.length) throw new UserError(`Reconnect ${broken.map((a) => a.name).join(", ")} on the Accounts page first.`);
  }
  const mediaRows = await prisma.mediaAsset.findMany({ where: { id: { in: mediaIds }, brandId } });
  if (mediaRows.length !== mediaIds.length) throw new UserError("One of the selected media files doesn't belong to this brand.");
  const media = mediaIds.map((mid) => {
    const m = mediaRows.find((r) => r.id === mid)!;
    return { id: m.id, name: m.originalName, kind: m.kind, mimeType: m.mimeType, sizeBytes: m.sizeBytes, width: m.width, height: m.height, durationSec: m.durationSec };
  });
  const platforms = Array.from(new Set(accounts.map((a) => a.platform as PlatformKey)));
  const issues = platforms.flatMap((p) => validateFor(p, { text: effectiveText(p, text, platformText), media, firstComment }));
  if (issues.length) throw new UserError(issues.map((i) => `• ${i.message}`).join("\n"));
  return accounts;
}

export async function savePost(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = postInput.parse(raw);
    const brand = await prisma.brand.findUnique({ where: { id: input.brandId } });
    if (!brand || brand.archived) throw new UserError("Pick an active brand.");
    assert(canCreatePost(user, brand.id));

    const existing = input.id ? await loadPost(input.id) : null;
    if (existing) {
      assert(existing.brandId === brand.id, "A post can't be moved to another brand. Duplicate it instead.");
      assert(canEditPostWithBrand(user, existing, brand), "You can't edit this post (it may be published, publishing, or not yours).");
    }

    const isFinal = input.intent !== "draft";
    if (isFinal && input.accountIds.length === 0) throw new UserError("Choose at least one account to post to.");
    if (input.intent === "draft") {
      // Drafts only need to belong to the brand; content checks happen on submit.
      const count = await prisma.socialAccount.count({ where: { id: { in: input.accountIds }, brandId: brand.id } });
      if (count !== input.accountIds.length) throw new UserError("One of the selected accounts doesn't belong to this brand.");
      const mcount = await prisma.mediaAsset.count({ where: { id: { in: input.mediaIds }, brandId: brand.id } });
      if (mcount !== input.mediaIds.length) throw new UserError("One of the selected media files doesn't belong to this brand.");
    } else {
      await validateContent(input.accountIds, brand.id, input.text, input.platformText, input.mediaIds, input.firstComment, input.intent !== "submit");
    }

    const direct = ["schedule", "now", "queue"].includes(input.intent);
    if (direct) assert(canPublishDirectly(user, brand), "Your posts need approval. Use “Submit for approval”.");

    let scheduledAt: Date | null = input.scheduledLocal ? localInputToUtc(input.scheduledLocal, brand.timezone) : null;
    if (input.intent === "schedule") {
      if (!scheduledAt) throw new UserError("Pick a date and time to schedule.");
      if (scheduledAt.getTime() < Date.now() - 60_000) throw new UserError("That time is in the past. Pick a future time or use “Publish now”.");
    }
    if (input.intent === "now") scheduledAt = new Date();
    if (input.intent === "queue") {
      scheduledAt = await nextFreeSlot(input.accountIds, brand.timezone, existing?.id);
      if (!scheduledAt) throw new UserError("No free posting slot found. A Manager can add weekly time slots on the Accounts page.");
    }

    const status = input.intent === "draft" ? "DRAFT" : input.intent === "submit" ? "PENDING_APPROVAL" : "SCHEDULED";
    const approving = direct && existing?.status === "PENDING_APPROVAL" && canApprove(user, brand.id);
    const platformText = Object.fromEntries(Object.entries(input.platformText).filter(([, v]) => v && v.trim()));

    const post = await prisma.$transaction(async (tx) => {
      const data = {
        text: input.text,
        platformText,
        firstComment: input.firstComment?.trim() || null,
        scheduledAt,
        status,
        ...(input.intent === "submit" ? { rejectionComment: null } : {}),
        ...(direct ? { approvedById: user.id, approvedAt: new Date() } : {}),
      } as const;
      const p = existing
        ? await tx.post.update({ where: { id: existing.id }, data })
        : await tx.post.create({ data: { ...data, brandId: brand.id, authorId: user.id } });
      await tx.postMedia.deleteMany({ where: { postId: p.id } });
      if (input.mediaIds.length) {
        await tx.postMedia.createMany({ data: input.mediaIds.map((mediaId, position) => ({ postId: p.id, mediaId, position })) });
      }
      await tx.postTarget.deleteMany({ where: { postId: p.id, accountId: { notIn: input.accountIds } } });
      const have = await tx.postTarget.findMany({ where: { postId: p.id }, select: { accountId: true } });
      const missing = input.accountIds.filter((a) => !have.some((h) => h.accountId === a));
      if (missing.length) await tx.postTarget.createMany({ data: missing.map((accountId) => ({ postId: p.id, accountId })) });
      await armTargets(tx, p.id);
      return p;
    });

    const verb = { draft: "saved as draft", submit: "submitted for approval", schedule: "scheduled", now: "set to publish now", queue: "added to the queue" }[input.intent];
    await logActivity({
      userId: user.id,
      brandId: brand.id,
      action: existing ? "post.edited" : "post.created",
      summary: `${user.name} ${existing ? "edited" : "created"} post "${preview(input.text)}" (${verb})`,
      targetType: "post",
      targetId: post.id,
    });
    if (input.intent === "submit") {
      await notify(
        (await brandManagerIds(brand.id)).filter((u) => u !== user.id),
        "post.awaiting_approval",
        `${user.name} submitted a post for ${brand.name}: "${preview(input.text)}"`,
        "/dashboard/social/approvals",
      );
    }
    if (approving && existing?.authorId && existing.authorId !== user.id) {
      await notify([existing.authorId], "post.approved", `Your post "${preview(input.text)}" was approved by ${user.name}.`, `/dashboard/social/posts/${post.id}`);
      await logActivity({ userId: user.id, brandId: brand.id, action: "post.approved", summary: `${user.name} approved post "${preview(input.text)}"`, targetType: "post", targetId: post.id });
    }
    if (input.intent === "now") kick();
    revalidateAll();
    return { id: post.id, status, scheduledAt: scheduledAt?.toISOString() ?? null, message: `Post ${verb}.` };
  });
}

const approveSchema = z.object({
  postId: idSchema,
  mode: z.enum(["proposed", "now", "queue", "at"]),
  local: localDateTime.optional().nullable(),
});

export async function approvePost(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = approveSchema.parse(raw);
    const post = await prisma.post.findUnique({
      where: { id: input.postId },
      include: { brand: true, targets: true, media: { orderBy: { position: "asc" } } },
    });
    if (!post) throw new UserError("This post no longer exists.");
    assert(canApprove(user, post.brandId));
    if (post.status !== "PENDING_APPROVAL") throw new UserError("This post is no longer waiting for approval.");
    await validateContent(
      post.targets.map((t) => t.accountId),
      post.brandId,
      post.text,
      post.platformText as Record<string, string>,
      post.media.map((m) => m.mediaId),
      post.firstComment,
      true,
    );

    let when: Date | null;
    if (input.mode === "now") when = new Date();
    else if (input.mode === "queue") when = await nextFreeSlot(post.targets.map((t) => t.accountId), post.brand.timezone, post.id);
    else if (input.mode === "at") when = input.local ? localInputToUtc(input.local, post.brand.timezone) : null;
    else when = post.scheduledAt;
    if (!when) throw new UserError(input.mode === "queue" ? "No free posting slot found for these accounts." : "Pick a time for this post.");
    if (input.mode !== "now" && when.getTime() < Date.now() - 60_000) throw new UserError("The proposed time has passed. Pick a new time or publish now.");

    const res = await prisma.$transaction(async (tx) => {
      const r = await tx.post.updateMany({
        where: { id: post.id, status: "PENDING_APPROVAL" },
        data: { status: "SCHEDULED", scheduledAt: when, approvedById: user.id, approvedAt: new Date(), rejectionComment: null },
      });
      if (r.count) await armTargets(tx, post.id);
      return r.count;
    });
    if (!res) throw new UserError("Someone else already handled this post.");

    if (post.authorId && post.authorId !== user.id) {
      await notify([post.authorId], "post.approved", `Your post "${preview(post.text)}" was approved by ${user.name}.`, `/dashboard/social/posts/${post.id}`);
    }
    await logActivity({ userId: user.id, brandId: post.brandId, action: "post.approved", summary: `${user.name} approved post "${preview(post.text)}"`, targetType: "post", targetId: post.id });
    if (input.mode === "now") kick();
    revalidateAll();
    return { scheduledAt: when.toISOString() };
  });
}

export async function rejectPost(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = z.object({ postId: idSchema, comment: z.string().trim().min(3, "Please explain what needs to change.").max(2000) }).parse(raw);
    const post = await loadPost(input.postId);
    assert(canApprove(user, post.brandId));
    const r = await prisma.post.updateMany({
      where: { id: post.id, status: "PENDING_APPROVAL" },
      data: { status: "REJECTED", rejectionComment: input.comment },
    });
    if (!r.count) throw new UserError("This post is no longer waiting for approval.");
    if (post.authorId) {
      await notify([post.authorId], "post.rejected", `${user.name} rejected your post "${preview(post.text)}": ${input.comment}`, `/dashboard/social/compose?id=${post.id}`);
    }
    await logActivity({ userId: user.id, brandId: post.brandId, action: "post.rejected", summary: `${user.name} rejected post "${preview(post.text)}": ${input.comment}`, targetType: "post", targetId: post.id });
    revalidateAll();
    return null;
  });
}

export async function deletePost(postId: string) {
  return action(async () => {
    const user = await requireUser();
    const post = await loadPost(idSchema.parse(postId));
    assert(canDeletePost(user, post), "You can't delete this post.");
    await prisma.post.delete({ where: { id: post.id } });
    await logActivity({
      userId: user.id,
      brandId: post.brandId,
      action: "post.deleted",
      summary: `${user.name} deleted post "${preview(post.text)}"${post.status === "PUBLISHED" ? " from the tool (it stays live on the platforms)" : ""}`,
      targetType: "post",
      targetId: post.id,
    });
    revalidateAll();
    return null;
  });
}

export async function duplicatePost(postId: string) {
  return action(async () => {
    const user = await requireUser();
    const src = await prisma.post.findUnique({ where: { id: idSchema.parse(postId) }, include: { media: true, targets: { include: { account: true } } } });
    if (!src) throw new UserError("This post no longer exists.");
    assert(canCreatePost(user, src.brandId));
    const copy = await createCopy(src, src.targets.map((t) => t.accountId), user.id);
    await logActivity({ userId: user.id, brandId: src.brandId, action: "post.created", summary: `${user.name} duplicated post "${preview(src.text)}"`, targetType: "post", targetId: copy.id });
    revalidateAll();
    return { id: copy.id };
  });
}

async function createCopy(
  src: { brandId: string; text: string; platformText: unknown; firstComment: string | null; media: { mediaId: string; position: number }[] },
  accountIds: string[],
  authorId: string,
) {
  return prisma.post.create({
    data: {
      brandId: src.brandId,
      authorId,
      status: "DRAFT",
      text: src.text,
      platformText: (src.platformText ?? {}) as object,
      firstComment: src.firstComment,
      media: { create: src.media.map((m) => ({ mediaId: m.mediaId, position: m.position })) },
      targets: { create: accountIds.map((accountId) => ({ accountId })) },
    },
  });
}

/** Drag-and-drop on the calendar. */
export async function reschedulePost(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = z.object({ postId: idSchema, scheduledAt: z.string().datetime() }).parse(raw);
    const post = await loadPost(input.postId);
    assert(canEditPostWithBrand(user, post, post.brand), "You can't move this post.");
    if (!["DRAFT", "PENDING_APPROVAL", "SCHEDULED", "REJECTED"].includes(post.status)) throw new UserError("Only posts that aren't published yet can be moved.");
    const when = new Date(input.scheduledAt);
    if (when.getTime() < Date.now() - 60_000) throw new UserError("You can't move a post into the past.");
    const r = await prisma.post.updateMany({ where: { id: post.id, status: post.status }, data: { scheduledAt: when } });
    if (!r.count) throw new UserError("This post changed meanwhile. Refresh and try again.");
    await logActivity({ userId: user.id, brandId: post.brandId, action: "post.rescheduled", summary: `${user.name} moved post "${preview(post.text)}" to ${when.toISOString()}`, targetType: "post", targetId: post.id });
    revalidateAll();
    return null;
  });
}

export async function retryPost(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = z.object({ postId: idSchema, targetIds: z.array(idSchema).optional() }).parse(raw);
    const post = await loadPost(input.postId);
    assert(canRetryPost(user, post, post.brand), "You can't retry this post.");
    if (!["FAILED", "PARTIALLY_PUBLISHED", "PUBLISHING"].includes(post.status)) throw new UserError("Only failed posts can be retried.");
    const count = await retryTargets(post.id, input.targetIds);
    if (!count) throw new UserError("There's nothing to retry.");
    await logActivity({ userId: user.id, brandId: post.brandId, action: "post.retried", summary: `${user.name} retried post "${preview(post.text)}"`, targetType: "post", targetId: post.id });
    kick();
    revalidateAll();
    return null;
  });
}

/**
 * "Fix & reschedule": a fully failed post goes back to draft for editing.
 * A partly published post is copied as a new draft containing only the failed
 * accounts, so nothing gets posted twice.
 */
export async function fixAndReschedule(postId: string) {
  return action(async () => {
    const user = await requireUser();
    const post = await prisma.post.findUnique({ where: { id: idSchema.parse(postId) }, include: { brand: true, media: true, targets: true } });
    if (!post) throw new UserError("This post no longer exists.");
    if (post.status === "FAILED") {
      assert(canEditPostWithBrand(user, post, post.brand), "You can't edit this post.");
      await prisma.$transaction(async (tx) => {
        await tx.post.update({ where: { id: post.id }, data: { status: "DRAFT" } });
        await armTargets(tx, post.id);
      });
      revalidateAll();
      return { id: post.id };
    }
    if (post.status === "PARTIALLY_PUBLISHED") {
      assert(canCreatePost(user, post.brandId));
      const failed = post.targets.filter((t) => t.status === "FAILED").map((t) => t.accountId);
      const copy = await createCopy(post, failed, user.id);
      await logActivity({ userId: user.id, brandId: post.brandId, action: "post.created", summary: `${user.name} created a fix-up draft for the failed accounts of "${preview(post.text)}"`, targetType: "post", targetId: copy.id });
      revalidateAll();
      return { id: copy.id };
    }
    throw new UserError("Only failed posts can be fixed and rescheduled.");
  });
}

/** Used by the composer when an editor opens an existing post. */
export async function canUserSeePost(postId: string) {
  const user = await requireUser();
  const post = await prisma.post.findUnique({ where: { id: postId }, select: { brandId: true } });
  return Boolean(post && canViewBrand(user, post.brandId));
}
