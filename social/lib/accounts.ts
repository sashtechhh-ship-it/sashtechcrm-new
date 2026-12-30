import type { SocialAccount } from "@prisma/client";
import { prisma } from "./db";
import { decrypt, encrypt } from "./crypto";
import { getAdapter } from "./platforms";
import { PlatformError } from "./platforms/errors";
import type { AccountCredentials, ConnectCandidate } from "./platforms/types";
import { brandManagerIds, notify } from "./notifications";
import { logActivity } from "./activity";

// Everything that touches decrypted tokens lives in this file, on the server.

export function toCredentials(a: SocialAccount): AccountCredentials {
  return {
    id: a.id,
    platform: a.platform as AccountCredentials["platform"], // X accounts no longer exist; getAdapter() rejects unknown platforms
    accountType: a.accountType,
    externalId: a.externalId,
    accessToken: decrypt(a.accessTokenEnc),
    refreshToken: a.refreshTokenEnc ? decrypt(a.refreshTokenEnc) : null,
    tokenExpiresAt: a.tokenExpiresAt,
    meta: (a.meta ?? {}) as Record<string, unknown>,
  };
}

/** Save (or re-connect) accounts chosen after OAuth. Tokens are encrypted here. */
export async function saveCandidates(brandId: string, userId: string | null, candidates: ConnectCandidate[], simulated = false) {
  const saved: SocialAccount[] = [];
  for (const c of candidates) {
    const data = {
      accountType: c.accountType,
      name: c.name.slice(0, 120),
      avatarUrl: c.avatarUrl ?? null,
      status: "CONNECTED" as const,
      simulated,
      accessTokenEnc: encrypt(c.accessToken),
      refreshTokenEnc: c.refreshToken ? encrypt(c.refreshToken) : null,
      tokenExpiresAt: c.tokenExpiresAt ? new Date(c.tokenExpiresAt) : null,
      meta: (c.meta ?? {}) as object,
      lastError: null,
      connectedById: userId,
    };
    const acc = await prisma.socialAccount.upsert({
      where: { brandId_platform_externalId: { brandId, platform: c.platform, externalId: c.externalId } },
      create: { brandId, platform: c.platform, externalId: c.externalId, ...data },
      update: data,
    });
    saved.push(acc);
    await logActivity({
      userId,
      brandId,
      action: "account.connected",
      summary: `Connected ${c.platform} account ${c.name}${simulated ? " (simulated)" : ""}${userId ? "" : " (by the client, via a connect link)"}`,
      targetType: "account",
      targetId: acc.id,
    });
  }
  return saved;
}

export async function markNeedsReconnect(account: SocialAccount, reason: string) {
  const res = await prisma.socialAccount.updateMany({
    where: { id: account.id, status: "CONNECTED" },
    data: { status: "NEEDS_RECONNECT", lastError: reason.slice(0, 500) },
  });
  if (res.count === 1) {
    await notify(
      await brandManagerIds(account.brandId),
      "account.needs_reconnect",
      `${account.platform} account "${account.name}" needs to be reconnected: ${reason}`,
      "/dashboard/social/accounts",
    );
    await logActivity({
      brandId: account.brandId,
      action: "account.needs_reconnect",
      summary: `${account.platform} account ${account.name} needs reconnect: ${reason}`,
      targetType: "account",
      targetId: account.id,
    });
  }
}

/**
 * Returns working credentials, refreshing the token first if it expires within
 * `withinMs`. If refreshing fails because the login is no longer valid, the
 * account is marked "Needs reconnect" and Managers are notified.
 */
export async function ensureFreshToken(account: SocialAccount, withinMs = 10 * 60_000): Promise<AccountCredentials> {
  const creds = toCredentials(account);
  const expiring = account.tokenExpiresAt && account.tokenExpiresAt.getTime() - Date.now() < withinMs;
  if (!expiring) return creds;
  try {
    const r = await getAdapter(account.platform).refreshToken(creds);
    const updated = await prisma.socialAccount.update({
      where: { id: account.id },
      data: {
        accessTokenEnc: encrypt(r.accessToken),
        refreshTokenEnc: r.refreshToken ? encrypt(r.refreshToken) : account.refreshTokenEnc,
        tokenExpiresAt: r.tokenExpiresAt ?? null,
        status: "CONNECTED",
        lastError: null,
      },
    });
    return toCredentials(updated);
  } catch (e) {
    if (e instanceof PlatformError && e.kind === "auth") await markNeedsReconnect(account, e.message);
    throw e;
  }
}

/**
 * Runs from the scheduler: refresh tokens that expire within 7 days. Some
 * logins can't be refreshed by apps (e.g. LinkedIn without partner approval),
 * so Managers get one advance warning to reconnect before the login runs out.
 */
export async function refreshExpiringTokens() {
  const week = 7 * 24 * 3600_000;
  const soon = new Date(Date.now() + week);
  const accounts = await prisma.socialAccount.findMany({
    where: { status: "CONNECTED", simulated: false, tokenExpiresAt: { not: null, lt: soon } },
  });
  for (const a of accounts) {
    try {
      const fresh = await ensureFreshToken(a, week);
      const meta = (a.meta ?? {}) as Record<string, unknown>;
      if (fresh.tokenExpiresAt && fresh.tokenExpiresAt < soon && !meta.expiryWarnedAt) {
        await prisma.socialAccount.update({ where: { id: a.id }, data: { meta: { ...meta, expiryWarnedAt: new Date().toISOString() } } });
        await notify(
          await brandManagerIds(a.brandId),
          "account.needs_reconnect",
          `${a.platform} account "${a.name}" must be reconnected before ${fresh.tokenExpiresAt.toDateString()} (the platform's login expires). Click Reconnect on the Accounts page.`,
          "/dashboard/social/accounts",
        );
      }
    } catch (e) {
      console.warn(`[tokens] refresh failed for account ${a.id}:`, e instanceof Error ? e.message : e);
    }
  }
}
