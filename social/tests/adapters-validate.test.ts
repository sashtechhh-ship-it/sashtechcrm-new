import { describe, expect, it } from "vitest";
import { adapters } from "@/social/lib/platforms";
import { type MediaInfo } from "@/social/lib/platforms/rules";
import { pinLink, pinTitle } from "@/social/lib/platforms/pinterest";
import { toLinkedInText } from "@/social/lib/platforms/linkedin";

const jpg = (o: Partial<MediaInfo> = {}): MediaInfo => ({ id: Math.random().toString(), name: "photo.jpg", kind: "IMAGE", mimeType: "image/jpeg", sizeBytes: 500_000, width: 1080, height: 1080, ...o });
const png = (o: Partial<MediaInfo> = {}) => jpg({ name: "pic.png", mimeType: "image/png", ...o });
const mp4 = (o: Partial<MediaInfo> = {}): MediaInfo => ({ id: Math.random().toString(), name: "clip.mp4", kind: "VIDEO", mimeType: "video/mp4", sizeBytes: 5_000_000, width: 1080, height: 1920, durationSec: 30, ...o });

describe("Pinterest validate", () => {
  const v = adapters.PINTEREST.validate;
  it("needs an image or video", () => expect(v({ text: "Pin text", media: [] })[0].message).toMatch(/at least one image or video/));
  it("accepts JPG and PNG and up to 5 images", () => {
    expect(v({ text: "x", media: [jpg(), png()] })).toEqual([]);
    expect(v({ text: "x", media: Array.from({ length: 6 }, () => jpg()) }).some((i) => /at most 5/.test(i.message))).toBe(true);
  });
  it("limits the description to 500 characters", () => {
    expect(v({ text: "a".repeat(501), media: [jpg()] }).some((i) => /too long/.test(i.message))).toBe(true);
  });
  it("needs videos of at least 4 seconds", () => {
    expect(v({ text: "x", media: [mp4({ durationSec: 2 })] }).some((i) => /too short/.test(i.message))).toBe(true);
  });
  it("uses the first line as title and the first link as destination", () => {
    expect(pinTitle("\nSpring menu\nmore text")).toBe("Spring menu");
    expect(pinLink("See https://acme.test/menu now")).toBe("https://acme.test/menu");
  });
});

describe("Instagram validate", () => {
  const v = adapters.INSTAGRAM.validate;
  it("requires media", () => expect(v({ text: "caption only", media: [] })[0].message).toMatch(/at least one image or video/));
  it("rejects PNG with a clear fix", () => expect(v({ text: "", media: [png()] })[0].message).toMatch(/only accepts JPG/));
  it("checks aspect ratio between 4:5 and 1.91:1", () => {
    expect(v({ text: "", media: [jpg({ width: 1080, height: 1350 })] })).toEqual([]);
    expect(v({ text: "", media: [jpg({ width: 1080, height: 1920 })] })[0].message).toMatch(/aspect ratio/);
    expect(v({ text: "", media: [jpg({ width: 3000, height: 1000 })] })[0].message).toMatch(/aspect ratio/);
  });
  it("limits carousels to 10 items and 60s videos inside them", () => {
    expect(v({ text: "", media: Array.from({ length: 11 }, () => jpg()) }).some((i) => /10 items/.test(i.message))).toBe(true);
    expect(v({ text: "", media: [jpg(), mp4({ durationSec: 90 })] }).some((i) => /carousel/.test(i.message))).toBe(true);
  });
  it("limits captions to 2200 characters and 30 hashtags", () => {
    expect(v({ text: "a".repeat(2201), media: [jpg()] }).some((i) => /too long/.test(i.message))).toBe(true);
    const tags = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(" ");
    expect(v({ text: tags, media: [jpg()] }).some((i) => /30 hashtags/.test(i.message))).toBe(true);
  });
  it("allows mixed image/video carousels", () => expect(v({ text: "", media: [jpg(), mp4()] })).toEqual([]));
});

describe("Facebook validate", () => {
  const v = adapters.FACEBOOK.validate;
  it("accepts text-only and PNG images", () => {
    expect(v({ text: "hi", media: [] })).toEqual([]);
    expect(v({ text: "hi", media: [png()] })).toEqual([]);
  });
  it("rejects more than one video or oversized images", () => {
    expect(v({ text: "", media: [mp4(), mp4()] }).some((i) => /only 1 video/.test(i.message))).toBe(true);
    expect(v({ text: "", media: [jpg({ sizeBytes: 11 * 1024 * 1024 })] }).some((i) => /10 MB/.test(i.message))).toBe(true);
  });
  it("rejects non-MP4 video types", () => {
    expect(v({ text: "", media: [mp4({ mimeType: "video/quicktime" })] }).some((i) => /MP4/.test(i.message))).toBe(true);
  });
});

describe("LinkedIn validate", () => {
  const v = adapters.LINKEDIN.validate;
  it("limits text to 3000 characters", () => {
    expect(v({ text: "a".repeat(3000), media: [] })).toEqual([]);
    expect(v({ text: "a".repeat(3001), media: [] })[0].message).toMatch(/3001 of 3000/);
  });
  it("allows up to 20 images", () => {
    expect(v({ text: "x", media: Array.from({ length: 20 }, () => jpg()) })).toEqual([]);
    expect(v({ text: "x", media: Array.from({ length: 21 }, () => jpg()) }).length).toBeGreaterThan(0);
  });
  it("escapes LinkedIn's special characters and keeps hashtags", () => {
    expect(toLinkedInText("Hi (team) #launch")).toBe("Hi \\(team\\) {hashtag|\\#|launch}");
  });
});
