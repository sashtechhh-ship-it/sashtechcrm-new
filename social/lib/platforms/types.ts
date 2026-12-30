import type { Issue, MediaInfo, PlatformKey, ValidateInput } from "./rules";

// Every platform is an "adapter" with the same four abilities, so the rest of
// the app never needs to know platform details. Adding TikTok later = adding
// one new file that implements this interface and registering it in index.ts.

/** mode lets one platform offer several connect types (LinkedIn: "profile" or "organization"). */
export type OAuthStartContext = { state: string; codeChallenge?: string; redirectUri: string; mode?: string | null };

/** One account the user can choose to connect after OAuth. */
export type ConnectCandidate = {
  platform: PlatformKey;
  accountType: "PAGE" | "BUSINESS" | "PROFILE" | "ORGANIZATION" | "BOARD";
  externalId: string;
  name: string;
  avatarUrl?: string | null;
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null; // ISO
  meta?: Record<string, unknown>;
};

export type ConnectResult = {
  candidates: ConnectCandidate[];
  /** Plain-English explanation shown when nothing can be connected. */
  notice?: string;
};

/** Decrypted account, only ever built on the server. */
export type AccountCredentials = {
  id: string;
  platform: PlatformKey;
  accountType: string;
  externalId: string;
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: Date | null;
  meta: Record<string, unknown>;
};

export type RefreshResult = {
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt?: Date | null;
};

export type PublishMedia = MediaInfo & { publicUrl: string };

export type PublishInput = {
  text: string;
  media: PublishMedia[];
  firstComment?: string | null;
  /** Progress saved by a previous attempt (see PlatformError.state). */
  state?: Record<string, unknown> | null;
};

export type PublishResult = {
  platformPostId: string;
  permalink?: string | null;
  firstCommentError?: string | null;
};

export interface PlatformAdapter {
  platform: PlatformKey;
  /** Is this platform configured with app keys in the environment variables? */
  isConfigured(): boolean;
  connect: {
    authUrl(ctx: OAuthStartContext): string;
    /** Turn the OAuth callback into a list of accounts the user can pick. */
    handleCallback(params: { code: string; codeVerifier?: string | null; redirectUri: string; mode?: string | null }): Promise<ConnectResult>;
  };
  refreshToken(account: AccountCredentials): Promise<RefreshResult>;
  publish(account: AccountCredentials, input: PublishInput): Promise<PublishResult>;
  validate(input: ValidateInput): Issue[];
  /** Whether this platform uses PKCE. */
  usesPkce?: boolean;
}
