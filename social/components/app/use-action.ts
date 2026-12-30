"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/social/lib/action";

/**
 * Runs a server action, shows a toast on error (and optionally on success),
 * and exposes a "pending" flag for loading spinners.
 */
export function useAction() {
  const [pending, setPending] = useState(false);
  async function run<T>(
    fn: () => Promise<ActionResult<T>>,
    opts: { success?: string | ((d: T) => string); onSuccess?: (d: T) => void; onError?: (e: string) => void } = {},
  ) {
    setPending(true);
    try {
      const r = await fn();
      if (r.ok) {
        const msg = typeof opts.success === "function" ? opts.success(r.data) : opts.success;
        if (msg) toast.success(msg);
        opts.onSuccess?.(r.data);
      } else if (opts.onError) opts.onError(r.error);
      else toast.error(r.error);
    } catch {
      toast.error("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }
  return { pending, run };
}
