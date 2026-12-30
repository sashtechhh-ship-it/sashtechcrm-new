import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/social/lib/db";
import { decryptJson } from "@/social/lib/crypto";
import { saveCandidates } from "@/social/lib/accounts";
import { afterInviteUse, findActiveInvite } from "@/social/lib/invites";
import { isSameOrigin } from "@/social/lib/http-guard";
import type { ConnectResult } from "@/social/lib/platforms/types";

export const runtime = "nodejs";

// A client (via a connect link) confirms which Pages/boards to connect.
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { token?: string; pendingId?: string; externalIds?: unknown };
  const invite = await findActiveInvite(body.token);
  if (!invite) return NextResponse.json({ error: "This link has expired or was cancelled. Ask your agency for a new one." }, { status: 410 });
  const pending = body.pendingId ? await prisma.pendingConnection.findUnique({ where: { id: String(body.pendingId) } }) : null;
  if (!pending || pending.inviteId !== invite.id || Date.now() - pending.createdAt.getTime() > 30 * 60_000) {
    return NextResponse.json({ error: "This step expired. Please click Connect again." }, { status: 410 });
  }
  const ids = Array.isArray(body.externalIds) ? body.externalIds.map(String).slice(0, 200) : [];
  const result = decryptJson<ConnectResult>(pending.payloadEnc);
  const chosen = result.candidates.filter((c) => ids.includes(c.externalId));
  if (chosen.length === 0) return NextResponse.json({ error: "Tick at least one account." }, { status: 400 });
  await saveCandidates(invite.brandId, null, chosen);
  await prisma.pendingConnection.delete({ where: { id: pending.id } });
  await afterInviteUse(invite.id, invite.brandId, chosen.map((c) => c.name));
  return NextResponse.json({ count: chosen.length });
}
