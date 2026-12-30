import crypto from "node:crypto";
import { after } from "next/server";
import { refreshExpiringTokens } from "../accounts";
import { prisma } from "../db";
import { WORKER_ID, claimTargets, processTarget, queueDuePosts, recoverStaleLocks } from "./engine";

// The scheduler for the CRM version. Vercel can't keep a timer running, so
// something outside wakes us up once a minute: a Supabase "pg_cron" job calls
// /api/social/cron (set up from Settings → Scheduler). Each wake-up does at
// most ~40 seconds of work so it fits inside Vercel's request time limit.
//
// We also run a tick right after "Publish now"/"Retry" and when someone opens
// the tool, so posts go out promptly even before the cron job is set up.

const BUDGET_MS = 40_000;
const TOKEN_REFRESH_EVERY_MS = 60 * 60_000;

export async function tick(budgetMs = BUDGET_MS) {
  const deadline = Date.now() + budgetMs;
  const startedAt = new Date();
  await prisma.appSettings.upsert({ where: { id: 1 }, create: { id: 1, lastTickAt: startedAt }, update: { lastTickAt: startedAt } });
  try {
    await recoverStaleLocks();
    await queueDuePosts();
    // Keep claiming until nothing is due or the time budget is used up.
    // Anything left over is picked up by the next wake-up.
    while (Date.now() < deadline) {
      const ids = await claimTargets(WORKER_ID, new Date(), 3);
      if (ids.length === 0) break;
      for (const id of ids) await processTarget(id, WORKER_ID);
    }
    // Hourly housekeeping (tokens and expired temporary records).
    if (hourlyDue(startedAt) && Date.now() < deadline) {
      await refreshExpiringTokens();
      await prisma.oAuthState.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 3600_000) } } });
      await prisma.pendingConnection.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 3600_000) } } });
    }
  } catch (e) {
    console.error("[social scheduler] tick failed:", e);
  }
}

// Remembers the last hourly run in memory of this server instance; at worst
// an instance repeats it, which is harmless.
let lastHourly = 0;
function hourlyDue(now: Date) {
  if (now.getTime() - lastHourly < TOKEN_REFRESH_EVERY_MS) return false;
  lastHourly = now.getTime();
  return true;
}

/** Run a tick after the response is sent ("Publish now", "Retry"). */
export function kick() {
  try {
    after(() => tick(25_000));
  } catch {
    // Outside a request (e.g. tests): run it in the background.
    void tick(25_000);
  }
}

/** When someone opens the tool and the cron job hasn't run for 2+ minutes, catch up. */
export function tickIfStale(lastTickAt: Date | null) {
  if (!lastTickAt || Date.now() - lastTickAt.getTime() > 120_000) kick();
}

/** The secret the Supabase cron job must send. Created on first use. */
export async function getCronSecret(known?: string | null): Promise<string> {
  if (known) return known;
  const s = await prisma.appSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  if (s.cronSecret) return s.cronSecret;
  const secret = crypto.randomBytes(24).toString("hex");
  await prisma.appSettings.update({ where: { id: 1 }, data: { cronSecret: secret } });
  return secret;
}
