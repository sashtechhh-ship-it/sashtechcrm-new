import { afterEach, describe, expect, it, vi } from "vitest";
import { metaHandleCallback } from "@/social/lib/platforms/meta";

// One Meta login should offer the Facebook Pages AND their linked Instagram accounts.
function fakeGraph(pages: unknown[]) {
  vi.stubGlobal("fetch", async (url: string) => {
    const u = new URL(url);
    const body = u.pathname.endsWith("/oauth/access_token")
      ? { access_token: "tok" }
      : u.pathname.endsWith("/me")
        ? { id: "fbuser1", name: "Owner" }
        : { data: pages };
    return new Response(JSON.stringify(body), { status: 200 });
  });
}

describe("Facebook & Instagram connect", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns Pages and linked Instagram accounts together", async () => {
    fakeGraph([
      { id: "p1", name: "Acme Bakery", access_token: "pt1", instagram_business_account: { id: "ig1", username: "acmebakery" } },
      { id: "p2", name: "Acme Events", access_token: "pt2" },
    ]);
    const r = await metaHandleCallback("BOTH", "code", "https://x/cb");
    expect(r.candidates.map((c) => `${c.platform}:${c.name}`)).toEqual(["FACEBOOK:Acme Bakery", "FACEBOOK:Acme Events", "INSTAGRAM:@acmebakery"]);
    expect(r.candidates.find((c) => c.platform === "INSTAGRAM")?.meta).toMatchObject({ pageId: "p1", fbUserId: "fbuser1" });
    expect(r.notice).toBeUndefined();
  });

  it("explains when no Instagram professional account is linked", async () => {
    fakeGraph([{ id: "p1", name: "Acme Bakery", access_token: "pt1" }]);
    const r = await metaHandleCallback("BOTH", "code", "https://x/cb");
    expect(r.candidates).toHaveLength(1);
    expect(r.notice).toMatch(/Personal Instagram accounts can't publish/);
  });

  it("explains when no Pages were shared", async () => {
    fakeGraph([]);
    const r = await metaHandleCallback("BOTH", "code", "https://x/cb");
    expect(r.candidates).toHaveLength(0);
    expect(r.notice).toMatch(/No Facebook Pages/);
  });
});
