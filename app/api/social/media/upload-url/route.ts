import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/social/lib/db";
import { getCurrentUser } from "@/social/lib/session";
import { canUploadMedia } from "@/social/lib/permissions";
import { getStorage } from "@/social/lib/storage";
import { env } from "@/social/lib/env";
import { isSameOrigin } from "@/social/lib/http-guard";

export const runtime = "nodejs";

// Step 1 of an upload: check permission and size, then hand the browser a
// one-time permission to upload the file straight to storage (Amazon S3).
// Files never pass through the web server.
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please reload the page and try again." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { brandId?: string; name?: string; size?: number; purpose?: string };
  const purpose = body.purpose === "logo" ? "logo" : "media";
  if (purpose === "logo") {
    if (user.role !== "ADMIN" && user.role !== "MANAGER") return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  } else {
    const brand = body.brandId ? await prisma.brand.findUnique({ where: { id: String(body.brandId) } }) : null;
    if (!brand || brand.archived || !canUploadMedia(user, brand.id)) return NextResponse.json({ error: "You can't upload to this brand." }, { status: 403 });
  }
  const ext = String(body.name ?? "").toLowerCase().match(/\.(jpe?g|png|mp4)$/)?.[1]?.replace("jpeg", "jpg");
  if (!ext || (purpose === "logo" && ext === "mp4")) {
    return NextResponse.json({ error: purpose === "logo" ? "Logo must be a JPG or PNG image." : "Only JPG, PNG and MP4 files are allowed." }, { status: 415 });
  }
  const maxMb = purpose === "logo" ? 5 : env.maxUploadMb;
  if (!Number.isFinite(body.size) || Number(body.size) <= 0 || Number(body.size) > maxMb * 1024 * 1024) {
    return NextResponse.json({ error: `File is larger than ${maxMb} MB.` }, { status: 413 });
  }
  const storage = getStorage();
  const key = storage.newKey(ext);
  try {
    return NextResponse.json(await storage.createUpload(key));
  } catch (e) {
    console.error("[social upload]", e);
    return NextResponse.json({ error: "File storage isn't available right now. Check the S3 settings (see the setup guide)." }, { status: 503 });
  }
}
