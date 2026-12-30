import crypto from "node:crypto";
import { requestCache as cache } from "./request-cache";
import { cookies } from "next/headers";
import { prisma } from "./db";
import { env } from "./env";
import type { Actor } from "./permissions";
import { UserError } from "./action";

// Social Posting uses the CRM's login. When a signed-in CRM user opens the
// Social tab, the browser sends its CRM (Supabase) token once to
// /api/social/session; we verify it and set this module's own small signed
// cookie. That cookie only says "Social user X, linked to CRM user Y, until Z".
// Role, brands and the "active" flag are re-read from the database on every
// request, so changes take effect immediately.

export const SESSION_COOKIE = "sp_session";
const MAX_AGE_SEC = 8 * 60 * 60;

export type CurrentUser = Actor & { name: string; email: string; crmUserId: string | null };

export class PermissionError extends UserError {
  constructor(message = "You don't have permission to do that.") {
    super(message);
  }
}

type Payload = { uid: string; crm: string; exp: number };

function sign(data: string) {
  if (!env.sessionSecret) throw new Error("No session secret: set SUPABASE_SERVICE_ROLE_KEY or SOCIAL_SESSION_SECRET.");
  return crypto.createHmac("sha256", env.sessionSecret).update(data).digest("base64url");
}

export function encodeSession(p: Payload): string {
  const data = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function decodeSession(value: string | undefined, now = Date.now()): Payload | null {
  if (!value) return null;
  const [data, sig] = value.split(".");
  if (!data || !sig) return null;
  const expected = Buffer.from(sign(data));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as Payload;
    return p.exp * 1000 > now ? p : null;
  } catch {
    return null;
  }
}

export async function setSessionCookie(uid: string, crm: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, encodeSession({ uid, crm, exp: Math.floor(Date.now() / 1000) + MAX_AGE_SEC }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SEC,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

/**
 * The signed-in Social user (fresh from the database), or null.
 * Cached per request: the layout and the page share one lookup.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  if (!env.databaseConfigured) return null;
  const p = decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!p) return null;
  const user = await prisma.user.findUnique({ where: { id: p.uid }, include: { brands: { select: { brandId: true } } } });
  if (!user || !user.active || (user.crmUserId && user.crmUserId !== p.crm)) return null;
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    crmUserId: user.crmUserId,
    brandIds: user.brands.map((b) => b.brandId),
  };
});

/** For pages: the layout already guarantees a user, so this only guards direct use. */
export async function requirePageUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new PermissionError("Please open Social Posting from the CRM menu to sign in.");
  return user;
}

/** For server actions / API routes. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new PermissionError("Your session has expired. Reload the page to sign in again.");
  return user;
}

export function assert(condition: boolean, message?: string): asserts condition {
  if (!condition) throw new PermissionError(message);
}

export const BRAND_COOKIE = "sp_brand";

/** Brands this user can see (not archived). One query per request. */
export const getVisibleBrands = cache(async (userId: string, role: string, brandIds: string[]) =>
  prisma.brand.findMany({
    where: { archived: false, ...(role === "ADMIN" ? {} : { id: { in: brandIds } }) },
    orderBy: { name: "asc" },
  }),
);

/**
 * The brand picked in the brand switcher. Falls back to the first brand the
 * user can see. "all" is only allowed for Admins (All brands view).
 */
export async function getActiveBrandId(user: CurrentUser): Promise<string | "all" | null> {
  const wanted = (await cookies()).get(BRAND_COOKIE)?.value;
  const brands = await getVisibleBrands(user.id, user.role, user.brandIds);
  if (wanted === "all" && user.role === "ADMIN") return "all";
  if (wanted && brands.some((b) => b.id === wanted)) return wanted;
  return brands[0]?.id ?? null;
}
