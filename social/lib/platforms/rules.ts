// Platform limits and validation. This file has NO server-only imports so the
// composer can run exactly the same checks in the browser while you type.
// The server runs them again before saving, so the browser can't be bypassed.
//
// Numbers come from each platform's public API docs. They change occasionally;
// if a platform rejects something these rules allowed, adjust the numbers here.

export type PlatformKey = "FACEBOOK" | "INSTAGRAM" | "LINKEDIN" | "PINTEREST";
export const PLATFORMS: PlatformKey[] = ["FACEBOOK", "INSTAGRAM", "LINKEDIN", "PINTEREST"];

export type MediaInfo = {
  id: string;
  name: string;
  kind: "IMAGE" | "VIDEO";
  mimeType: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  durationSec?: number | null;
};

export type ValidateInput = {
  text: string;
  media: MediaInfo[];
  firstComment?: string | null;
};

export type Issue = { platform: PlatformKey; message: string };

export type PlatformRules = {
  label: string;
  maxChars: number;
  maxImages: number;
  maxVideos: number;
  allowMixedMedia: boolean;
  requiresMedia: boolean;
  requiresTextOrMedia: boolean;
  imageTypes: string[];
  maxImageMB: number;
  maxVideoMB: number;
  minVideoSec: number;
  maxVideoSec: number;
  /** width / height range allowed for images, e.g. Instagram 4:5 .. 1.91:1 */
  imageAspect?: [number, number];
  supportsFirstComment: boolean;
  color: string;
};

const MB = 1024 * 1024;

export const RULES: Record<PlatformKey, PlatformRules> = {
  FACEBOOK: {
    label: "Facebook",
    maxChars: 63206,
    maxImages: 10,
    maxVideos: 1,
    allowMixedMedia: false,
    requiresMedia: false,
    requiresTextOrMedia: true,
    imageTypes: ["image/jpeg", "image/png"],
    maxImageMB: 10,
    maxVideoMB: 1024,
    minVideoSec: 1,
    maxVideoSec: 20 * 60,
    supportsFirstComment: true,
    color: "#1877F2",
  },
  INSTAGRAM: {
    label: "Instagram",
    maxChars: 2200,
    maxImages: 10,
    maxVideos: 10, // a carousel may contain videos
    allowMixedMedia: true,
    requiresMedia: true,
    requiresTextOrMedia: true,
    imageTypes: ["image/jpeg"], // the Instagram API only accepts JPEG images
    maxImageMB: 8,
    maxVideoMB: 300,
    minVideoSec: 3,
    maxVideoSec: 15 * 60,
    imageAspect: [0.8, 1.91],
    supportsFirstComment: true,
    color: "#E1306C",
  },
  LINKEDIN: {
    label: "LinkedIn",
    maxChars: 3000,
    maxImages: 20,
    maxVideos: 1,
    allowMixedMedia: false,
    requiresMedia: false,
    requiresTextOrMedia: true,
    imageTypes: ["image/jpeg", "image/png"],
    maxImageMB: 10,
    maxVideoMB: 500,
    minVideoSec: 3,
    maxVideoSec: 30 * 60,
    supportsFirstComment: true,
    color: "#0A66C2",
  },
  PINTEREST: {
    label: "Pinterest",
    maxChars: 500,
    maxImages: 5, // 2–5 images become a carousel Pin
    maxVideos: 1,
    allowMixedMedia: false,
    requiresMedia: true,
    requiresTextOrMedia: true,
    imageTypes: ["image/jpeg", "image/png"],
    maxImageMB: 20,
    maxVideoMB: 2048,
    minVideoSec: 4,
    maxVideoSec: 15 * 60,
    supportsFirstComment: false,
    color: "#E60023",
  },
};

// ---- Character counting ------------------------------------------------------

/**
 * Counts like the platforms do (UTF-16 units). Styled letters such as 𝗯𝗼𝗹𝗱 and
 * most emoji therefore count as 2, so we never let a post go over a limit.
 */
export function countChars(_platform: PlatformKey, text: string): number {
  return text.length;
}

// ---- Validation -----------------------------------------------------------------

function aspectLabel(r: number) {
  return r.toFixed(2).replace(/\.?0+$/, "");
}

export function validateFor(platform: PlatformKey, input: ValidateInput): Issue[] {
  const r = RULES[platform];
  const issues: Issue[] = [];
  const add = (message: string) => issues.push({ platform, message });
  const text = input.text ?? "";
  const images = input.media.filter((m) => m.kind === "IMAGE");
  const videos = input.media.filter((m) => m.kind === "VIDEO");

  const chars = countChars(platform, text);
  if (chars > r.maxChars) {
    add(`Text is too long for ${r.label}: ${chars} of ${r.maxChars} characters. Shorten it or add a ${r.label}-specific version.`);
  }
  if (r.requiresMedia && input.media.length === 0) {
    add(`${r.label} needs at least one image or video.`);
  }
  if (r.requiresTextOrMedia && !text.trim() && input.media.length === 0) {
    add(`Add some text or media for ${r.label}.`);
  }
  if (!r.allowMixedMedia && images.length > 0 && videos.length > 0) {
    add(`${r.label} can't mix images and videos in one post. Use only images, or a single video.`);
  }
  if (images.length > r.maxImages) {
    add(`${r.label} allows at most ${r.maxImages} images per post (you have ${images.length}).`);
  }
  if (platform === "INSTAGRAM") {
    if (input.media.length > 10) add(`Instagram carousels allow at most 10 items (you have ${input.media.length}).`);
  } else if (videos.length > r.maxVideos) {
    add(`${r.label} allows only ${r.maxVideos} video per post.`);
  }

  for (const m of images) {
    if (!r.imageTypes.includes(m.mimeType)) {
      add(
        platform === "INSTAGRAM"
          ? `"${m.name}" is a PNG. Instagram only accepts JPG images. Save it as JPG and upload it again.`
          : `"${m.name}" is not a supported image type for ${r.label}. Use JPG or PNG.`,
      );
    }
    if (m.sizeBytes > r.maxImageMB * MB) {
      add(`"${m.name}" is larger than ${r.maxImageMB} MB, the ${r.label} limit for images. Export a smaller file.`);
    }
    if (r.imageAspect && m.width && m.height) {
      const ratio = m.width / m.height;
      const [min, max] = r.imageAspect;
      if (ratio < min - 0.01 || ratio > max + 0.01) {
        add(
          `"${m.name}" has an aspect ratio of ${aspectLabel(ratio)}:1. ${r.label} needs between 4:5 (portrait) and 1.91:1 (landscape). Crop it, e.g. to 1080×1350 or 1080×1080.`,
        );
      }
    }
  }

  for (const m of videos) {
    if (m.mimeType !== "video/mp4") add(`"${m.name}" must be an MP4 video for ${r.label}.`);
    if (m.sizeBytes > r.maxVideoMB * MB) {
      add(`"${m.name}" is larger than ${r.maxVideoMB} MB, the ${r.label} limit for videos.`);
    }
    if (m.durationSec != null) {
      const maxSec = platform === "INSTAGRAM" && input.media.length > 1 ? 60 : r.maxVideoSec;
      if (m.durationSec < r.minVideoSec) add(`"${m.name}" is too short for ${r.label} (minimum ${r.minVideoSec} seconds).`);
      if (m.durationSec > maxSec) {
        add(`"${m.name}" is ${Math.round(m.durationSec)} seconds long. ${r.label} allows up to ${maxSec} seconds${platform === "INSTAGRAM" && input.media.length > 1 ? " for videos inside a carousel" : ""}.`);
      }
    }
  }

  if (platform === "INSTAGRAM") {
    const hashtags = (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
    if (hashtags > 30) add(`Instagram allows at most 30 hashtags (you have ${hashtags}).`);
    const mentions = (text.match(/@[\w.]+/g) ?? []).length;
    if (mentions > 20) add(`Instagram allows at most 20 @mentions (you have ${mentions}).`);
  }

  if (input.firstComment && input.firstComment.trim()) {
    if (r.supportsFirstComment && countChars(platform, input.firstComment) > r.maxChars) {
      add(`The first comment is too long for ${r.label}.`);
    }
  }
  return issues;
}

/** Text that will actually be sent to a platform (override wins over main text). */
export function effectiveText(platform: PlatformKey, text: string, overrides: Partial<Record<PlatformKey, string>>) {
  const o = overrides[platform];
  return o !== undefined && o !== null && o.trim() !== "" ? o : text;
}
