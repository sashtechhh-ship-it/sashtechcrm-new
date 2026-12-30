-- Social Posting v2: Pinterest + client connect links.
-- You do NOT need to run this: the app applies it automatically the first time
-- Social Posting is opened after the update. It is kept here for the record.
-- Safe to run more than once.

ALTER TYPE social."Platform" ADD VALUE IF NOT EXISTS 'PINTEREST';

ALTER TABLE social."OAuthState" ADD COLUMN IF NOT EXISTS "inviteId" TEXT;

ALTER TABLE social."OAuthState" ALTER COLUMN "userId" DROP NOT NULL;

ALTER TABLE social."PendingConnection" ADD COLUMN IF NOT EXISTS "inviteId" TEXT;

ALTER TABLE social."PendingConnection" ALTER COLUMN "userId" DROP NOT NULL;

CREATE TABLE IF NOT EXISTS social."ConnectInvite" (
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
  );

CREATE UNIQUE INDEX IF NOT EXISTS "ConnectInvite_tokenHash_key" ON social."ConnectInvite"("tokenHash");

CREATE INDEX IF NOT EXISTS "ConnectInvite_brandId_idx" ON social."ConnectInvite"("brandId");

ALTER TABLE social."AppSettings" ADD COLUMN IF NOT EXISTS "lastCronAt" TIMESTAMP(3);
