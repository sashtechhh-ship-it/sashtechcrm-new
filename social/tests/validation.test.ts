import { describe, expect, it } from "vitest";
import { postInput } from "@/social/lib/validation/schemas";

const draft = { brandId: "brand-1", accountIds: [], text: "Draft", mediaIds: [], intent: "draft" };

describe("post input validation after Zod upgrade", () => {
  it("defaults missing platform text to an empty map", () => {
    expect(postInput.parse(draft).platformText).toEqual({});
  });
  it("accepts text for just one platform", () => {
    expect(postInput.parse({ ...draft, platformText: { FACEBOOK: "Hello" } }).platformText).toEqual({ FACEBOOK: "Hello" });
  });
  it("rejects unknown platforms and oversized values", () => {
    expect(postInput.safeParse({ ...draft, platformText: { UNKNOWN: "Hello" } }).success).toBe(false);
    expect(postInput.safeParse({ ...draft, platformText: { FACEBOOK: "x".repeat(70001) } }).success).toBe(false);
    expect(postInput.safeParse({ ...draft, accountIds: Array(51).fill("account") }).success).toBe(false);
  });
});
