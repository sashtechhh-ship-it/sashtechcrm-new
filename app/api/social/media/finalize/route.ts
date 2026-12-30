import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/social/lib/db";
import { getCurrentUser } from "@/social/lib/session";
import { canUploadMedia } from "@/social/lib/permissions";
import { KEY_RE, fetchBytes, fetchRange, getStorage } from "@/social/lib/storage";
import { env } from "@/social/lib/env";
import { imageDimensions, sniff, videoInfo } from "@/social/lib/media/inspect";
import { isSameOrigin } from "@/social/lib/http-guard";
import { logActivity } from "@/social/lib/activity";

export const runtime = "nodejs";
export const maxDuration = 60;

// Step 2 of an upload: the file is in storage. We read its first bytes to
// learn what it REALLY is (never trusting the name), measure it, and only then
// add it to the media library. Anything else is deleted again.
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please reload the page and try again." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { brandId?: string; name?: string; key?: string; purpose?: string };
  const key = String(body.key ?? "");
  const purpose = body.purpose === "logo" ? "logo" : "media";
  if (!KEY_RE.test(key)) return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
  const brandId = String(body.brandId ?? "");
  if (purpose === "media") {
    const brand = await prisma.brand.findUnique({ where: { id: brandId } });
    if (!brand || !canUploadMedia(user, brandId)) return NextResponse.json({ error: "You can't upload to this brand." }, { status: 403 });
  } else if (user.role !== "ADMIN" && user.role !== "MANAGER") {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }
  if (await prisma.mediaAsset.findUnique({ where: { storageKey: key } })) return NextResponse.json({ error: "Already added." }, { status: 409 });

  const storage = getStorage();
  const url = storage.publicUrl(key);
  const reject = async (msg: string, status = 415) => {
    await storage.delete(key).catch(() => {});
    return NextResponse.json({ error: msg }, { status });
  };
  let size = 0;
  try {
    size = await storage.size(key);
  } catch (error) {
    console.error("Media upload verification failed:", error);
    return NextResponse.json({ error: "Couldn't verify the uploaded file. Check storage configuration and read permissions, then try again." }, { status: 502 });
  }
  if (!size) return reject("The upload didn't arrive. Please try again.", 400);
  const maxMb = purpose === "logo" ? 5 : env.maxUploadMb;
  if (size > maxMb * 1024 * 1024) return reject(`File is larger than ${maxMb} MB.`, 413);

  const type = sniff(await fetchRange(url, 0, 64));
  if (!type || type.ext !== key.split(".").pop()) return reject("This file isn't a real JPG, PNG or MP4 (or its name doesn't match its contents).");
  if (purpose === "logo") {
    if (type.kind !== "IMAGE") return reject("Logo must be a JPG or PNG image.");
    return NextResponse.json({ url: storage.canonicalUrl(key), preview: url });
  }

  const dims =
    type.kind === "IMAGE"
      ? { ...imageDimensions(await fetchBytes(url)), durationSec: null }
      : await videoInfo((pos, len) => fetchRange(url, pos, len), size);
  const rawName = String(body.name ?? "file").replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "file";
  const asset = await prisma.mediaAsset.create({
    data: {
      brandId,
      originalName: rawName,
      storageKey: key,
      mimeType: type.mimeType,
      kind: type.kind,
      sizeBytes: size,
      width: dims.width,
      height: dims.height,
      durationSec: dims.durationSec,
      uploadedById: user.id,
    },
  });
  await logActivity({ userId: user.id, brandId, action: "media.uploaded", summary: `${user.name} uploaded ${rawName}`, targetType: "media", targetId: asset.id });
  return NextResponse.json({
    media: { id: asset.id, name: asset.originalName, kind: asset.kind, mimeType: asset.mimeType, sizeBytes: asset.sizeBytes, width: asset.width, height: asset.height, durationSec: asset.durationSec, url },
  });
}
