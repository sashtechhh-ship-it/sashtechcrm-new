import { NextResponse } from "next/server";
import { prisma } from "@/social/lib/db";
import { env } from "@/social/lib/env";
import { serverSupabase } from "@/lib/server-supabase";
import { adapters } from "@/social/lib/platforms";
import { ensureSchema } from "@/social/lib/schema-upgrade";
import { s3Configured } from "@/social/lib/storage";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Setup check: reports which one-time setup steps are done (yes/no only,
// never any secrets or error details), so problems can be found quickly.
export async function GET() {
  const checks: Record<string, boolean | string> = {
    databaseUrlSet: env.databaseConfigured,
    crmLoginKeySet: Boolean(serverSupabase()),
    encryptionKeySet: Boolean(process.env.SOCIAL_TOKEN_ENCRYPTION_KEY),
    publishMode: env.publishMode,
    facebookInstagramKeys: adapters.FACEBOOK.isConfigured(),
    linkedinKeys: adapters.LINKEDIN.isConfigured(),
    pinterestKeys: adapters.PINTEREST.isConfigured(),
  };
  if (env.databaseConfigured) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.databaseConnects = true;
    } catch (e) {
      checks.databaseConnects = false;
      checks.databaseError = String((e as { errorCode?: string; code?: string })?.errorCode ?? (e as { code?: string })?.code ?? "unknown");
    }
    if (checks.databaseConnects) {
      try {
        await prisma.appSettings.findFirst({ select: { id: true } });
        checks.tablesExist = true;
      } catch (e) {
        checks.tablesExist = false;
        checks.tablesError = String((e as { code?: string })?.code ?? "unknown");
      }
      try {
        await ensureSchema();
        checks.socialUsers = String(await prisma.user.count());
        const st = await prisma.appSettings.findUnique({ where: { id: 1 }, select: { lastCronAt: true } });
        checks.schedulerCronRunning = Boolean(st?.lastCronAt && Date.now() - st.lastCronAt.getTime() < 10 * 60_000);
      } catch {
        /* reported by tablesExist */
      }
    }
  }
  checks.mediaStorage = s3Configured() ? "s3" : "supabase";
  if (s3Configured()) {
    try {
      const s3 = new S3Client({ region: env.s3Region, credentials: { accessKeyId: env.s3AccessKeyId, secretAccessKey: env.s3SecretAccessKey } });
      await s3.send(new HeadBucketCommand({ Bucket: env.s3Bucket }));
      checks.s3BucketReachable = true;
    } catch (e) {
      // Plain-English cause (no secrets): 403 = key lacks permission, 404 = no such bucket, 301 = wrong region.
      const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
      const status = err.$metadata?.httpStatusCode;
      checks.s3BucketReachable = false;
      checks.s3Error =
        status === 403 ? "403: the access key isn't allowed to use this bucket (check the key and its permissions)"
        : status === 404 ? "404: no bucket with this name (check SOCIAL_S3_BUCKET)"
        : status === 301 || status === 400 ? `${status}: wrong region for this bucket (check SOCIAL_S3_REGION)`
        : `${status ?? ""} ${err.name ?? "unknown"}`.trim();
    }
    checks.s3Region = env.s3Region;
    checks.s3BucketNameLength = String(env.s3Bucket.length);
  } else {
    const db = serverSupabase();
    if (db) {
      const { data, error } = await db.storage.getBucket(env.storageBucket);
      checks.storageBucketExists = !error && Boolean(data);
      checks.storageBucketPublic = Boolean(data?.public);
    }
  }
  const ok = checks.databaseConnects === true && checks.tablesExist === true;
  return NextResponse.json({ ok, ...checks }, { status: ok ? 200 : 503 });
}
