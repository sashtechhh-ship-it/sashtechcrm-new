"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/social/lib/db";
import { action, UserError } from "@/social/lib/action";
import { assert, requireUser } from "@/social/lib/session";
import { canManageAccounts } from "@/social/lib/permissions";
import { id } from "@/social/lib/validation/schemas";
import { createInvite } from "@/social/lib/invites";
import { env } from "@/social/lib/env";
import { logActivity } from "@/social/lib/activity";

export async function createConnectLink(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = z.object({ brandId: id, note: z.string().trim().max(120).optional(), days: z.number().int().min(1).max(30).default(7) }).parse(raw);
    assert(canManageAccounts(user, input.brandId), "Only Admins and this brand's Managers can send connect links.");
    const brand = await prisma.brand.findUnique({ where: { id: input.brandId } });
    if (!brand || brand.archived) throw new UserError("Pick an active brand.");
    const { invite, token } = await createInvite(brand.id, user.id, input.note, input.days);
    await logActivity({ userId: user.id, brandId: brand.id, action: "invite.created", summary: `${user.name} created a client connect link for ${brand.name}${input.note ? ` (${input.note})` : ""}`, targetType: "invite", targetId: invite.id });
    revalidatePath("/dashboard/social/accounts");
    return { url: `${env.appUrl}/social-connect/${token}`, expiresAt: invite.expiresAt.toISOString() };
  });
}

export async function revokeConnectLink(inviteId: string) {
  return action(async () => {
    const user = await requireUser();
    const invite = await prisma.connectInvite.findUnique({ where: { id: id.parse(inviteId) }, include: { brand: true } });
    if (!invite) throw new UserError("Link not found.");
    assert(canManageAccounts(user, invite.brandId));
    await prisma.connectInvite.update({ where: { id: invite.id }, data: { revokedAt: new Date() } });
    await logActivity({ userId: user.id, brandId: invite.brandId, action: "invite.revoked", summary: `${user.name} cancelled a client connect link for ${invite.brand.name}`, targetType: "invite", targetId: invite.id });
    revalidatePath("/dashboard/social/accounts");
    return null;
  });
}
