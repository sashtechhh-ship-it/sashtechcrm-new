import { fetchBytes } from "../storage";
import { env } from "../env";
import { PlatformError, friendly, kindFromStatus } from "./errors";
import { form, http } from "./http";
import { validateFor } from "./rules";
import type { AccountCredentials, ConnectCandidate, PlatformAdapter, PublishMedia } from "./types";
import { sleep } from "../utils";

// LinkedIn adapter: personal profiles (self-serve "Share on LinkedIn") and,
// once LinkedIn approves the Community Management API, company pages.
const L = "LinkedIn";
const API = "https://api.linkedin.com/rest";
const PROFILE_SCOPES = ["openid", "profile", "email", "w_member_social"];
const ORG_SCOPES = ["r_organization_social", "w_organization_social", "rw_organization_admin"];

function translate(status: number, body: unknown): PlatformError {
  const b = (body ?? {}) as { message?: string; serviceErrorCode?: number; error_description?: string };
  const raw = b.message || b.error_description || `HTTP ${status}`;
  if (status === 401) return new PlatformError("auth", friendly.auth(L));
  if (status === 403) {
    return new PlatformError(
      "permanent",
      `LinkedIn refused permission: ${raw}. For company pages, your LinkedIn app needs the Community Management API and you must be a Page admin.`,
    );
  }
  if (status === 429) return new PlatformError("temporary", friendly.rateLimited(L));
  if (status >= 500) return new PlatformError("temporary", friendly.unavailable(L));
  if (/duplicate/i.test(raw)) return new PlatformError("permanent", "LinkedIn rejected this as a duplicate of a recent post.");
  return new PlatformError(kindFromStatus(status), `LinkedIn rejected the post: ${raw}`);
}

function headers(token: string, extra: Record<string, string> = {}) {
  return {
    Authorization: `Bearer ${token}`,
    "LinkedIn-Version": env.linkedinApiVersion,
    "X-Restli-Protocol-Version": "2.0.0",
    ...extra,
  };
}

const creds = (mode?: string | null) =>
  mode === "organization"
    ? { id: env.linkedinOrgClientId, secret: env.linkedinOrgClientSecret }
    : { id: env.linkedinClientId, secret: env.linkedinClientSecret };

/**
 * LinkedIn's post text uses "little text format", where characters like
 * ( ) [ ] { } < > @ # * _ ~ | \ have special meaning. Unescaped, they can make
 * LinkedIn silently cut the post off, so we escape them. Hashtags are turned
 * into real LinkedIn hashtags.
 */
export function toLinkedInText(text: string): string {
  const escaped = text.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`);
  return escaped.replace(/\\#([\p{L}\p{N}_]+)/gu, (_m, tag) => `{hashtag|\\#|${tag}}`);
}

export const linkedinAdapter: PlatformAdapter = {
  platform: "LINKEDIN",
  isConfigured: () => Boolean(env.linkedinClientId && env.linkedinClientSecret),
  validate: (input) => validateFor("LINKEDIN", input),

  connect: {
    authUrl(ctx) {
      const c = creds(ctx.mode);
      const p = new URLSearchParams({
        response_type: "code",
        client_id: c.id,
        redirect_uri: ctx.redirectUri,
        state: ctx.state,
        scope: (ctx.mode === "organization" ? ORG_SCOPES : PROFILE_SCOPES).join(" "),
      });
      return `https://www.linkedin.com/oauth/v2/authorization?${p}`;
    },

    async handleCallback({ code, redirectUri, mode }) {
      const c = creds(mode);
      const tok = (
        await http(
          "https://www.linkedin.com/oauth/v2/accessToken",
          {
            method: "POST",
            body: form({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: c.id, client_secret: c.secret }),
          },
          translate,
        )
      ).body as { access_token: string; expires_in: number; refresh_token?: string };
      const expires = new Date(Date.now() + tok.expires_in * 1000).toISOString();
      const appMode = mode === "organization" ? "organization" : "profile";

      if (appMode === "profile") {
        const me = (
          await http("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${tok.access_token}` } }, translate)
        ).body as { sub: string; name?: string; picture?: string };
        return {
          candidates: [
            {
              platform: "LINKEDIN",
              accountType: "PROFILE",
              externalId: me.sub,
              name: me.name ?? "LinkedIn profile",
              avatarUrl: me.picture ?? null,
              accessToken: tok.access_token,
              refreshToken: tok.refresh_token ?? null,
              tokenExpiresAt: expires,
              meta: { author: `urn:li:person:${me.sub}`, app: appMode },
            },
          ],
        };
      }

      // Company pages the user administers.
      const acls = (
        await http(
          `${API}/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED`,
          { headers: headers(tok.access_token) },
          translate,
        )
      ).body as { elements?: { organization: string }[] };
      const candidates: ConnectCandidate[] = [];
      for (const el of acls.elements ?? []) {
        const orgId = el.organization.split(":").pop()!;
        let name = `Company ${orgId}`;
        try {
          const org = (await http(`${API}/organizations/${orgId}`, { headers: headers(tok.access_token) }, translate)).body as {
            localizedName?: string;
          };
          if (org.localizedName) name = org.localizedName;
        } catch {
          /* name is cosmetic */
        }
        candidates.push({
          platform: "LINKEDIN",
          accountType: "ORGANIZATION",
          externalId: orgId,
          name,
          avatarUrl: null,
          accessToken: tok.access_token,
          refreshToken: tok.refresh_token ?? null,
          tokenExpiresAt: expires,
          meta: { author: `urn:li:organization:${orgId}`, app: appMode },
        });
      }
      return {
        candidates,
        notice: candidates.length ? undefined : "No LinkedIn company pages found where you are an admin.",
      };
    },
  },

  async refreshToken(account) {
    // Only apps approved for programmatic refresh get a refresh token. Without
    // one, LinkedIn requires the user to reconnect roughly every 60 days.
    if (!account.refreshToken) {
      if (account.tokenExpiresAt && account.tokenExpiresAt.getTime() > Date.now()) {
        return { accessToken: account.accessToken, tokenExpiresAt: account.tokenExpiresAt };
      }
      throw new PlatformError("auth", "LinkedIn logins expire after 60 days. Please reconnect this LinkedIn account.");
    }
    const c = creds(String(account.meta.app ?? "profile"));
    const tok = (
      await http(
        "https://www.linkedin.com/oauth/v2/accessToken",
        {
          method: "POST",
          body: form({ grant_type: "refresh_token", refresh_token: account.refreshToken, client_id: c.id, client_secret: c.secret }),
        },
        (s, b) => (s === 400 || s === 401 ? new PlatformError("auth", friendly.auth(L)) : translate(s, b)),
      )
    ).body as { access_token: string; expires_in: number; refresh_token?: string };
    return {
      accessToken: tok.access_token,
      refreshToken: tok.refresh_token ?? account.refreshToken,
      tokenExpiresAt: new Date(Date.now() + tok.expires_in * 1000),
    };
  },

  async publish(account, input) {
    const author = String(account.meta.author ?? `urn:li:person:${account.externalId}`);
    const token = account.accessToken;
    const body: Record<string, unknown> = {
      author,
      commentary: toLinkedInText(input.text),
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };
    const images = input.media.filter((m) => m.kind === "IMAGE");
    const video = input.media.find((m) => m.kind === "VIDEO");
    if (video) {
      body.content = { media: { id: await uploadVideo(account, author, video) } };
    } else if (images.length === 1) {
      body.content = { media: { id: await uploadImage(token, author, images[0]) } };
    } else if (images.length > 1) {
      const ids: string[] = [];
      for (const img of images) ids.push(await uploadImage(token, author, img));
      body.content = { multiImage: { images: ids.map((id) => ({ id })) } };
    }

    const res = await http(
      `${API}/posts`,
      { method: "POST", headers: headers(token, { "Content-Type": "application/json" }), body: JSON.stringify(body) },
      translate,
    );
    const urn = res.headers.get("x-restli-id") ?? res.headers.get("x-linkedin-id") ?? "";
    if (!urn) throw new PlatformError("permanent", "LinkedIn accepted the post but didn't return its id.");

    let firstCommentError: string | null = null;
    if (input.firstComment?.trim()) {
      try {
        await http(
          `${API}/socialActions/${encodeURIComponent(urn)}/comments`,
          {
            method: "POST",
            headers: headers(token, { "Content-Type": "application/json" }),
            body: JSON.stringify({ actor: author, object: urn, message: { text: input.firstComment } }),
          },
          translate,
        );
      } catch (e) {
        firstCommentError = e instanceof Error ? e.message : "Couldn't post the first comment.";
      }
    }
    return { platformPostId: urn, permalink: `https://www.linkedin.com/feed/update/${urn}/`, firstCommentError };
  },
};

async function uploadImage(token: string, owner: string, img: PublishMedia): Promise<string> {
  const init = (
    await http(
      `${API}/images?action=initializeUpload`,
      {
        method: "POST",
        headers: headers(token, { "Content-Type": "application/json" }),
        body: JSON.stringify({ initializeUploadRequest: { owner } }),
      },
      translate,
    )
  ).body as { value: { uploadUrl: string; image: string } };
  const data = await fetchBytes(img.publicUrl);
  await http(
    init.value.uploadUrl,
    { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": img.mimeType }, body: data },
    translate,
  );
  return init.value.image;
}

async function uploadVideo(account: AccountCredentials, owner: string, v: PublishMedia): Promise<string> {
  const token = account.accessToken;
  const init = (
    await http(
      `${API}/videos?action=initializeUpload`,
      {
        method: "POST",
        headers: headers(token, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          initializeUploadRequest: { owner, fileSizeBytes: v.sizeBytes, uploadCaptions: false, uploadThumbnail: false },
        }),
      },
      translate,
    )
  ).body as { value: { video: string; uploadToken?: string; uploadInstructions: { uploadUrl: string; firstByte: number; lastByte: number }[] } };

  // LinkedIn tells us how to split the file; upload each part and keep its ETag.
  const file = await fetchBytes(v.publicUrl);
  const etags: string[] = [];
  {
    for (const part of init.value.uploadInstructions) {
      const buf = file.subarray(part.firstByte, part.lastByte + 1);
      const r = await http(
        part.uploadUrl,
        { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: buf, timeoutMs: 300_000 },
        translate,
      );
      etags.push(r.headers.get("etag") ?? "");
    }
  }
  await http(
    `${API}/videos?action=finalizeUpload`,
    {
      method: "POST",
      headers: headers(token, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        finalizeUploadRequest: { video: init.value.video, uploadToken: init.value.uploadToken ?? "", uploadedPartIds: etags },
      }),
    },
    translate,
  );
  // Wait briefly for LinkedIn to process the video. If it's still processing,
  // the post is created anyway and LinkedIn shows it once the video is ready.
  for (let i = 0; i < 6; i++) {
    const s = (await http(`${API}/videos/${encodeURIComponent(init.value.video)}`, { headers: headers(token) }, translate)).body as {
      status?: string;
    };
    if (s.status === "AVAILABLE") break;
    if (s.status === "PROCESSING_FAILED") throw new PlatformError("permanent", "LinkedIn couldn't process the video. Export it as MP4 (H.264/AAC).");
    await sleep(5000);
  }
  return init.value.video;
}
