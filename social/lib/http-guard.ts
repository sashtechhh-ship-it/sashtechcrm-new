import type { NextRequest } from "next/server";

/**
 * CSRF protection for our own POST endpoints: the request must come from a
 * page on this same site. Browsers always send the Origin header on POST.
 */
export function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
