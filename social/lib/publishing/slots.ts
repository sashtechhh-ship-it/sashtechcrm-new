import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { prisma } from "../db";

// "Add to queue": find the next free posting slot for the chosen accounts.
// Slots are weekly times in the brand's timezone (e.g. Mon 09:00). A slot is
// free if that account has no other post scheduled at that exact time.

export type SlotLike = { accountId: string; dayOfWeek: number; time: string };

export function nextFreeSlotPure(
  slots: SlotLike[],
  taken: Set<string>, // `${accountId}|${utcMinuteIso}`
  tz: string,
  now: Date,
  weeksAhead = 8,
): Date | null {
  if (slots.length === 0) return null;
  const today = formatInTimeZone(now, tz, "yyyy-MM-dd");
  const [y, m, d] = today.split("-").map(Number);
  for (let k = 0; k < weeksAhead * 7; k++) {
    const day = new Date(Date.UTC(y, m - 1, d + k));
    const dow = day.getUTCDay();
    const dateStr = day.toISOString().slice(0, 10);
    const todays = slots.filter((s) => s.dayOfWeek === dow).sort((a, b) => a.time.localeCompare(b.time));
    for (const s of todays) {
      const when = fromZonedTime(`${dateStr}T${s.time}`, tz);
      if (when.getTime() <= now.getTime() + 60_000) continue;
      if (!taken.has(`${s.accountId}|${when.toISOString()}`)) return when;
    }
  }
  return null;
}

export async function nextFreeSlot(accountIds: string[], tz: string, excludePostId?: string): Promise<Date | null> {
  const now = new Date();
  const slots = await prisma.postingSlot.findMany({ where: { accountId: { in: accountIds } } });
  const busy = await prisma.postTarget.findMany({
    where: {
      accountId: { in: accountIds },
      post: {
        status: { in: ["SCHEDULED", "PENDING_APPROVAL"] },
        scheduledAt: { gte: now },
        ...(excludePostId ? { id: { not: excludePostId } } : {}),
      },
    },
    select: { accountId: true, post: { select: { scheduledAt: true } } },
  });
  const taken = new Set(busy.map((b) => `${b.accountId}|${b.post.scheduledAt!.toISOString()}`));
  return nextFreeSlotPure(slots, taken, tz, now);
}
