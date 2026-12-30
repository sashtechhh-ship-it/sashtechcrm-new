import { facebookAdapter } from "./facebook";
import { instagramAdapter } from "./instagram";
import { linkedinAdapter } from "./linkedin";
import { pinterestAdapter } from "./pinterest";
import type { PlatformKey } from "./rules";
import type { PlatformAdapter } from "./types";

// The registry of platform adapters. To add a platform: write an adapter that
// implements PlatformAdapter, add it to the Platform enum in schema.prisma and
// rules.ts, and register it here.
export const adapters: Record<PlatformKey, PlatformAdapter> = {
  FACEBOOK: facebookAdapter,
  INSTAGRAM: instagramAdapter,
  LINKEDIN: linkedinAdapter,
  PINTEREST: pinterestAdapter,
};

export function getAdapter(platform: string): PlatformAdapter {
  const a = adapters[platform as PlatformKey];
  if (!a) throw new Error(`Unknown platform ${platform}`);
  return a;
}

export function platformFromSlug(slug: string): PlatformKey | null {
  const p = slug.toUpperCase();
  return p in adapters ? (p as PlatformKey) : null;
}
