import { prisma } from "./db";

export type NotificationType =
  | "post.approved"
  | "post.rejected"
  | "post.failed"
  | "post.awaiting_approval"
  | "account.needs_reconnect"
  | "account.connected";

export async function notify(userIds: string[], type: NotificationType, message: string, link?: string) {
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  if (unique.length === 0) return;
  await prisma.notification.createMany({
    data: unique.map((userId) => ({ userId, type, message: message.slice(0, 300), link })),
  });
}

/** Managers assigned to the brand plus all Admins (active users only). */
export async function brandManagerIds(brandId: string): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: {
      active: true,
      OR: [{ role: "ADMIN" }, { role: "MANAGER", brands: { some: { brandId } } }],
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}
