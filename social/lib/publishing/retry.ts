import type { ErrorKind } from "../platforms/errors";

// Retry policy, kept pure so it's easy to test.
// A temporary error is retried up to 3 times (so at most 4 tries in total),
// waiting longer each time to give the platform room to recover.
export const MAX_RETRIES = 3;
const DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000];

export function retryDelayMs(retryNumber: number): number {
  return DELAYS_MS[Math.min(retryNumber - 1, DELAYS_MS.length - 1)];
}

/** attempts = how many tries have been made INCLUDING the one that just failed. */
export function decideAfterError(kind: ErrorKind, attempts: number): { action: "retry"; delayMs: number } | { action: "fail" } {
  if (kind === "temporary" && attempts <= MAX_RETRIES) return { action: "retry", delayMs: retryDelayMs(attempts) };
  return { action: "fail" };
}
