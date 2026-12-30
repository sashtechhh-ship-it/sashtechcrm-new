import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../env";
import { presignS3Get } from "./s3-presign";

// Media storage. New uploads go to Amazon S3 when SOCIAL_S3_* settings are
// present (otherwise to Supabase Storage). Each stored key says where the file
// lives: "s3/<random>.jpg" is in S3, "<random>.jpg" (older uploads) is in
// Supabase. So switching storage never breaks files uploaded earlier.
//
// S3 files stay PRIVATE: they're shown and shared through temporary signed
// links (valid up to 7 days), which is also what Instagram/Facebook/Pinterest
// use to download a file when a post is published. Names are 128-bit random.
// The browser uploads straight to storage with a one-time permission, so big
// videos never pass through the web server.

export const KEY_RE = /^(s3\/)?[a-f0-9]{32}\.(jpg|png|mp4)$/;
const S3_PREFIX = "social-media/"; // folder inside the bucket
const CONTENT_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", mp4: "video/mp4" };

/** What the browser needs to upload one file. */
export type UploadTicket =
  | { provider: "s3"; key: string; url: string; contentType: string }
  | { provider: "supabase"; key: string; bucket: string; token: string };

export const s3Configured = () => Boolean(env.s3Bucket && env.s3Region && env.s3AccessKeyId && env.s3SecretAccessKey);

let s3: S3Client | null = null;
function s3Client() {
  s3 ??= new S3Client({
    region: env.s3Region,
    credentials: { accessKeyId: env.s3AccessKeyId, secretAccessKey: env.s3SecretAccessKey },
  });
  return s3;
}

let supa: SupabaseClient | null = null;
function supabaseBucket() {
  if (!env.supabaseUrl || !env.supabaseServiceKey) throw new Error("Supabase storage isn't configured.");
  supa ??= createClient(env.supabaseUrl, env.supabaseServiceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return supa.storage.from(env.storageBucket);
}

const s3Base = () => `https://${env.s3Bucket}.s3.${env.s3Region}.amazonaws.com/${S3_PREFIX}`;
const supabaseBase = () => `${env.supabaseUrl}/storage/v1/object/public/${env.storageBucket}/`;

export const storage = {
  /** A new random key, in S3 if it's configured. */
  newKey(ext: string) {
    const name = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
    return s3Configured() ? `s3/${name}` : name;
  },

  /** Permanent address of a file (what we store, e.g. for brand logos). Not readable by itself for S3. */
  canonicalUrl(key: string) {
    return key.startsWith("s3/") ? s3Base() + key.slice(3) : supabaseBase() + key;
  },

  /** A link that can actually be opened: signed and temporary for S3, public for Supabase. */
  publicUrl(key: string) {
    if (!key.startsWith("s3/")) return supabaseBase() + key;
    return presignS3Get({
      bucket: env.s3Bucket,
      region: env.s3Region,
      accessKeyId: env.s3AccessKeyId,
      secretAccessKey: env.s3SecretAccessKey,
      objectKey: S3_PREFIX + key.slice(3),
    });
  },

  /** Turns one of our URLs (permanent or signed) back into its key (null if it isn't ours). */
  keyFromUrl(rawUrl: string): string | null {
    const url = rawUrl.split("?")[0];
    let key: string | null = null;
    if (env.s3Bucket && url.startsWith(s3Base())) key = "s3/" + url.slice(s3Base().length);
    else if (env.supabaseUrl && url.startsWith(supabaseBase())) key = url.slice(supabaseBase().length);
    return key && KEY_RE.test(key) ? key : null;
  },

  async createUpload(key: string): Promise<UploadTicket> {
    if (!KEY_RE.test(key)) throw new Error("Invalid storage key");
    if (key.startsWith("s3/")) {
      const contentType = CONTENT_TYPES[key.split(".").pop()!];
      // The signature locks the exact file name and type; it expires in 15 minutes.
      const url = await getSignedUrl(s3Client(), new PutObjectCommand({ Bucket: env.s3Bucket, Key: S3_PREFIX + key.slice(3), ContentType: contentType }), { expiresIn: 900 });
      return { provider: "s3", key, url, contentType };
    }
    const { data, error } = await supabaseBucket().createSignedUploadUrl(key);
    if (error || !data) throw new Error(`Storage error: ${error?.message ?? "no upload URL"}`);
    return { provider: "supabase", key, bucket: env.storageBucket, token: data.token };
  },

  /** Read metadata using a separately signed HEAD request for private S3 objects. */
  async size(key: string): Promise<number> {
    if (!KEY_RE.test(key)) throw new Error("Invalid storage key");
    if (key.startsWith("s3/")) {
      const result = await s3Client().send(new HeadObjectCommand({ Bucket: env.s3Bucket, Key: S3_PREFIX + key.slice(3) }));
      return result.ContentLength ?? 0;
    }
    const response = await fetch(storage.publicUrl(key), { method: "HEAD", signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Storage metadata request failed (HTTP ${response.status}).`);
    return Number(response.headers.get("content-length") ?? 0);
  },
  async delete(key: string) {
    if (!KEY_RE.test(key)) return;
    if (key.startsWith("s3/")) await s3Client().send(new DeleteObjectCommand({ Bucket: env.s3Bucket, Key: S3_PREFIX + key.slice(3) }));
    else await supabaseBucket().remove([key]);
  },
};

export type Storage = typeof storage;
export function getStorage(): Storage {
  return storage;
}

/** Openable URL for a stored media key (used everywhere the UI shows media). */
export function mediaUrl(key: string) {
  return storage.publicUrl(key);
}

/** Openable URL for a stored permanent address (e.g. a brand logo), or the value unchanged. */
export function displayUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const key = storage.keyFromUrl(url);
  return key ? storage.publicUrl(key) : url;
}

/** Downloads a stored file's bytes (adapters that upload to LinkedIn/Pinterest need them). */
export async function fetchBytes(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Couldn't read media file (HTTP ${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

/** Reads part of a remote file with an HTTP Range request (for video metadata). */
export async function fetchRange(url: string, start: number, length: number): Promise<Buffer> {
  const res = await fetch(url, { headers: { Range: `bytes=${start}-${start + length - 1}` }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Couldn't read media file (HTTP ${res.status}).`);
  const buf = Buffer.from(await res.arrayBuffer());
  // A server that ignores Range returns the whole file; cut out the part we asked for.
  return res.status === 206 ? buf : buf.subarray(start, start + length);
}
