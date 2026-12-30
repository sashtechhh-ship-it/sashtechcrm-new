import { getActiveBrandId, getVisibleBrands, requirePageUser } from "./session";

/** Common data most pages need: the user, visible brands and the selected brand. */
export async function pageContext() {
  const user = await requirePageUser();
  // Both lookups are cached per request, so this costs no extra database trips
  // after the layout has done them.
  const [active, brands] = await Promise.all([getActiveBrandId(user), getVisibleBrands(user.id, user.role, user.brandIds)]);
  const brand = active && active !== "all" ? brands.find((b) => b.id === active) ?? null : null;
  /** Brand ids the current view covers ("All brands" = every visible brand). */
  const scopeIds = active === "all" ? brands.map((b) => b.id) : brand ? [brand.id] : [];
  return { user, active, brands, brand, scopeIds };
}
