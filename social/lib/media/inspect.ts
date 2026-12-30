import { imageSize } from "image-size";

// Works out what an uploaded file REALLY is by reading its first bytes
// ("magic numbers"), never trusting the file name or the browser's claim.
// We also read width/height (and video length) so platform rules like
// Instagram's aspect ratio can be checked before posting.

export type Sniffed = { mimeType: "image/jpeg" | "image/png" | "video/mp4"; ext: "jpg" | "png" | "mp4"; kind: "IMAGE" | "VIDEO" };

export function sniff(head: Buffer): Sniffed | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg", kind: "IMAGE" };
  }
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: "image/png", ext: "png", kind: "IMAGE" };
  }
  if (head.length >= 12 && head.toString("latin1", 4, 8) === "ftyp") {
    const brand = head.toString("latin1", 8, 12);
    if (brand === "qt  ") return null; // QuickTime .mov, not MP4
    return { mimeType: "video/mp4", ext: "mp4", kind: "VIDEO" };
  }
  return null;
}

export function imageDimensions(buf: Buffer): { width: number | null; height: number | null } {
  try {
    const d = imageSize(new Uint8Array(buf));
    // EXIF orientation 5-8 means the photo is displayed rotated 90°.
    const rotated = d.orientation && d.orientation >= 5;
    return { width: (rotated ? d.height : d.width) ?? null, height: (rotated ? d.width : d.height) ?? null };
  } catch {
    return { width: null, height: null };
  }
}

/** Reads `length` bytes at `position` (from a local file in tests, or an HTTP range request). */
export type ByteReader = (position: number, length: number) => Promise<Buffer>;

/**
 * Reads duration and size from an MP4 by walking its "boxes" (moov → mvhd for
 * duration, trak → tkhd for width/height). No video processing, just reading
 * a few small pieces of the file.
 */
export async function videoInfo(read: ByteReader, size: number): Promise<{ width: number | null; height: number | null; durationSec: number | null }> {
  const result = { width: null as number | null, height: null as number | null, durationSec: null as number | null };
  try {
    let pos = 0;
    while (pos + 8 <= size) {
      const hdr = await read(pos, Math.min(16, size - pos));
      let boxSize = hdr.readUInt32BE(0);
      const type = hdr.toString("latin1", 4, 8);
      let headerLen = 8;
      if (boxSize === 1 && hdr.length >= 16) {
        boxSize = Number(hdr.readBigUInt64BE(8));
        headerLen = 16;
      } else if (boxSize === 0) boxSize = size - pos;
      if (boxSize < headerLen) break;
      if (type === "moov") {
        const len = Math.min(boxSize - headerLen, 16 * 1024 * 1024);
        parseMoov(await read(pos + headerLen, len), result);
        break;
      }
      pos += boxSize;
    }
  } catch {
    /* unreadable metadata is not fatal; rules that need it are skipped */
  }
  return result;
}

function parseMoov(buf: Buffer, out: { width: number | null; height: number | null; durationSec: number | null }) {
  const walk = (start: number, end: number) => {
    let p = start;
    while (p + 8 <= end) {
      const size = buf.readUInt32BE(p);
      const type = buf.toString("latin1", p + 4, p + 8);
      if (size < 8 || p + size > end) return;
      const body = p + 8;
      if (type === "mvhd") {
        const version = buf[body];
        if (version === 1) {
          const timescale = buf.readUInt32BE(body + 20);
          const duration = Number(buf.readBigUInt64BE(body + 24));
          if (timescale) out.durationSec = duration / timescale;
        } else {
          const timescale = buf.readUInt32BE(body + 12);
          const duration = buf.readUInt32BE(body + 16);
          if (timescale) out.durationSec = duration / timescale;
        }
      } else if (type === "tkhd") {
        const version = buf[body];
        const off = body + (version === 1 ? 88 : 76);
        if (off + 8 <= p + size) {
          const w = buf.readUInt32BE(off) / 65536;
          const h = buf.readUInt32BE(off + 4) / 65536;
          if (w > 0 && h > 0 && out.width === null) {
            out.width = Math.round(w);
            out.height = Math.round(h);
          }
        }
      } else if (type === "trak") {
        walk(body, p + size);
      }
      p += size;
    }
  };
  walk(0, buf.length);
}
