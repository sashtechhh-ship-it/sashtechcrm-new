import * as React from "react";

/**
 * Remembers a function's result for the length of ONE page request, so the
 * layout and the page share database lookups instead of repeating them.
 * Next.js provides React's `cache`; outside Next.js (e.g. in tests) this
 * simply calls the function every time.
 */
type AnyFn = (...args: never[]) => unknown;
const reactCache = (React as unknown as { cache?: <T extends AnyFn>(fn: T) => T }).cache;
export const requestCache: <T extends AnyFn>(fn: T) => T = reactCache ?? ((fn) => fn);
