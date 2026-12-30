import { NextRequest, NextResponse } from "next/server";
import { serverSupabase } from "@/lib/server-supabase";
import { hasVerifiedMfa } from "@/lib/mfa-security";
import { prisma } from "@/social/lib/db";
import { env } from "@/social/lib/env";
import { clearSessionCookie, setSessionCookie } from "@/social/lib/session";
import { isSameOrigin } from "@/social/lib/http-guard";
import { logActivity } from "@/social/lib/activity";
import { can, toProfile, PROFILE_FIELDS } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Signs a CRM user into Social Posting. The browser sends its CRM (Supabase)
// access token; we verify it with Supabase, require completed two-factor
// login (like the rest of the CRM), and match the CRM user to a Social user.
// Only CRM users with Social Posting access may enter. CRM Admins get Social
// Admin access automatically; everyone else must also be added by a Social
// Admin or Manager on the Team page (same email address).
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  if (!env.databaseConfigured) return NextResponse.json({ error: "Social Posting isn't set up yet." }, { status: 503 });
  const db = serverSupabase();
  if (!db) return NextResponse.json({ error: "CRM login service unavailable." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { accessToken?: unknown };
  const token = typeof body.accessToken === "string" ? body.accessToken : "";
  if (!token || token.length > 8192) return NextResponse.json({ error: "Please sign in to the CRM first." }, { status: 401 });

  const { data, error } = await db.auth.getUser(token);
  const crmUser = data?.user;
  if (error || !crmUser?.email) return NextResponse.json({ error: "Your CRM session expired. Please sign in again." }, { status: 401 });
  if (!hasVerifiedMfa(token)) return NextResponse.json({ error: "Complete two-factor authentication first." }, { status: 403 });

  const { data: profile } = await db.from("profiles").select(PROFILE_FIELDS).eq("id", crmUser.id).maybeSingle();
  const crmProfile = toProfile(profile);
  // The CRM decides who may open Social Posting at all (Settings → Users).
  if (!can(crmProfile, "social", "access")) {
    return NextResponse.json({ error: "You don't have access to Social Posting. Ask the Super Admin to switch it on for you.", code: "no_access" }, { status: 403 });
  }
  const crmAdmin = !!crmProfile && (crmProfile.is_super_admin || crmProfile.role === "admin");
  const crmName = ((profile as { full_name?: string } | null)?.full_name || crmUser.email.split("@")[0]).slice(0, 100);
  const email = crmUser.email.toLowerCase();

  let user = await prisma.user.findFirst({ where: { OR: [{ crmUserId: crmUser.id }, { email }] } });
  if (!user && crmAdmin) {
    user = await prisma.user.create({ data: { email, name: crmName, role: "ADMIN", crmUserId: crmUser.id } });
    await logActivity({ userId: user.id, action: "user.created", summary: `${crmName} was given Social Posting Admin access (CRM admin)` });
  }
  if (!user) {
    return NextResponse.json(
      { error: "You don't have access to Social Posting yet. Ask an Admin to add your email on the Social Posting → Team page.", code: "no_access" },
      { status: 403 },
    );
  }
  if (!user.active) return NextResponse.json({ error: "Your Social Posting access has been deactivated. Ask an Admin.", code: "no_access" }, { status: 403 });
  if (user.crmUserId && user.crmUserId !== crmUser.id) {
    return NextResponse.json({ error: "This email is linked to a different CRM account. Ask an Admin.", code: "no_access" }, { status: 403 });
  }

  await prisma.user.update({ where: { id: user.id }, data: { crmUserId: crmUser.id, lastLoginAt: new Date(), ...(user.crmUserId ? {} : { email }) } });
  await setSessionCookie(user.id, crmUser.id);
  await logActivity({ userId: user.id, action: "user.login", summary: `${user.name} opened Social Posting` });
  return NextResponse.json({ ok: true });
}

/** Sign out of Social Posting (also called when signing out of the CRM). */
export async function DELETE(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
