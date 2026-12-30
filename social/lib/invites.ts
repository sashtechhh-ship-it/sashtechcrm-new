import crypto from "node:crypto";
import { prisma } from "./db";
import { brandManagerIds, notify } from "./notifications";

// Client connect links. The link contains a random secret; we store only its
// SHA-256 hash, look links up by that hash, and check expiry/cancellation.

export const INVITE_DAYS = 7;
export const INVITE_COOKIE = "sp_invite";

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function createInvite(brandId: string, createdById: string, note?: string | null, days = INVITE_DAYS) {
  const token = crypto.randomBytes(24).toString("base64url");
  const invite = await prisma.connectInvite.create({
    data: { brandId, createdById, note: note?.trim() || null, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + days * 86400_000) },
  });
  return { invite, token };
}

/** The invite for this link if it is still usable, otherwise null. */
export async function findActiveInvite(token: string | null | undefined) {
  if (!token || token.length > 100 || !/^[\w-]+$/.test(token)) return null;
  const invite = await prisma.connectInvite.findUnique({ where: { tokenHash: hashToken(token) }, include: { brand: true } });
  if (!invite || invite.revokedAt || invite.expiresAt < new Date() || invite.brand.archived) return null;
  return invite;
}

/** Record that a client used their link, and tell the brand's Managers. */
export async function afterInviteUse(inviteId: string, brandId: string, names: string[]) {
  await prisma.connectInvite.update({ where: { id: inviteId }, data: { useCount: { increment: 1 }, lastUsedAt: new Date() } });
  const brand = await prisma.brand.findUnique({ where: { id: brandId } });
  await notify(
    await brandManagerIds(brandId),
    "account.connected",
    `A client connected ${names.join(", ")} to ${brand?.name ?? "a brand"} using a connect link.`,
    "/dashboard/social/accounts",
  );
}
