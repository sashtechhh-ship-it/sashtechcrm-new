// Platform errors are sorted into three kinds, because each needs a different
// reaction from the publishing engine:
//  - temporary: platform busy / rate limited / network blip → retry later
//  - auth: token expired or revoked → stop, mark account "Needs reconnect"
//  - permanent: the platform rejected the content → stop, show the reason
export type ErrorKind = "temporary" | "permanent" | "auth";

export class PlatformError extends Error {
  kind: ErrorKind;
  /**
   * Optional progress to keep for the next retry. Example: Instagram is still
   * processing a video; we save its container id so the retry continues with
   * it instead of uploading again. (Each server request on Vercel is short.)
   */
  state?: Record<string, unknown>;
  constructor(kind: ErrorKind, message: string, state?: Record<string, unknown>) {
    super(message);
    this.kind = kind;
    this.state = state;
  }
}

export function classifyUnknownError(e: unknown): PlatformError {
  if (e instanceof PlatformError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  // fetch() network failures (DNS, reset, timeout) are worth retrying.
  if (/fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket|network|aborted/i.test(msg)) {
    return new PlatformError("temporary", "Couldn't reach the platform (network problem). We'll retry automatically.");
  }
  return new PlatformError("permanent", msg || "Unknown error from the platform.");
}

/** Generic HTTP status → kind. Platform files refine this with their own codes. */
export function kindFromStatus(status: number): ErrorKind {
  if (status === 401) return "auth";
  if (status === 429 || status >= 500) return "temporary";
  return "permanent";
}

export const friendly = {
  rateLimited: (p: string) => `${p} is limiting how often we can post right now. We'll retry automatically.`,
  unavailable: (p: string) => `${p} is temporarily unavailable. We'll retry automatically.`,
  auth: (p: string) => `${p} no longer accepts this account's login. Please reconnect the account on the Accounts page.`,
};
