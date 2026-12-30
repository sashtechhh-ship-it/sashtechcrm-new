import { prisma } from "./db";

// Brings the database up to date by itself, so you never have to run SQL by
// hand after an update. Each change is written so running it twice is safe,
// and it only runs when something is actually missing.
// (The same SQL is kept in supabase/migrations/ for the record.)

export const UPGRADE_V2 = [
  `ALTER TYPE social."Platform" ADD VALUE IF NOT EXISTS 'PINTEREST'`,
  `ALTER TABLE social."OAuthState" ADD COLUMN IF NOT EXISTS "inviteId" TEXT`,
  `ALTER TABLE social."OAuthState" ALTER COLUMN "userId" DROP NOT NULL`,
  `ALTER TABLE social."PendingConnection" ADD COLUMN IF NOT EXISTS "inviteId" TEXT`,
  `ALTER TABLE social."PendingConnection" ALTER COLUMN "userId" DROP NOT NULL`,
  `CREATE TABLE IF NOT EXISTS social."ConnectInvite" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConnectInvite_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConnectInvite_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES social."Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ConnectInvite_tokenHash_key" ON social."ConnectInvite"("tokenHash")`,
  `CREATE INDEX IF NOT EXISTS "ConnectInvite_brandId_idx" ON social."ConnectInvite"("brandId")`,
  `ALTER TABLE social."AppSettings" ADD COLUMN IF NOT EXISTS "lastCronAt" TIMESTAMP(3)`,
];

let done: Promise<void> | null = null;

async function upgradeNeeded(): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ invite: boolean; pinterest: boolean; cron: boolean }[]>`
    SELECT
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'social' AND table_name = 'AppSettings' AND column_name = 'lastCronAt') AS cron,
      EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'social' AND table_name = 'ConnectInvite') AS invite,
      EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace
              WHERE n.nspname = 'social' AND t.typname = 'Platform' AND e.enumlabel = 'PINTEREST') AS pinterest`;
  return !(rows[0]?.invite && rows[0]?.pinterest && rows[0]?.cron);
}

/** Call before using the database; cheap after the first time per server instance. */
export function ensureSchema(): Promise<void> {
  done ??= (async () => {
    if (!(await upgradeNeeded())) return;
    await prisma.$transaction(async (tx) => {
      // Only one server instance upgrades at a time.
      await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(424243)`);
      for (const sql of UPGRADE_V2) await tx.$executeRawUnsafe(sql);
    });
    console.log("[social] database upgraded (v2: Pinterest + connect links)");
  })().catch((e) => {
    done = null; // try again on the next request
    throw e;
  });
  return done;
}
