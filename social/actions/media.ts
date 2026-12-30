"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/social/lib/db";
import { action, UserError } from "@/social/lib/action";
import { assert, requireUser } from "@/social/lib/session";
import { canDeleteMedia } from "@/social/lib/permissions";
import { id } from "@/social/lib/validation/schemas";
import { getStorage, mediaUrl } from "@/social/lib/storage";
import { logActivity } from "@/social/lib/activity";

export async function deleteMedia(mediaId: string) {
  return action(async () => {
    const user = await requireUser();
    const m = await prisma.mediaAsset.findUnique({
      where: { id: id.parse(mediaId) },
      include: { posts: { include: { post: { select: { status: true } } } } },
    });
    if (!m) throw new UserError("File not found.");
    assert(canDeleteMedia(user, m.brandId, m.uploadedById), "You can only delete files you uploaded.");
    // A file that a not-yet-published post still needs must not disappear,
    // otherwise that post would fail at publish time.
    const pending = m.posts.filter((p) => !["PUBLISHED", "PARTIALLY_PUBLISHED", "FAILED"].includes(p.post.status));
    if (pending.length) throw new UserError(`This file is used by ${pending.length} post(s) that aren't published yet. Remove it from those posts first.`);
    await prisma.$transaction([prisma.postMedia.deleteMany({ where: { mediaId: m.id } }), prisma.mediaAsset.delete({ where: { id: m.id } })]);
    await getStorage().delete(m.storageKey);
    await logActivity({ userId: user.id, brandId: m.brandId, action: "media.deleted", summary: `${user.name} deleted file ${m.originalName}`, targetType: "media", targetId: m.id });
    revalidatePath("/dashboard/social/media");
    return null;
  });
}

/** Media library listing for the composer's "Choose from library" window. */
export async function listMedia(raw: { brandId: string; q?: string }) {
  return action(async () => {
    const user = await requireUser();
    const brandId = id.parse(raw.brandId);
    const { canViewBrand } = await import("@/social/lib/permissions");
    assert(canViewBrand(user, brandId));
    const q = (raw.q ?? "").slice(0, 100);
    const rows = await prisma.mediaAsset.findMany({
      where: { brandId, ...(q ? { originalName: { contains: q, mode: "insensitive" as const } } : {}) },
      orderBy: { createdAt: "desc" },
      take: 120,
    });
    return rows.map((m) => ({
      id: m.id,
      name: m.originalName,
      kind: m.kind,
      mimeType: m.mimeType,
      sizeBytes: m.sizeBytes,
      width: m.width,
      height: m.height,
      durationSec: m.durationSec,
      url: mediaUrl(m.storageKey),
    }));
  });
}
