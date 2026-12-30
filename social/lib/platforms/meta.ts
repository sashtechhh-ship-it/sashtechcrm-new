import { env } from "../env";
import { PlatformError, friendly, kindFromStatus } from "./errors";
import { form, http } from "./http";
import type { ConnectCandidate, ConnectResult, OAuthStartContext } from "./types";
import { sleep } from "../utils";

// Shared code for Facebook Pages and Instagram (both use Meta's Graph API and
// the same "Login with Facebook" flow).

const graphBase = () => `https://graph.facebook.com/${env.metaGraphVersion}`;
const videoBase = () => `https://graph-video.facebook.com/${env.metaGraphVersion}`;

// Permissions we ask for. Pages: list + post + comment. Instagram: publish + comment.
export const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "pages_manage_engagement",
  "business_management",
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
];

type GraphErr = { error?: { message?: string; code?: number; error_subcode?: number; is_transient?: boolean; error_user_msg?: string } };

/** Translate Graph API errors into plain English + the right retry behaviour. */
export function translateMetaError(label: string) {
  return (status: number, body: unknown): PlatformError => {
    const err = (body as GraphErr)?.error ?? {};
    const code = err.code ?? 0;
    const sub = err.error_subcode ?? 0;
    const raw = err.error_user_msg || err.message || `HTTP ${status}`;
    if (code === 190 || code === 102 || sub === 463 || sub === 460) return new PlatformError("auth", friendly.auth(label));
    if (code === 10 || code === 200 || (code >= 200 && code <= 299)) {
      return new PlatformError("auth", `${label} says this app is missing a permission (${raw}). Reconnect the account and accept all requested permissions.`);
    }
    if ([4, 17, 32, 613, 80001, 80002].includes(code) || code === 9 || sub === 2207051) {
      return new PlatformError("temporary", friendly.rateLimited(label));
    }
    if (err.is_transient || code === 1 || code === 2 || status >= 500) return new PlatformError("temporary", friendly.unavailable(label));
    if (code === 9004 || sub === 2207052) {
      return new PlatformError("permanent", `${label} couldn't download the media from this app. Make sure the social-media storage bucket is public and the file still exists.`);
    }
    if (code === 36003 || sub === 2207009) return new PlatformError("permanent", `${label} rejected the image's aspect ratio. Use between 4:5 and 1.91:1.`);
    if (sub === 2207026) return new PlatformError("permanent", `${label} rejected the video format. Export it as an MP4 (H.264 video, AAC audio).`);
    if (code === 368) return new PlatformError("permanent", `${label} blocked this post as it may go against their rules: ${raw}`);
    if (code === 506) return new PlatformError("permanent", `${label} rejected this as a duplicate of a recent post.`);
    return new PlatformError(kindFromStatus(status), `${label} rejected the post: ${raw}`);
  };
}

export async function graphGet(path: string, params: Record<string, string>, label: string) {
  const qs = new URLSearchParams(params);
  const r = await http(`${graphBase()}/${path}?${qs}`, { method: "GET" }, translateMetaError(label));
  return r.body as Record<string, unknown>;
}

export async function graphPost(path: string, params: Record<string, string | number | boolean | undefined>, label: string, video = false) {
  const r = await http(
    `${video ? videoBase() : graphBase()}/${path}`,
    { method: "POST", body: form(params), timeoutMs: video ? 300_000 : 90_000 },
    translateMetaError(label),
  );
  return r.body as Record<string, unknown>;
}

export function metaConfigured() {
  return Boolean(env.metaAppId && env.metaAppSecret);
}

export function metaAuthUrl(ctx: OAuthStartContext): string {
  const p = new URLSearchParams({
    client_id: env.metaAppId,
    redirect_uri: ctx.redirectUri,
    state: ctx.state,
    response_type: "code",
  });
  // Apps created with "Facebook Login for Business" use a configuration id
  // instead of a scope list. Support both.
  if (process.env.META_LOGIN_CONFIG_ID) p.set("config_id", process.env.META_LOGIN_CONFIG_ID);
  else p.set("scope", META_SCOPES.join(","));
  return `https://www.facebook.com/${env.metaGraphVersion}/dialog/oauth?${p}`;
}

type PageRow = {
  id: string;
  name: string;
  access_token: string;
  picture?: { data?: { url?: string } };
  instagram_business_account?: { id: string; username?: string; name?: string; profile_picture_url?: string };
};

/**
 * Exchange the OAuth code for a long-lived user token, then list the Pages the
 * user granted. Page tokens obtained from a long-lived user token don't expire,
 * which is why Facebook/Instagram accounts rarely need reconnecting.
 */
export async function metaHandleCallback(
  mode: "FACEBOOK" | "INSTAGRAM" | "BOTH",
  code: string,
  redirectUri: string,
): Promise<ConnectResult> {
  const label = mode === "INSTAGRAM" ? "Instagram" : "Facebook";
  const short = await graphGet(
    "oauth/access_token",
    { client_id: env.metaAppId, client_secret: env.metaAppSecret, redirect_uri: redirectUri, code },
    label,
  );
  const long = await graphGet(
    "oauth/access_token",
    {
      grant_type: "fb_exchange_token",
      client_id: env.metaAppId,
      client_secret: env.metaAppSecret,
      fb_exchange_token: String(short.access_token),
    },
    label,
  );
  const userToken = String(long.access_token);
  const me = await graphGet("me", { fields: "id,name", access_token: userToken }, label);
  const pagesRes = await graphGet(
    "me/accounts",
    {
      fields: "id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}",
      limit: "100",
      access_token: userToken,
    },
    label,
  );
  const pages = ((pagesRes.data as PageRow[]) ?? []).filter((p) => p.access_token);
  const fbUserId = String(me.id);

  if (pages.length === 0) {
    return {
      candidates: [],
      notice:
        "No Facebook Pages were shared. You must be an admin of the Page, and tick the Page (and its Instagram account) in the Facebook permission window. Personal Facebook profiles can't be posted to by apps.",
    };
  }
  const facebook = pages.map<ConnectCandidate>((p) => ({
    platform: "FACEBOOK",
    accountType: "PAGE",
    externalId: p.id,
    name: p.name,
    avatarUrl: p.picture?.data?.url ?? null,
    accessToken: p.access_token,
    meta: { fbUserId },
  }));
  const instagram = pages
    .filter((p) => p.instagram_business_account?.id)
    .map<ConnectCandidate>((p) => {
      const ig = p.instagram_business_account!;
      return {
        platform: "INSTAGRAM",
        accountType: "BUSINESS",
        externalId: ig.id,
        name: ig.username ? `@${ig.username}` : ig.name ?? p.name,
        avatarUrl: ig.profile_picture_url ?? null,
        accessToken: p.access_token,
        meta: { fbUserId, pageId: p.id, pageName: p.name, username: ig.username ?? null },
      };
    });
  const igNotice =
    "No Instagram Business or Creator account is linked to these Pages, so only Facebook can be connected. Personal Instagram accounts can't publish through apps: in the Instagram app switch to a Professional account, link it to the Facebook Page, then connect again.";
  if (mode === "FACEBOOK") return { candidates: facebook };
  if (mode === "INSTAGRAM") return instagram.length ? { candidates: instagram } : { candidates: [], notice: igNotice };
  return { candidates: [...facebook, ...instagram], notice: instagram.length ? undefined : igNotice };
}

/** Meta page tokens don't expire; "refresh" just checks the token still works. */
export async function metaCheckToken(token: string, label: string) {
  await graphGet("me", { fields: "id", access_token: token }, label);
  return { accessToken: token, tokenExpiresAt: null };
}

/** Instagram processes uploaded media asynchronously; wait until it's ready. */
export async function waitForIgContainer(containerId: string, token: string, maxWaitMs = 25_000, state?: Record<string, unknown>) {
  const started = Date.now();
  while (Date.now() - started < maxWaitMs) {
    const s = await graphGet(containerId, { fields: "status_code,status", access_token: token }, "Instagram");
    const code = String(s.status_code ?? "");
    if (code === "FINISHED") return;
    if (code === "ERROR" || code === "EXPIRED") {
      throw new PlatformError("permanent", `Instagram couldn't process the media: ${String(s.status ?? code)}. Check the file meets Instagram's requirements.`);
    }
    await sleep(5000);
  }
  throw new PlatformError("temporary", "Instagram is still processing the media. We'll check again automatically.", state ?? { igContainer: containerId });
}
