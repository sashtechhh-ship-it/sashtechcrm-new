import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/social/lib/db";
import { getCurrentUser } from "@/social/lib/session";
import { canManageAccounts } from "@/social/lib/permissions";
import { getAdapter, platformFromSlug } from "@/social/lib/platforms";
import { BASE, env, redirectUri } from "@/social/lib/env";
import { randomToken } from "@/social/lib/crypto";
import { ensureSchema } from "@/social/lib/schema-upgrade";
import { INVITE_COOKIE, findActiveInvite } from "@/social/lib/invites";

export const runtime = "nodejs";

// Step 1 of "Connect": remember who started it (a one-time "state" value) and
// send the person to the platform's own login/permission screen.
// Two ways in: a signed-in Admin/Manager, or a client using a connect link.
export async function GET(req: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  await ensureSchema();
  const { platform: slug } = await params;
  const platform = platformFromSlug(slug);
  const q = req.nextUrl.searchParams;
  const inviteToken = q.get("invite");
  const mode = q.get("mode") === "organization" ? "organization" : null;

  let brandId: string;
  let userId: string | null = null;
  let inviteId: string | null = null;
  let back: (code: string) => NextResponse;

  if (inviteToken) {
    back = (code) => NextResponse.redirect(`${env.appUrl}/social-connect/${inviteToken}?error=${encodeURIComponent(code)}`);
    const invite = await findActiveInvite(inviteToken);
    if (!invite) return back("expired");
    brandId = invite.brandId;
    inviteId = invite.id;
  } else {
    back = (code) => NextResponse.redirect(`${env.appUrl}${BASE}/accounts?error=${encodeURIComponent(code)}`);
    const user = await getCurrentUser();
    if (!user) return NextResponse.redirect(`${env.appUrl}${BASE}`);
    brandId = q.get("brandId") ?? "";
    if (!canManageAccounts(user, brandId)) return back("forbidden");
    userId = user.id;
  }
  if (!platform) return back("unknown_platform");
  const adapter = getAdapter(platform);
  if (!adapter.isConfigured()) return back("not_configured");

  const state = randomToken(24);
  let codeVerifier: string | null = null;
  let codeChallenge: string | undefined;
  if (adapter.usesPkce) {
    codeVerifier = randomToken(48);
    codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  }
  await prisma.oAuthState.create({ data: { state, userId, inviteId, brandId, platform, codeVerifier, mode } });
  const res = NextResponse.redirect(adapter.connect.authUrl({ state, codeChallenge, redirectUri: redirectUri(platform), mode }));
  // Remember which link the client came from, so we can send them back to it.
  if (inviteToken) res.cookies.set(INVITE_COOKIE, inviteToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 1800 });
  return res;
}
