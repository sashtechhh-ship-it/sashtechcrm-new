"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/social/lib/db";
import { action, UserError } from "@/social/lib/action";
import { assert, requireUser } from "@/social/lib/session";
import { assignableRoles, canChangeUserBrand, canCreateUser, canManageUser, canViewTeam } from "@/social/lib/permissions";
import { email, id, personName, role } from "@/social/lib/validation/schemas";
import { logActivity } from "@/social/lib/activity";

async function targetUser(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, include: { brands: true } });
  if (!u) throw new UserError("User not found.");
  return { ...u, brandIds: u.brands.map((b) => b.brandId) };
}

export async function createUser(raw: unknown) {
  return action(async () => {
    const actor = await requireUser();
    assert(canViewTeam(actor));
    const input = z.object({ email, name: personName, role, brandIds: z.array(id).max(200) }).parse(raw);
    assert(canCreateUser(actor, input.role, input.brandIds), "You can't create a user with that role or in those brands.");
    if (await prisma.user.findUnique({ where: { email: input.email } })) throw new UserError("A user with this email already exists.");
    const brands = await prisma.brand.count({ where: { id: { in: input.brandIds } } });
    if (brands !== input.brandIds.length) throw new UserError("One of the brands doesn't exist.");
    // No password here: people open Social Posting with their normal CRM
    // login, matched by this email address.
    const user = await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        role: input.role,
        brands: { create: input.brandIds.map((brandId) => ({ brandId })) },
      },
    });
    await logActivity({ userId: actor.id, action: "user.created", summary: `${actor.name} created user ${user.email} (${user.role})`, targetType: "user", targetId: user.id });
    revalidatePath("/dashboard/social/team");
    return null;
  });
}

export async function updateUser(raw: unknown) {
  return action(async () => {
    const actor = await requireUser();
    const input = z.object({ userId: id, name: personName, role, brandIds: z.array(id).max(200) }).parse(raw);
    const target = await targetUser(input.userId);
    assert(canManageUser(actor, target), "You can't edit this user.");

    if (input.role !== target.role) {
      assert(assignableRoles(actor).includes(input.role), "You can't give that role.");
      if (target.role === "ADMIN" && input.role !== "ADMIN") {
        const admins = await prisma.user.count({ where: { role: "ADMIN", active: true } });
        if (admins <= 1) throw new UserError("You can't remove the last active Admin.");
      }
    }
    const added = input.brandIds.filter((b) => !target.brandIds.includes(b));
    const removed = target.brandIds.filter((b) => !input.brandIds.includes(b));
    for (const b of [...added, ...removed]) assert(canChangeUserBrand(actor, { ...target, role: input.role }, b), "You can only change brands you manage.");
    if (actor.role === "MANAGER" && input.brandIds.length === 0) throw new UserError("Keep the user in at least one of your brands, or ask an Admin to remove them.");

    await prisma.$transaction([
      prisma.user.update({ where: { id: target.id }, data: { name: input.name, role: input.role } }),
      prisma.brandMember.deleteMany({ where: { userId: target.id, brandId: { in: removed } } }),
      prisma.brandMember.createMany({ data: added.map((brandId) => ({ userId: target.id, brandId })), skipDuplicates: true }),
    ]);
    const changes = [
      input.role !== target.role ? `role ${target.role} → ${input.role}` : "",
      added.length ? `added to ${added.length} brand(s)` : "",
      removed.length ? `removed from ${removed.length} brand(s)` : "",
    ].filter(Boolean);
    await logActivity({
      userId: actor.id,
      action: input.role !== target.role ? "user.role_changed" : "user.updated",
      summary: `${actor.name} updated ${target.email}${changes.length ? ": " + changes.join(", ") : ""}`,
      targetType: "user",
      targetId: target.id,
    });
    revalidatePath("/dashboard/social/team");
    return null;
  });
}

export async function setUserActive(raw: unknown) {
  return action(async () => {
    const actor = await requireUser();
    const input = z.object({ userId: id, active: z.boolean() }).parse(raw);
    const target = await targetUser(input.userId);
    assert(canManageUser(actor, target), "You can't change this user.");
    if (!input.active && target.role === "ADMIN") {
      const admins = await prisma.user.count({ where: { role: "ADMIN", active: true } });
      if (admins <= 1) throw new UserError("You can't deactivate the last active Admin.");
    }
    await prisma.user.update({ where: { id: target.id }, data: { active: input.active } });
    await logActivity({
      userId: actor.id,
      action: input.active ? "user.reactivated" : "user.deactivated",
      summary: `${actor.name} ${input.active ? "reactivated" : "deactivated"} ${target.email}`,
      targetType: "user",
      targetId: target.id,
    });
    revalidatePath("/dashboard/social/team");
    return null;
  });
}
