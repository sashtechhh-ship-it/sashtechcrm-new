import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "@/social/lib/crypto";

describe("token encryption", () => {
  it("round-trips and never stores the plain token", () => {
    const enc = encrypt("secret-access-token");
    expect(enc).not.toContain("secret-access-token");
    expect(decrypt(enc)).toBe("secret-access-token");
  });
  it("uses a fresh random IV each time", () => {
    expect(encrypt("same")).not.toBe(encrypt("same"));
  });
  it("detects tampering", () => {
    const parts = encrypt("value").split(":");
    const data = Buffer.from(parts[3], "base64");
    data[0] ^= 0xff;
    parts[3] = data.toString("base64");
    expect(() => decrypt(parts.join(":"))).toThrow();
  });
});
