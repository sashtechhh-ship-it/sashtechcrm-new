"use server";

import { prisma } from "@/social/lib/db";
import { action } from "@/social/lib/action";
import { requireUser } from "@/social/lib/session";

export async function markNotificationsRead(ids?: string[]) {
  return action(async () => {
    const user = await requireUser();
    await prisma.notification.updateMany({
      where: { userId: user.id, read: false, ...(ids ? { id: { in: ids.slice(0, 100) } } : {}) },
      data: { read: true },
    });
    return null;
  });
}
