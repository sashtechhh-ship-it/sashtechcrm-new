// All permission rules live here as small pure functions.
// WHY: the UI hides buttons for convenience, but the real protection is that
// every server action calls one of these before touching the database.
// Keeping them pure (no database calls) makes them easy to test.

export type Role = "ADMIN" | "MANAGER" | "EDITOR" | "VIEWER";

export type Actor = {
  id: string;
  role: Role;
  brandIds: string[]; // brands the user is assigned to (ignored for Admins)
};

export type PostLike = {
  brandId: string;
  authorId: string | null;
  status: string;
};

export type BrandLike = { id: string; editorsCanPublish: boolean };

export type UserLike = { id: string; role: Role; brandIds: string[] };

const isAdmin = (a: Actor) => a.role === "ADMIN";
const assigned = (a: Actor, brandId: string) => a.brandIds.includes(brandId);

// ---- Brands -------------------------------------------------------------

export function canViewBrand(a: Actor, brandId: string): boolean {
  return isAdmin(a) || assigned(a, brandId);
}

/** Manage = connect accounts, approve posts, edit brand settings, manage slots. */
export function canManageBrand(a: Actor, brandId: string): boolean {
  return isAdmin(a) || (a.role === "MANAGER" && assigned(a, brandId));
}

export function canCreateBrand(a: Actor, managersCanCreateBrands: boolean): boolean {
  return isAdmin(a) || (a.role === "MANAGER" && managersCanCreateBrands);
}

export function canArchiveBrand(a: Actor, brandId: string): boolean {
  return canManageBrand(a, brandId);
}

// ---- Posts ----------------------------------------------------------------

const LOCKED_STATUSES = ["PUBLISHING", "PUBLISHED", "PARTIALLY_PUBLISHED"];
const EDITOR_EDITABLE = ["DRAFT", "PENDING_APPROVAL", "REJECTED", "FAILED"];

export function canCreatePost(a: Actor, brandId: string): boolean {
  if (a.role === "VIEWER") return false;
  return canViewBrand(a, brandId);
}

export function canEditPost(a: Actor, post: PostLike): boolean {
  if (LOCKED_STATUSES.includes(post.status)) return false;
  if (canManageBrand(a, post.brandId)) return true;
  if (a.role === "EDITOR" && assigned(a, post.brandId) && post.authorId === a.id) {
    return EDITOR_EDITABLE.includes(post.status);
  }
  return false;
}

/**
 * Editors may change an already-scheduled post only if the brand lets them
 * publish without approval (otherwise they could change approved content).
 */
export function canEditPostWithBrand(a: Actor, post: PostLike, brand: BrandLike): boolean {
  if (canEditPost(a, post)) return true;
  return (
    a.role === "EDITOR" &&
    post.status === "SCHEDULED" &&
    post.authorId === a.id &&
    assigned(a, post.brandId) &&
    brand.editorsCanPublish
  );
}

export function canDeletePost(a: Actor, post: PostLike): boolean {
  if (post.status === "PUBLISHING") return false; // never delete mid-publish
  if (canManageBrand(a, post.brandId)) return true;
  return (
    a.role === "EDITOR" &&
    assigned(a, post.brandId) &&
    post.authorId === a.id &&
    ["DRAFT", "PENDING_APPROVAL", "REJECTED"].includes(post.status)
  );
}

/** Schedule / publish now / add to queue without going through approval. */
export function canPublishDirectly(a: Actor, brand: BrandLike): boolean {
  if (canManageBrand(a, brand.id)) return true;
  return a.role === "EDITOR" && assigned(a, brand.id) && brand.editorsCanPublish;
}

export function canApprove(a: Actor, brandId: string): boolean {
  return canManageBrand(a, brandId);
}

export function canRetryPost(a: Actor, post: PostLike, brand: BrandLike): boolean {
  if (canManageBrand(a, post.brandId)) return true;
  return a.role === "EDITOR" && post.authorId === a.id && canPublishDirectly(a, brand);
}

// ---- Accounts & media -------------------------------------------------------

export function canManageAccounts(a: Actor, brandId: string): boolean {
  return canManageBrand(a, brandId);
}

export function canUploadMedia(a: Actor, brandId: string): boolean {
  return canCreatePost(a, brandId);
}

export function canDeleteMedia(a: Actor, brandId: string, uploadedById: string | null): boolean {
  if (canManageBrand(a, brandId)) return true;
  return a.role === "EDITOR" && assigned(a, brandId) && uploadedById === a.id;
}

// ---- Users ------------------------------------------------------------------

/** Can open the Team screen at all. */
export function canViewTeam(a: Actor): boolean {
  return a.role === "ADMIN" || a.role === "MANAGER";
}

/** Which roles this actor may give to someone. */
export function assignableRoles(a: Actor): Role[] {
  if (isAdmin(a)) return ["ADMIN", "MANAGER", "EDITOR", "VIEWER"];
  if (a.role === "MANAGER") return ["EDITOR", "VIEWER"];
  return [];
}

/** Which brands this actor may add or remove people to/from. */
export function canAssignBrand(a: Actor, brandId: string): boolean {
  return canManageBrand(a, brandId);
}

export function canCreateUser(a: Actor, role: Role, brandIds: string[]): boolean {
  if (!assignableRoles(a).includes(role)) return false;
  if (isAdmin(a)) return true;
  // Managers must put the new person in at least one of their own brands,
  // and only in brands they manage.
  return brandIds.length > 0 && brandIds.every((b) => canAssignBrand(a, b));
}

/**
 * Can change role / deactivate / reset password of `target`.
 * Managers may only manage Editors and Viewers whose brands are ALL inside the
 * manager's own brands, so they can never lock someone out of another team.
 */
export function canManageUser(a: Actor, target: UserLike): boolean {
  if (a.id === target.id) return false; // use the profile page for yourself
  if (isAdmin(a)) return true;
  if (a.role !== "MANAGER") return false;
  if (target.role !== "EDITOR" && target.role !== "VIEWER") return false;
  return target.brandIds.length > 0 && target.brandIds.every((b) => assigned(a, b));
}

/** Can the actor see this user in the team list? */
export function canSeeUser(a: Actor, target: UserLike): boolean {
  if (isAdmin(a)) return true;
  if (a.role !== "MANAGER") return a.id === target.id;
  return a.id === target.id || target.brandIds.some((b) => assigned(a, b));
}

/** Add/remove a brand on someone (managers: only Editors/Viewers, only their brands). */
export function canChangeUserBrand(a: Actor, target: UserLike, brandId: string): boolean {
  if (isAdmin(a)) return true;
  if (a.role !== "MANAGER") return false;
  if (target.role !== "EDITOR" && target.role !== "VIEWER") return false;
  return canAssignBrand(a, brandId);
}

// ---- Activity & settings ------------------------------------------------------

export function canViewActivity(a: Actor, brandId: string | null): boolean {
  if (isAdmin(a)) return true;
  if (a.role !== "MANAGER") return false;
  return brandId !== null && assigned(a, brandId);
}

export function canEditAppSettings(a: Actor): boolean {
  return isAdmin(a);
}

/** Admins see every brand; everyone else only their assigned ones. */
export function visibleBrandFilter(a: Actor): { id?: { in: string[] } } {
  return isAdmin(a) ? {} : { id: { in: a.brandIds } };
}
