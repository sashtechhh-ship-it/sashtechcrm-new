"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { prisma } from "@/social/lib/db";
import { action, UserError } from "@/social/lib/action";
import { BRAND_COOKIE, assert, requireUser } from "@/social/lib/session";
import { canArchiveBrand, canCreateBrand, canManageBrand, canViewBrand } from "@/social/lib/permissions";
import { id, timezone } from "@/social/lib/validation/schemas";
import { getSettings } from "@/social/lib/settings";
import { logActivity } from "@/social/lib/activity";
import { getStorage } from "@/social/lib/storage";

const brandFields = z.object({
  name: z.string().trim().min(1, "Brand name is required.").max(80),
  timezone,
  editorsCanPublish: z.boolean().default(false),
  // Only logos uploaded to our own storage are accepted (no outside links).
  logoUrl: z
    .string()
    .max(500)
    .refine((u) => /\.(jpg|png)$/.test(u) && getStorage().keyFromUrl(u) !== null, "Invalid logo.")
    .nullable()
    .optional(),
});

export async function createBrand(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const settings = await getSettings();
    assert(canCreateBrand(user, settings.managersCanCreateBrands), "You can't create brands.");
    const input = brandFields.parse(raw);
    const brand = await prisma.brand.create({
      data: {
        name: input.name,
        timezone: input.timezone,
        editorsCanPublish: input.editorsCanPublish,
        logoUrl: input.logoUrl ?? null,
        // A Manager who creates a brand is automatically assigned to it.
        members: user.role === "ADMIN" ? undefined : { create: { userId: user.id } },
      },
    });
    await logActivity({ userId: user.id, brandId: brand.id, action: "brand.created", summary: `${user.name} created brand ${brand.name}`, targetType: "brand", targetId: brand.id });
    (await cookies()).set(BRAND_COOKIE, brand.id, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 31536000 });
    revalidatePath("/", "layout");
    return { id: brand.id };
  });
}

export async function updateBrand(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = brandFields.extend({ brandId: id }).parse(raw);
    assert(canManageBrand(user, input.brandId));
    const before = await prisma.brand.findUnique({ where: { id: input.brandId } });
    if (!before) throw new UserError("Brand not found.");
    await prisma.brand.update({
      where: { id: input.brandId },
      data: { name: input.name, timezone: input.timezone, editorsCanPublish: input.editorsCanPublish, logoUrl: input.logoUrl ?? null },
    });
    const notes = [
      before.timezone !== input.timezone ? `timezone ${before.timezone} → ${input.timezone}` : "",
      before.editorsCanPublish !== input.editorsCanPublish ? `editors can publish without approval: ${input.editorsCanPublish ? "on" : "off"}` : "",
    ].filter(Boolean);
    await logActivity({ userId: user.id, brandId: input.brandId, action: "brand.updated", summary: `${user.name} updated brand ${input.name}${notes.length ? ": " + notes.join(", ") : ""}`, targetType: "brand", targetId: input.brandId });
    revalidatePath("/", "layout");
    return null;
  });
}

export async function setBrandArchived(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    const input = z.object({ brandId: id, archived: z.boolean() }).parse(raw);
    assert(canArchiveBrand(user, input.brandId));
    const brand = await prisma.brand.update({ where: { id: input.brandId }, data: { archived: input.archived } });
    if (input.archived) {
      // Archived brands don't publish: pause their scheduled posts as drafts.
      await prisma.post.updateMany({ where: { brandId: brand.id, status: { in: ["SCHEDULED", "PENDING_APPROVAL"] } }, data: { status: "DRAFT" } });
    }
    await logActivity({ userId: user.id, brandId: brand.id, action: input.archived ? "brand.archived" : "brand.restored", summary: `${user.name} ${input.archived ? "archived" : "restored"} brand ${brand.name}`, targetType: "brand", targetId: brand.id });
    revalidatePath("/", "layout");
    return null;
  });
}

/** Top-bar brand switcher. "all" = All brands (Admins only, calendar/posts). */
export async function setActiveBrand(brandId: string) {
  return action(async () => {
    const user = await requireUser();
    if (brandId === "all") assert(user.role === "ADMIN");
    else assert(canViewBrand(user, id.parse(brandId)));
    (await cookies()).set(BRAND_COOKIE, brandId, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 31536000 });
    revalidatePath("/", "layout");
    return null;
  });
}
