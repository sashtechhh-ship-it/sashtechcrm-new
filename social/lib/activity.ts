import { prisma } from "./db";

// Writes one line to the activity log. Logging must never break the action
// that triggered it, so errors are swallowed (and printed for the server log).
export async function logActivity(input: {
  userId?: string | null;
  brandId?: string | null;
  action: string;
  summary: string;
  targetType?: string;
  targetId?: string;
}) {
  try {
    await prisma.activityLog.create({
      data: {
        userId: input.userId ?? null,
        brandId: input.brandId ?? null,
        action: input.action,
        summary: input.summary.slice(0, 500),
        targetType: input.targetType,
        targetId: input.targetId,
      },
    });
  } catch (e) {
    console.error("[activity] failed to log", input.action, e);
  }
}
