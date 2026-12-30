import { graphGet, graphPost, metaAuthUrl, metaCheckToken, metaConfigured, metaHandleCallback, waitForIgContainer } from "./meta";
import { validateFor } from "./rules";
import type { PlatformAdapter, PublishMedia } from "./types";

// Instagram adapter (Business/Creator accounts linked to a Facebook Page).
// Publishing is a 2-step process: create a "container" (Instagram downloads the
// media from our public URL), then publish that container.
const L = "Instagram";

export const instagramAdapter: PlatformAdapter = {
  platform: "INSTAGRAM",
  isConfigured: metaConfigured,
  connect: {
    authUrl: metaAuthUrl,
    handleCallback: ({ code, redirectUri }) => metaHandleCallback("INSTAGRAM", code, redirectUri),
  },
  refreshToken: (account) => metaCheckToken(account.accessToken, L),
  validate: (input) => validateFor("INSTAGRAM", input),

  async publish(account, input) {
    const igId = account.externalId;
    const token = account.accessToken;
    let creationId: string;
    const resumed = typeof input.state?.igContainer === "string" ? (input.state.igContainer as string) : null;

    if (resumed) {
      // A previous attempt already uploaded everything; just wait for Instagram.
      creationId = resumed;
      await waitForIgContainer(creationId, token);
    } else if (input.media.length === 1) {
      const m = input.media[0];
      const params =
        m.kind === "VIDEO"
          ? { media_type: "REELS", video_url: m.publicUrl, caption: input.text, share_to_feed: true, access_token: token }
          : { image_url: m.publicUrl, caption: input.text, access_token: token };
      const c = await graphPost(`${igId}/media`, params, L);
      creationId = String(c.id);
      await waitForIgContainer(creationId, token);
    } else {
      const children: string[] = [];
      for (const m of input.media) children.push(await createCarouselItem(igId, token, m));
      const c = await graphPost(
        `${igId}/media`,
        { media_type: "CAROUSEL", children: children.join(","), caption: input.text, access_token: token },
        L,
      );
      creationId = String(c.id);
      await waitForIgContainer(creationId, token);
    }

    const published = await graphPost(`${igId}/media_publish`, { creation_id: creationId, access_token: token }, L);
    const mediaId = String(published.id);
    let permalink: string | null = null;
    try {
      const info = await graphGet(mediaId, { fields: "permalink", access_token: token }, L);
      permalink = info.permalink ? String(info.permalink) : null;
    } catch {
      /* permalink is nice-to-have */
    }

    let firstCommentError: string | null = null;
    if (input.firstComment?.trim()) {
      try {
        await graphPost(`${mediaId}/comments`, { message: input.firstComment, access_token: token }, L);
      } catch (e) {
        firstCommentError = e instanceof Error ? e.message : "Couldn't post the first comment.";
      }
    }
    return { platformPostId: mediaId, permalink, firstCommentError };
  },
};

async function createCarouselItem(igId: string, token: string, m: PublishMedia) {
  const params =
    m.kind === "VIDEO"
      ? { media_type: "VIDEO", video_url: m.publicUrl, is_carousel_item: true, access_token: token }
      : { image_url: m.publicUrl, is_carousel_item: true, access_token: token };
  const c = await graphPost(`${igId}/media`, params, L);
  const id = String(c.id);
  // If a carousel item is slow, the retry starts the carousel again from scratch.
  await waitForIgContainer(id, token, 25_000, {});
  return id;
}
