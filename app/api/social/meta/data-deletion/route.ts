import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { parseSignedRequest } from "@/social/lib/meta-signed-request";
import { prisma } from "@/social/lib/db";
import { env } from "@/social/lib/env";
import { logActivity } from "@/social/lib/activity";

export const runtime = "nodejs";

// Meta "Data Deletion Request Callback": when someone removes this app in their
// Facebook settings, Meta POSTs a signed_request here. We verify it, delete the
// accounts that person connected, and return a status URL + confirmation code.

export async function POST(req: NextRequest) {
  if (!env.metaAppSecret) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const signed = String(form?.get("signed_request") ?? "");
  const data = parseSignedRequest(signed, env.metaAppSecret);
  if (!data?.user_id) return NextResponse.json({ error: "Invalid signed_request" }, { status: 400 });

  const userId = String(data.user_id);
  const accounts = await prisma.socialAccount.findMany({
    where: { platform: { in: ["FACEBOOK", "INSTAGRAM"] }, meta: { path: ["fbUserId"], equals: userId } },
    select: { id: true, brandId: true, name: true },
  });
  await prisma.socialAccount.deleteMany({ where: { id: { in: accounts.map((a) => a.id) } } });
  const code = crypto.randomBytes(8).toString("hex");
  await prisma.deletionRequest.create({ data: { confirmationCode: code, platformUserId: userId, deletedAccounts: accounts.length } });
  for (const a of accounts) {
    await logActivity({ brandId: a.brandId, action: "account.disconnected", summary: `Meta data deletion request removed account ${a.name}`, targetType: "account", targetId: a.id });
  }
  return NextResponse.json({ url: `${env.appUrl}/social-legal/data-deletion?code=${code}`, confirmation_code: code });
}
