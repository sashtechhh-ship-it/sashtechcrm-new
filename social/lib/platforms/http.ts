import { PlatformError, classifyUnknownError } from "./errors";

// Small fetch wrapper: timeout, JSON parsing, and turning failures into
// PlatformError via a platform-specific translator.

export type ErrorTranslator = (status: number, body: unknown) => PlatformError;

export async function http(
  url: string,
  init: RequestInit & { timeoutMs?: number },
  translate: ErrorTranslator,
): Promise<{ status: number; headers: Headers; body: unknown }> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 90_000) });
  } catch (e) {
    throw classifyUnknownError(e);
  }
  const textBody = await res.text();
  let body: unknown = textBody;
  try {
    body = textBody ? JSON.parse(textBody) : {};
  } catch {
    /* keep raw text */
  }
  if (!res.ok) throw translate(res.status, body);
  return { status: res.status, headers: res.headers, body };
}

export function form(params: Record<string, string | number | boolean | undefined | null>) {
  const f = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) f.set(k, String(v));
  return f;
}
