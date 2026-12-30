"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/social/lib/db";
import { action, UserError } from "@/social/lib/action";
import { assert, requireUser } from "@/social/lib/session";
import { canManageAccounts } from "@/social/lib/permissions";
import { id, platform } from "@/social/lib/validation/schemas";
import { env } from "@/social/lib/env";
import { decryptJson } from "@/social/lib/crypto";
import { saveCandidates } from "@/social/lib/accounts";
import { simulatedCandidate } from "@/social/lib/platforms/dry-run";
import type { ConnectResult } from "@/social/lib/platforms/types";
import { logActivity } from "@/social/lib/activity";

/** Dry-run mode only: add a fake account so the whole flow can be tested. */
export async function connectSimulated(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = z.object({ brandId: id, platform, label: z.string().max(80).optional() }).parse(raw);
    assert(canManageAccounts(user, input.brandId));
    if (env.publishMode !== "dry-run") throw new UserError("Simulated accounts are only available in dry-run mode (SOCIAL_PUBLISH_MODE=dry-run).");
    await saveCandidates(input.brandId, user.id, [simulatedCandidate(input.platform, input.label)], true);
    revalidatePath("/dashboard/social/accounts");
    return null;
  });
}

/** After OAuth: connect the accounts the user ticked. */
export async function confirmConnection(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = z.object({ pendingId: id, externalIds: z.array(z.string().max(100)).min(1, "Tick at least one account.") }).parse(raw);
    const pending = await prisma.pendingConnection.findUnique({ where: { id: input.pendingId } });
    if (!pending || pending.userId !== user.id || Date.now() - pending.createdAt.getTime() > 30 * 60_000) {
      throw new UserError("This connection request expired. Please click Connect again.");
    }
    assert(canManageAccounts(user, pending.brandId));
    const result = decryptJson<ConnectResult>(pending.payloadEnc);
    const chosen = result.candidates.filter((c) => input.externalIds.includes(c.externalId));
    await saveCandidates(pending.brandId, user.id, chosen);
    await prisma.pendingConnection.delete({ where: { id: pending.id } });
    revalidatePath("/dashboard/social/accounts");
    return { count: chosen.length };
  });
}

export async function disconnectAccount(accountId: string) {
  return action(async () => {
    const user = await requireUser();
    const acc = await prisma.socialAccount.findUnique({ where: { id: id.parse(accountId) } });
    if (!acc) throw new UserError("Account not found.");
    assert(canManageAccounts(user, acc.brandId));
    const active = await prisma.postTarget.count({ where: { accountId: acc.id, status: "PUBLISHING" } });
    if (active) throw new UserError("This account is publishing right now. Try again in a minute.");
    // Deleting the account deletes its stored (encrypted) tokens. Posts that
    // targeted only this account lose that target; published history stays in the activity log.
    await prisma.socialAccount.delete({ where: { id: acc.id } });
    await logActivity({ userId: user.id, brandId: acc.brandId, action: "account.disconnected", summary: `${user.name} disconnected ${acc.platform} account ${acc.name}`, targetType: "account", targetId: acc.id });
    revalidatePath("/dashboard/social/accounts");
    return null;
  });
}

const slotSchema = z.object({
  accountId: id,
  dayOfWeek: z.number().int().min(0).max(6),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 09:30."),
});

export async function addSlot(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = slotSchema.parse(raw);
    const acc = await prisma.socialAccount.findUnique({ where: { id: input.accountId } });
    if (!acc) throw new UserError("Account not found.");
    assert(canManageAccounts(user, acc.brandId));
    await prisma.postingSlot.upsert({
      where: { accountId_dayOfWeek_time: input },
      create: input,
      update: {},
    });
    revalidatePath("/dashboard/social/accounts");
    return null;
  });
}

export async function removeSlot(slotId: string) {
  return action(async () => {
    const user = await requireUser();
    const slot = await prisma.postingSlot.findUnique({ where: { id: id.parse(slotId) }, include: { account: true } });
    if (!slot) throw new UserError("Slot not found.");
    assert(canManageAccounts(user, slot.account.brandId));
    await prisma.postingSlot.delete({ where: { id: slot.id } });
    revalidatePath("/dashboard/social/accounts");
    return null;
  });
}
