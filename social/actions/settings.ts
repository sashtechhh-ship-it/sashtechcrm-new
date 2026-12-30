"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/social/lib/db";
import { action } from "@/social/lib/action";
import { assert, requireUser } from "@/social/lib/session";
import { canEditAppSettings } from "@/social/lib/permissions";
import { timezone } from "@/social/lib/validation/schemas";
import { logActivity } from "@/social/lib/activity";

export async function updateAppSettings(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    assert(canEditAppSettings(user));
    const input = z
      .object({ appName: z.string().trim().min(1).max(80), defaultTimezone: timezone, managersCanCreateBrands: z.boolean() })
      .parse(raw);
    await prisma.appSettings.upsert({ where: { id: 1 }, create: { id: 1, ...input }, update: input });
    await logActivity({ userId: user.id, action: "settings.updated", summary: `${user.name} updated app settings` });
    revalidatePath("/", "layout");
    return null;
  });
}

export async function updateLegalPages(raw: unknown) {
  return action(async () => {
    const user = await requireUser();
    assert(canEditAppSettings(user));
    const input = z
      .object({ privacyPolicy: z.string().max(50000), termsOfService: z.string().max(50000), dataDeletion: z.string().max(50000) })
      .parse(raw);
    await prisma.appSettings.upsert({ where: { id: 1 }, create: { id: 1, ...input }, update: input });
    await logActivity({ userId: user.id, action: "settings.updated", summary: `${user.name} updated the legal pages` });
    revalidatePath("/legal", "layout");
    return null;
  });
}
