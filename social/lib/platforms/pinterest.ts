import { env } from "../env";
import { PlatformError, friendly, kindFromStatus } from "./errors";
import { form, http } from "./http";
import { validateFor } from "./rules";
import type { ConnectCandidate, PlatformAdapter, PublishInput } from "./types";
import { fetchBytes } from "../storage";
import { sleep } from "../utils";

// Pinterest adapter (API v5). Each connected "account" is one BOARD, because
// every Pin must go to a board; when connecting you tick the boards you want.
// Access tokens last 30 days and are refreshed automatically (refresh token).
const L = "Pinterest";
const SCOPES = ["user_accounts:read", "boards:read", "pins:read", "pins:write"];
// New Pinterest apps start with "Trial access", where Pinterest asks you to
// use its sandbox address. Set PINTEREST_API_BASE accordingly (see the guide).
const api = () => (process.env.PINTEREST_API_BASE || "https://api.pinterest.com").replace(/\/+$/, "") + "/v5";

function translate(status: number, body: unknown): PlatformError {
  const b = (body ?? {}) as { message?: string; code?: number };
  const raw = b.message || `HTTP ${status}`;
  if (status === 401) return new PlatformError("auth", friendly.auth(L));
  if (status === 403) return new PlatformError("permanent", `Pinterest refused permission: ${raw}. Your Pinterest app may still be in Trial access (see SETUP-PLATFORMS.md).`);
  if (status === 429) return new PlatformError("temporary", friendly.rateLimited(L));
  if (status >= 500) return new PlatformError("temporary", friendly.unavailable(L));
  return new PlatformError(kindFromStatus(status), `Pinterest rejected the Pin: ${raw}`);
}

const basic = () => "Basic " + Buffer.from(`${env.pinterestClientId}:${env.pinterestClientSecret}`).toString("base64");
type TokenRes = { access_token: string; refresh_token?: string; expires_in: number };
const authHeaders = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

/** Pinterest shows a title above the description; we use the first line of the text. */
export function pinTitle(text: string) {
  return (text.split("\n").find((l) => l.trim()) ?? "").trim().slice(0, 100);
}
/** The first link in the text becomes the Pin's destination link. */
export function pinLink(text: string) {
  return text.match(/https?:\/\/[^\s]+/)?.[0] ?? undefined;
}

export const pinterestAdapter: PlatformAdapter = {
  platform: "PINTEREST",
  isConfigured: () => Boolean(env.pinterestClientId && env.pinterestClientSecret),
  validate: (input) => validateFor("PINTEREST", input),

  connect: {
    authUrl(ctx) {
      const p = new URLSearchParams({
        client_id: env.pinterestClientId,
        redirect_uri: ctx.redirectUri,
        response_type: "code",
        scope: SCOPES.join(","),
        state: ctx.state,
      });
      return `https://www.pinterest.com/oauth/?${p}`;
    },
    async handleCallback({ code, redirectUri }) {
      const tok = (
        await http(
          `${api()}/oauth/token`,
          { method: "POST", headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" }, body: form({ grant_type: "authorization_code", code, redirect_uri: redirectUri }) },
          translate,
        )
      ).body as TokenRes;
      const me = (await http(`${api()}/user_account`, { headers: authHeaders(tok.access_token) }, translate)).body as { username?: string; profile_image?: string };
      const boards: { id: string; name: string }[] = [];
      let bookmark: string | undefined;
      do {
        const page = (
          await http(`${api()}/boards?page_size=100${bookmark ? `&bookmark=${encodeURIComponent(bookmark)}` : ""}`, { headers: authHeaders(tok.access_token) }, translate)
        ).body as { items?: { id: string; name: string }[]; bookmark?: string | null };
        boards.push(...(page.items ?? []));
        bookmark = page.bookmark ?? undefined;
      } while (bookmark && boards.length < 500);
      if (boards.length === 0) {
        return { candidates: [], notice: "This Pinterest account has no boards yet. Create a board on Pinterest, then connect again." };
      }
      const expires = new Date(Date.now() + tok.expires_in * 1000).toISOString();
      return {
        candidates: boards.map<ConnectCandidate>((b) => ({
          platform: "PINTEREST",
          accountType: "BOARD",
          externalId: b.id,
          name: `${b.name}${me.username ? ` (@${me.username})` : ""}`,
          avatarUrl: me.profile_image ?? null,
          accessToken: tok.access_token,
          refreshToken: tok.refresh_token ?? null,
          tokenExpiresAt: expires,
          meta: { username: me.username ?? null, boardName: b.name },
        })),
      };
    },
  },

  async refreshToken(account) {
    if (!account.refreshToken) throw new PlatformError("auth", friendly.auth(L));
    const tok = (
      await http(
        `${api()}/oauth/token`,
        { method: "POST", headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" }, body: form({ grant_type: "refresh_token", refresh_token: account.refreshToken }) },
        (s, b) => (s === 400 || s === 401 ? new PlatformError("auth", friendly.auth(L)) : translate(s, b)),
      )
    ).body as TokenRes;
    return { accessToken: tok.access_token, refreshToken: tok.refresh_token ?? account.refreshToken, tokenExpiresAt: new Date(Date.now() + tok.expires_in * 1000) };
  },

  async publish(account, input) {
    const token = account.accessToken;
    const body: Record<string, unknown> = {
      board_id: account.externalId,
      title: pinTitle(input.text) || undefined,
      description: input.text.slice(0, 500),
      link: pinLink(input.text),
      media_source: await mediaSource(token, input),
    };
    const res = (await http(`${api()}/pins`, { method: "POST", headers: authHeaders(token), body: JSON.stringify(body) }, translate)).body as { id: string };
    return { platformPostId: res.id, permalink: `https://www.pinterest.com/pin/${res.id}/` };
  },
};

async function mediaSource(token: string, input: PublishInput) {
  const images = input.media.filter((m) => m.kind === "IMAGE");
  const video = input.media.find((m) => m.kind === "VIDEO");
  if (video) {
    // Videos are uploaded to Pinterest first, then processed; a slow video is
    // picked up again on the next retry instead of being uploaded twice.
    let mediaId = typeof input.state?.pinterestMediaId === "string" ? (input.state.pinterestMediaId as string) : null;
    if (!mediaId) {
      const reg = (await http(`${api()}/media`, { method: "POST", headers: authHeaders(token), body: JSON.stringify({ media_type: "video" }) }, translate)).body as {
        media_id: string;
        upload_url: string;
        upload_parameters: Record<string, string>;
      };
      const fd = new FormData();
      for (const [k, v] of Object.entries(reg.upload_parameters)) fd.set(k, v);
      fd.set("file", new Blob([new Uint8Array(await fetchBytes(video.publicUrl))], { type: "video/mp4" }), video.name);
      await http(reg.upload_url, { method: "POST", body: fd, timeoutMs: 120_000 }, translate);
      mediaId = reg.media_id;
    }
    for (let i = 0; ; i++) {
      const s = (await http(`${api()}/media/${mediaId}`, { headers: authHeaders(token) }, translate)).body as { status?: string };
      if (s.status === "succeeded") break;
      if (s.status === "failed") throw new PlatformError("permanent", "Pinterest couldn't process the video. Export it as MP4 (H.264/AAC), at least 4 seconds long.");
      if (i >= 5) throw new PlatformError("temporary", "Pinterest is still processing the video. We'll publish it automatically when it's ready.", { pinterestMediaId: mediaId });
      await sleep(4000);
    }
    return { source_type: "video_id", media_id: mediaId, cover_image_key_frame_time: 1 };
  }
  if (images.length > 1) return { source_type: "multiple_image_urls", items: images.map((m) => ({ url: m.publicUrl })) };
  return { source_type: "image_url", url: images[0].publicUrl };
}
