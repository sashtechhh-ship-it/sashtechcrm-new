import { ZodError } from "zod";
import { PlatformError } from "./platforms/errors";

// Every server action returns { ok, data } or { ok: false, error } instead of
// throwing, so the UI can show a friendly message. Only messages we wrote
// ourselves are shown; unexpected internal errors become a generic message
// (so database details never leak to the browser).

export class UserError extends Error {}

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

export async function action<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof ZodError) {
      const first = e.issues[0];
      return { ok: false, error: first ? `${first.path.join(".") || "Input"}: ${first.message}` : "Invalid input." };
    }
    if (e instanceof UserError || e instanceof PlatformError) return { ok: false, error: e.message };
    console.error("[action] unexpected error:", e);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}
