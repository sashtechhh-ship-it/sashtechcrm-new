import crypto from "node:crypto";

// Creates a temporary private link to read one S3 file (AWS Signature V4,
// "query string" form). The bucket stays private: only someone holding the
// link can read that one file, and only until it expires.
// The time is rounded down to the start of the UTC day so a file keeps the
// same link all day (browsers can cache images instead of re-downloading).

const hmac = (key: crypto.BinaryLike, data: string) => crypto.createHmac("sha256", key).update(data).digest();
const sha256 = (data: string) => crypto.createHash("sha256").update(data).digest("hex");
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

export function presignS3Get(opts: {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  objectKey: string;
  expiresSec?: number;
  now?: Date;
}): string {
  const { bucket, region, accessKeyId, secretAccessKey, objectKey } = opts;
  const expires = Math.min(opts.expiresSec ?? 7 * 86400, 7 * 86400); // AWS maximum is 7 days
  const day = new Date(opts.now ?? Date.now());
  day.setUTCHours(0, 0, 0, 0);
  const amzDate = day.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); // YYYYMMDDTHHMMSSZ
  const date = amzDate.slice(0, 8);
  const host = `${bucket}.s3.${region}.amazonaws.com`;
  const path = "/" + objectKey.split("/").map(enc).join("/");
  const scope = `${date}/${region}/s3/aws4_request`;
  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expires),
    "X-Amz-SignedHeaders": "host",
  };
  const canonicalQuery = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join("&");
  const canonicalRequest = ["GET", path, canonicalQuery, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, date), region), "s3"), "aws4_request");
  const signature = crypto.createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  return `https://${host}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
