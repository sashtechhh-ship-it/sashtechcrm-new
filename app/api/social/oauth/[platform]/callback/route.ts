import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/social/lib/db";
import { getCurrentUser } from "@/social/lib/session";
import { canManageAccounts } from "@/social/lib/permissions";
import { getAdapter, platformFromSlug } from "@/social/lib/platforms";
import { BASE, env, redirectUri } from "@/social/lib/env";
import { encryptJson } from "@/social/lib/crypto";
import { saveCandidates } from "@/social/lib/accounts";
import { PlatformError } from "@/social/lib/platforms/errors";
import { ensureSchema } from "@/social/lib/schema-upgrade";
import { INVITE_COOKIE, afterInviteUse, findActiveInvite } from "@/social/lib/invites";

export const runtime = "nodejs";

// Step 2 of "Connect": the platform sends the person back here with a one-time
// code. We check the state (anti-forgery), swap the code for tokens, and let
// them pick which Pages/boards to connect.
export async function GET(req: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  await ensureSchema();
  const { platform: slug } = await params;
  const platform = platformFromSlug(slug);
  const q = req.nextUrl.searchParams;
  const stateParam = q.get("state") ?? "";
  const saved = stateParam ? await prisma.oAuthState.findUnique({ where: { state: stateParam } }) : null;
  if (saved) await prisma.oAuthState.delete({ where: { state: saved.state } }); // one-time use

  // Where to send the person afterwards: the client's link page, or the Accounts page.
  const inviteToken = req.cookies.get(INVITE_COOKIE)?.value ?? null;
  const viaInvite = Boolean(saved?.inviteId);
  const dest = (query: string) =>
    viaInvite && inviteToken ? `${env.appUrl}/social-connect/${inviteToken}?${query}` : `${env.appUrl}${BASE}/accounts?${query}`;
  const back = (code: string) => NextResponse.redirect(dest(`error=${encodeURIComponent(code)}`));

  if (!platform || !saved || saved.platform !== platform || Date.now() - saved.createdAt.getTime() > 15 * 60_000) return back("state");
  if (q.get("error") || !q.get("code")) return back("cancelled");

  // Check the person is still allowed to connect to this brand.
  let userId: string | null = null;
  if (viaInvite) {
    const invite = inviteToken ? await findActiveInvite(inviteToken) : null;
    if (!invite || invite.id !== saved.inviteId) return back("expired");
  } else {
    const user = await getCurrentUser();
    if (!user) return NextResponse.redirect(`${env.appUrl}${BASE}`);
    if (user.id !== saved.userId || !canManageAccounts(user, saved.brandId)) return back("forbidden");
    userId = user.id;
  }

  try {
    const result = await getAdapter(platform).connect.handleCallback({
      code: q.get("code")!,
      codeVerifier: saved.codeVerifier,
      redirectUri: redirectUri(platform),
      mode: saved.mode,
    });
    // A single personal LinkedIn profile: nothing to choose, connect directly.
    if (result.candidates.length === 1 && platform === "LINKEDIN" && saved.mode !== "organization") {
      await saveCandidates(saved.brandId, userId, result.candidates);
      if (viaInvite) await afterInviteUse(saved.inviteId!, saved.brandId, result.candidates.map((c) => c.name));
      return NextResponse.redirect(dest("connected=1"));
    }
    // Otherwise let them choose (tokens are kept encrypted for a few minutes).
    const pending = await prisma.pendingConnection.create({
      data: { userId, inviteId: saved.inviteId, brandId: saved.brandId, platform, payloadEnc: encryptJson(result) },
    });
    return NextResponse.redirect(viaInvite ? dest(`pending=${pending.id}`) : `${env.appUrl}${BASE}/accounts/connect/${pending.id}`);
  } catch (e) {
    console.error(`[oauth] ${platform} callback failed:`, e instanceof PlatformError ? e.message : e);
    return back(e instanceof PlatformError ? "platform" : "unknown");
  }
}
