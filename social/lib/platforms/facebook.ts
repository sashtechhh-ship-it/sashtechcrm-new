import { graphGet, graphPost, metaAuthUrl, metaCheckToken, metaConfigured, metaHandleCallback } from "./meta";
import { validateFor } from "./rules";
import type { PlatformAdapter } from "./types";

// Facebook Pages adapter. Posts go to a Page (never a personal profile; Meta
// doesn't allow apps to post to personal profiles).
const L = "Facebook";

export const facebookAdapter: PlatformAdapter = {
  platform: "FACEBOOK",
  isConfigured: metaConfigured,
  connect: {
    authUrl: metaAuthUrl,
    // One Meta login connects the Facebook Pages AND their linked Instagram accounts.
    handleCallback: ({ code, redirectUri }) => metaHandleCallback("BOTH", code, redirectUri),
  },
  refreshToken: (account) => metaCheckToken(account.accessToken, L),
  validate: (input) => validateFor("FACEBOOK", input),

  async publish(account, input) {
    const pageId = account.externalId;
    const token = account.accessToken;
    const video = input.media.find((m) => m.kind === "VIDEO");
    let postId: string;
    let permalink: string | null = null;

    if (video) {
      // Facebook downloads the video from our public URL.
      const res = await graphPost(
        `${pageId}/videos`,
        { file_url: video.publicUrl, description: input.text, access_token: token },
        L,
        true,
      );
      postId = String(res.id);
      permalink = `https://www.facebook.com/${pageId}/videos/${postId}`;
    } else {
      // Images: upload each one unpublished, then attach them all to one feed
      // post. This one path handles both single photos and multi-photo posts.
      const attached: string[] = [];
      for (const img of input.media) {
        const up = await graphPost(`${pageId}/photos`, { url: img.publicUrl, published: false, access_token: token }, L);
        attached.push(String(up.id));
      }
      const params: Record<string, string> = { message: input.text, access_token: token };
      attached.forEach((id, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
      const res = await graphPost(`${pageId}/feed`, params, L);
      postId = String(res.id);
      try {
        const info = await graphGet(postId, { fields: "permalink_url", access_token: token }, L);
        permalink = info.permalink_url ? String(info.permalink_url) : null;
      } catch {
        permalink = `https://www.facebook.com/${postId}`;
      }
    }

    let firstCommentError: string | null = null;
    if (input.firstComment?.trim()) {
      try {
        await graphPost(`${postId}/comments`, { message: input.firstComment, access_token: token }, L);
      } catch (e) {
        firstCommentError = e instanceof Error ? e.message : "Couldn't post the first comment.";
      }
    }
    return { platformPostId: postId, permalink, firstCommentError };
  },
};
