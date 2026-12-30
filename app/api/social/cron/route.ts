import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { env } from "@/social/lib/env";
import { prisma } from "@/social/lib/db";
import { getCronSecret, tick } from "@/social/lib/publishing/scheduler";
import { ensureSchema } from "@/social/lib/schema-upgrade";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Woken up every minute by the Supabase pg_cron job (see Settings → Scheduler).
// Protected by a secret so nobody else can trigger publishing.
async function handle(req: NextRequest) {
  if (!env.databaseConfigured) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const given = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
  const secret = await getCronSecret();
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await ensureSchema();
  await prisma.appSettings.upsert({ where: { id: 1 }, create: { id: 1, lastCronAt: new Date() }, update: { lastCronAt: new Date() } });
  await tick();
  return NextResponse.json({ ok: true });
}

export const POST = handle;
export const GET = handle;
