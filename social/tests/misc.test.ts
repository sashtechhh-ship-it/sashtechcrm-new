import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import { nextFreeSlotPure } from "@/social/lib/publishing/slots";
import { parseSignedRequest } from "@/social/lib/meta-signed-request";
import { sniff } from "@/social/lib/media/inspect";
import { localInputToUtc, utcToLocalInput } from "@/social/lib/tz";
import { decodeSession, encodeSession } from "@/social/lib/session";
import { getStorage } from "@/social/lib/storage";

describe("queue slots", () => {
  const now = new Date("2026-03-02T10:00:00Z"); // a Monday
  it("picks the next slot in the brand timezone", () => {
    const slot = nextFreeSlotPure([{ accountId: "a", dayOfWeek: 3, time: "09:00" }], new Set(), "Europe/Paris", now);
    expect(slot?.toISOString()).toBe("2026-03-04T08:00:00.000Z"); // Wed 09:00 Paris = 08:00 UTC
  });
  it("skips slots that are already taken and past times", () => {
    const slots = [{ accountId: "a", dayOfWeek: 1, time: "09:00" }, { accountId: "a", dayOfWeek: 1, time: "15:00" }];
    const taken = new Set(["a|2026-03-02T15:00:00.000Z"]);
    expect(nextFreeSlotPure(slots, taken, "UTC", now)?.toISOString()).toBe("2026-03-09T09:00:00.000Z");
  });
  it("returns null when there are no slots", () => expect(nextFreeSlotPure([], new Set(), "UTC", now)).toBeNull());
});

describe("Meta signed_request", () => {
  const secret = "app-secret";
  const sign = (payload: object, key = secret) => {
    const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return `${crypto.createHmac("sha256", key).update(p).digest("base64url")}.${p}`;
  };
  it("accepts a correctly signed request", () => expect(parseSignedRequest(sign({ user_id: "123", algorithm: "HMAC-SHA256" }), secret)?.user_id).toBe("123"));
  it("rejects a forged signature", () => expect(parseSignedRequest(sign({ user_id: "123" }, "wrong"), secret)).toBeNull());
});

describe("upload type detection", () => {
  it("trusts file bytes, not names", () => {
    expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mimeType).toBe("image/jpeg");
    expect(sniff(Buffer.from("89504e470d0a1a0a0000", "hex"))?.mimeType).toBe("image/png");
    expect(sniff(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom")]))?.mimeType).toBe("video/mp4");
    expect(sniff(Buffer.from("<?php echo 1; ?>"))).toBeNull();
    expect(sniff(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypqt  ")]))).toBeNull();
  });
});

describe("timezones", () => {
  it("converts brand-local input to UTC and back", () => {
    const utc = localInputToUtc("2026-07-01T09:30", "America/New_York");
    expect(utc.toISOString()).toBe("2026-07-01T13:30:00.000Z");
    expect(utcToLocalInput(utc, "America/New_York")).toBe("2026-07-01T09:30");
  });
});

describe("Social session cookie", () => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  it("accepts its own signed cookie", () => {
    expect(decodeSession(encodeSession({ uid: "u1", crm: "c1", exp }))?.uid).toBe("u1");
  });
  it("rejects tampered or expired cookies", () => {
    const good = encodeSession({ uid: "u1", crm: "c1", exp });
    const [data, sig] = good.split(".");
    const forged = Buffer.from(JSON.stringify({ uid: "admin", crm: "c1", exp })).toString("base64url");
    expect(decodeSession(`${forged}.${sig}`)).toBeNull();
    expect(decodeSession(`${data}.x${sig.slice(1)}`)).toBeNull();
    expect(decodeSession(encodeSession({ uid: "u1", crm: "c1", exp: 1 }))).toBeNull();
    expect(decodeSession(undefined)).toBeNull();
  });
});

describe("S3 storage URLs", () => {
  it("puts new files in S3 and recognises only our own S3 links", () => {
    Object.assign(process.env, { SOCIAL_S3_BUCKET: "my-bucket", SOCIAL_S3_REGION: "eu-north-1", SOCIAL_S3_ACCESS_KEY_ID: "AKIATEST", SOCIAL_S3_SECRET_ACCESS_KEY: "secret" });
    try {
      const s = getStorage();
      const key = s.newKey("jpg");
      expect(key).toMatch(/^s3\/[a-f0-9]{32}\.jpg$/);
      const permanent = s.canonicalUrl(key);
      expect(permanent).toBe(`https://my-bucket.s3.eu-north-1.amazonaws.com/social-media/${key.slice(3)}`);
      const viewable = s.publicUrl(key);
      expect(viewable.startsWith(permanent + "?X-Amz-Algorithm=")).toBe(true); // private bucket: signed link
      expect(s.keyFromUrl(permanent)).toBe(key);
      expect(s.keyFromUrl(viewable)).toBe(key);
      expect(s.keyFromUrl("https://other-bucket.s3.eu-north-1.amazonaws.com/social-media/" + key.slice(3))).toBeNull();
      // Files uploaded earlier to Supabase keep their Supabase address.
      expect(s.publicUrl("a".repeat(32) + ".png")).toContain("/storage/v1/object/public/");
    } finally {
      for (const k of ["SOCIAL_S3_BUCKET", "SOCIAL_S3_REGION", "SOCIAL_S3_ACCESS_KEY_ID", "SOCIAL_S3_SECRET_ACCESS_KEY"]) delete process.env[k];
    }
  });
  it("signs an upload link locked to one file and type", async () => {
    Object.assign(process.env, { SOCIAL_S3_BUCKET: "my-bucket", SOCIAL_S3_REGION: "eu-north-1", SOCIAL_S3_ACCESS_KEY_ID: "AKIATEST", SOCIAL_S3_SECRET_ACCESS_KEY: "secret" });
    try {
      const s = getStorage();
      const key = s.newKey("png");
      const t = await s.createUpload(key);
      expect(t.provider).toBe("s3");
      if (t.provider === "s3") {
        expect(t.url).toContain(`/social-media/${key.slice(3)}`);
        expect(t.url).toContain("X-Amz-Signature=");
        expect(t.url).toContain("X-Amz-Expires=900");
        expect(t.contentType).toBe("image/png");
      }
      await expect(s.createUpload("../evil.png")).rejects.toThrow();
    } finally {
      for (const k of ["SOCIAL_S3_BUCKET", "SOCIAL_S3_REGION", "SOCIAL_S3_ACCESS_KEY_ID", "SOCIAL_S3_SECRET_ACCESS_KEY"]) delete process.env[k];
    }
  });
});

describe("storage URLs", () => {
  it("only accepts logos from our own bucket", () => {
    const s = getStorage();
    const key = s.newKey("png");
    expect(s.keyFromUrl(s.publicUrl(key))).toBe(key);
    expect(s.keyFromUrl(`https://evil.example/${key}`)).toBeNull();
    expect(s.keyFromUrl(s.publicUrl("../../etc/passwd"))).toBeNull();
  });
});

import { socialDatabaseUrl } from "@/social/lib/db";
describe("database address", () => {
  it("adds the settings Supabase's pooler needs when they're missing", () => {
    const u = new URL(socialDatabaseUrl("postgresql://postgres.abc:pw@aws-0-x.pooler.supabase.com:6543/postgres"));
    expect(u.searchParams.get("schema")).toBe("social");
    expect(u.searchParams.get("pgbouncer")).toBe("true");
    expect(u.searchParams.get("connection_limit")).toBe("10");
  });
  it("keeps settings that are already there", () => {
    const u = new URL(socialDatabaseUrl("postgresql://u:p@localhost:5432/db?schema=other"));
    expect(u.searchParams.get("schema")).toBe("other");
    expect(u.searchParams.has("pgbouncer")).toBe(false);
  });
});

import { presignS3Get } from "@/social/lib/storage/s3-presign";
describe("S3 private links", () => {
  it("keep the signature format that AWS accepted in a live check", () => {
    // This exact algorithm was verified against Amazon S3 (a signed link was
    // accepted; a wrong key was rejected with SignatureDoesNotMatch). Pin it so
    // a future change can't silently break image links.
    const now = new Date("2026-11-05T00:00:00Z");
    const u = new URL(presignS3Get({ bucket: "my-bucket-123", region: "eu-north-1", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", objectKey: "social-media/abc def.jpg", expiresSec: 3600, now }));
    expect(u.pathname).toBe("/social-media/abc%20def.jpg");
    expect(u.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
    expect(u.searchParams.get("X-Amz-Signature")).toBe("e3ab0b416342e6c071a198c0bb0838ac5b12e58b867db079e70a04347e83d0fe");
  });
  it("never lasts longer than AWS allows (7 days)", () => {
    const u = presignS3Get({ bucket: "b", region: "eu-north-1", accessKeyId: "A", secretAccessKey: "S", objectKey: "k.jpg", expiresSec: 999999 });
    expect(new URL(u).searchParams.get("X-Amz-Expires")).toBe("604800");
  });
});

import { env as socialEnv } from "@/social/lib/env";
describe("settings pasted with quotes", () => {
  it("are cleaned up automatically", () => {
    process.env.SOCIAL_S3_REGION = ' "eu-north-1" ';
    process.env.SOCIAL_S3_BUCKET = "'my-bucket'";
    try {
      expect(socialEnv.s3Region).toBe("eu-north-1");
      expect(socialEnv.s3Bucket).toBe("my-bucket");
    } finally {
      delete process.env.SOCIAL_S3_REGION;
      delete process.env.SOCIAL_S3_BUCKET;
    }
  });
});
