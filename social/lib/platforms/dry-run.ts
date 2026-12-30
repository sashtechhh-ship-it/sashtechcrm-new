import { randomUUID } from "node:crypto";
import { PlatformError } from "./errors";
import { RULES, type PlatformKey } from "./rules";
import type { ConnectCandidate, PublishInput, PublishResult } from "./types";

// Dry-run mode (SOCIAL_PUBLISH_MODE=dry-run, the default): the whole app works, but nothing is
// sent to any platform. Lets you test the full flow before platform approvals.
//
// Testing helpers: put one of these words in the post text to simulate errors:
//   #simulate-temporary-error  → fails twice, then succeeds (shows retries)
//   #simulate-error            → fails permanently (shows Failed + Retry button)

const attemptsSeen = new Map<string, number>();

export async function dryRunPublish(targetId: string, platform: PlatformKey, input: PublishInput): Promise<PublishResult> {
  await new Promise((r) => setTimeout(r, 300)); // feel a bit like a real call
  const label = RULES[platform].label;
  if (input.text.includes("#simulate-error")) {
    throw new PlatformError("permanent", `${label} (simulated) rejected the post: this is a simulated permanent error.`);
  }
  if (input.text.includes("#simulate-temporary-error")) {
    const n = (attemptsSeen.get(targetId) ?? 0) + 1;
    attemptsSeen.set(targetId, n);
    if (n <= 2) throw new PlatformError("temporary", `${label} (simulated) is busy. We'll retry automatically.`);
  }
  const id = `sim_${randomUUID().slice(0, 12)}`;
  return { platformPostId: id, permalink: null };
}

const NAMES: Record<PlatformKey, { type: ConnectCandidate["accountType"]; name: string }> = {
  FACEBOOK: { type: "PAGE", name: "Demo Facebook Page" },
  INSTAGRAM: { type: "BUSINESS", name: "@demo.instagram" },
  LINKEDIN: { type: "PROFILE", name: "Demo LinkedIn Profile" },
  PINTEREST: { type: "BOARD", name: "Demo Pinterest board" },
};

/** A fake account used by "Connect (simulated)" in dry-run mode. */
export function simulatedCandidate(platform: PlatformKey, label?: string): ConnectCandidate {
  const n = NAMES[platform];
  return {
    platform,
    accountType: n.type,
    externalId: `sim-${randomUUID().slice(0, 8)}`,
    name: label?.trim() || n.name,
    avatarUrl: null,
    accessToken: `simulated-${randomUUID()}`,
    refreshToken: null,
    tokenExpiresAt: null,
    meta: { simulated: true },
  };
}
