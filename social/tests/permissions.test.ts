import { describe, expect, it } from "vitest";
import * as P from "@/social/lib/permissions";

const admin: P.Actor = { id: "a", role: "ADMIN", brandIds: [] };
const manager: P.Actor = { id: "m", role: "MANAGER", brandIds: ["b1"] };
const editor: P.Actor = { id: "e", role: "EDITOR", brandIds: ["b1"] };
const viewer: P.Actor = { id: "v", role: "VIEWER", brandIds: ["b1"] };
const brand = { id: "b1", editorsCanPublish: false };
const openBrand = { id: "b1", editorsCanPublish: true };
const post = (o: Partial<P.PostLike> = {}): P.PostLike => ({ brandId: "b1", authorId: "e", status: "DRAFT", ...o });

describe("brand access", () => {
  it("admins see every brand; others only assigned ones", () => {
    expect(P.canViewBrand(admin, "anything")).toBe(true);
    expect(P.canViewBrand(manager, "b1")).toBe(true);
    expect(P.canViewBrand(manager, "b2")).toBe(false);
    expect(P.canViewBrand(viewer, "b2")).toBe(false);
  });
  it("only admins and assigned managers manage a brand", () => {
    expect(P.canManageBrand(admin, "b2")).toBe(true);
    expect(P.canManageBrand(manager, "b1")).toBe(true);
    expect(P.canManageBrand(manager, "b2")).toBe(false);
    expect(P.canManageBrand(editor, "b1")).toBe(false);
    expect(P.canManageAccounts(viewer, "b1")).toBe(false);
  });
  it("brand creation follows the admin setting for managers", () => {
    expect(P.canCreateBrand(admin, false)).toBe(true);
    expect(P.canCreateBrand(manager, false)).toBe(false);
    expect(P.canCreateBrand(manager, true)).toBe(true);
    expect(P.canCreateBrand(editor, true)).toBe(false);
  });
});

describe("posts", () => {
  it("viewers can never create or edit posts", () => {
    expect(P.canCreatePost(viewer, "b1")).toBe(false);
    expect(P.canEditPost(viewer, post({ authorId: "v" }))).toBe(false);
    expect(P.canDeletePost(viewer, post({ authorId: "v" }))).toBe(false);
  });
  it("editors edit only their own unpublished posts in their brands", () => {
    expect(P.canEditPost(editor, post())).toBe(true);
    expect(P.canEditPost(editor, post({ authorId: "someone-else" }))).toBe(false);
    expect(P.canEditPost(editor, post({ brandId: "b2" }))).toBe(false);
    expect(P.canEditPost(editor, post({ status: "PENDING_APPROVAL" }))).toBe(true);
    expect(P.canEditPost(editor, post({ status: "REJECTED" }))).toBe(true);
    expect(P.canEditPost(editor, post({ status: "SCHEDULED" }))).toBe(false);
  });
  it("editors may change their scheduled posts only when the brand allows publishing without approval", () => {
    expect(P.canEditPostWithBrand(editor, post({ status: "SCHEDULED" }), brand)).toBe(false);
    expect(P.canEditPostWithBrand(editor, post({ status: "SCHEDULED" }), openBrand)).toBe(true);
  });
  it("nobody edits published or publishing posts", () => {
    for (const status of ["PUBLISHED", "PUBLISHING", "PARTIALLY_PUBLISHED"]) {
      expect(P.canEditPost(admin, post({ status }))).toBe(false);
      expect(P.canEditPost(manager, post({ status }))).toBe(false);
    }
  });
  it("managers edit and delete any post in their brands", () => {
    expect(P.canEditPost(manager, post({ authorId: "x", status: "SCHEDULED" }))).toBe(true);
    expect(P.canDeletePost(manager, post({ status: "PUBLISHED" }))).toBe(true);
    expect(P.canEditPost(manager, post({ brandId: "b2" }))).toBe(false);
  });
  it("posts being published can't be deleted by anyone", () => {
    expect(P.canDeletePost(admin, post({ status: "PUBLISHING" }))).toBe(false);
  });
  it("editors delete only their own unpublished posts", () => {
    expect(P.canDeletePost(editor, post())).toBe(true);
    expect(P.canDeletePost(editor, post({ status: "PUBLISHED" }))).toBe(false);
    expect(P.canDeletePost(editor, post({ authorId: "x" }))).toBe(false);
  });
  it("editors publish directly only when the brand setting is on (default off)", () => {
    expect(P.canPublishDirectly(editor, brand)).toBe(false);
    expect(P.canPublishDirectly(editor, openBrand)).toBe(true);
    expect(P.canPublishDirectly(manager, brand)).toBe(true);
    expect(P.canPublishDirectly(viewer, openBrand)).toBe(false);
    expect(P.canPublishDirectly(editor, { id: "b2", editorsCanPublish: true })).toBe(false);
  });
  it("only managers/admins approve", () => {
    expect(P.canApprove(manager, "b1")).toBe(true);
    expect(P.canApprove(manager, "b2")).toBe(false);
    expect(P.canApprove(editor, "b1")).toBe(false);
    expect(P.canApprove(admin, "b9")).toBe(true);
  });
});

describe("users", () => {
  it("managers can only give Editor and Viewer roles", () => {
    expect(P.assignableRoles(manager)).toEqual(["EDITOR", "VIEWER"]);
    expect(P.assignableRoles(editor)).toEqual([]);
    expect(P.canCreateUser(manager, "MANAGER", ["b1"])).toBe(false);
    expect(P.canCreateUser(manager, "ADMIN", ["b1"])).toBe(false);
    expect(P.canCreateUser(manager, "EDITOR", ["b1"])).toBe(true);
  });
  it("managers can't add people to brands they don't manage", () => {
    expect(P.canCreateUser(manager, "EDITOR", ["b2"])).toBe(false);
    expect(P.canCreateUser(manager, "EDITOR", [])).toBe(false);
    expect(P.canChangeUserBrand(manager, { id: "x", role: "EDITOR", brandIds: ["b1"] }, "b2")).toBe(false);
  });
  it("managers manage only editors/viewers fully inside their brands", () => {
    expect(P.canManageUser(manager, { id: "x", role: "EDITOR", brandIds: ["b1"] })).toBe(true);
    expect(P.canManageUser(manager, { id: "x", role: "EDITOR", brandIds: ["b1", "b2"] })).toBe(false);
    expect(P.canManageUser(manager, { id: "x", role: "MANAGER", brandIds: ["b1"] })).toBe(false);
    expect(P.canManageUser(manager, { id: "x", role: "ADMIN", brandIds: [] })).toBe(false);
    expect(P.canManageUser(editor, { id: "x", role: "VIEWER", brandIds: ["b1"] })).toBe(false);
  });
  it("admins manage everyone except themselves (use the profile page)", () => {
    expect(P.canManageUser(admin, { id: "m", role: "MANAGER", brandIds: [] })).toBe(true);
    expect(P.canManageUser(admin, { id: "a", role: "ADMIN", brandIds: [] })).toBe(false);
  });
  it("team screen and activity log are for admins and managers", () => {
    expect(P.canViewTeam(editor)).toBe(false);
    expect(P.canViewTeam(manager)).toBe(true);
    expect(P.canViewActivity(manager, "b1")).toBe(true);
    expect(P.canViewActivity(manager, "b2")).toBe(false);
    expect(P.canViewActivity(editor, "b1")).toBe(false);
    expect(P.canEditAppSettings(manager)).toBe(false);
    expect(P.canEditAppSettings(admin)).toBe(true);
  });
});

describe("media", () => {
  it("editors delete only their own uploads; managers any in their brand", () => {
    expect(P.canDeleteMedia(editor, "b1", "e")).toBe(true);
    expect(P.canDeleteMedia(editor, "b1", "other")).toBe(false);
    expect(P.canDeleteMedia(manager, "b1", "other")).toBe(true);
    expect(P.canUploadMedia(viewer, "b1")).toBe(false);
  });
});
