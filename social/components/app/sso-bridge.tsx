"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Alert } from "@/social/components/ui/card";
import { Button } from "@/social/components/ui/button";

// Signs the current CRM user into Social Posting automatically, using the
// CRM login they already have. Nothing to type.
export function SsoBridge() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setError("");
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return setError("Please sign in to the CRM first.");
      try {
        const res = await fetch("/api/social/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken: token }),
        });
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok) router.refresh();
        else setError(body.error || "Couldn't open Social Posting. Please try again.");
      } catch {
        if (!cancelled) setError("Couldn't reach the server. Check your connection and try again.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt, router]);

  return (
    <div className="mx-auto max-w-lg px-6 py-16 text-center">
      <h2 className="text-lg font-semibold">Social Posting</h2>
      {error ? (
        <div className="mt-4 space-y-3 text-left">
          <Alert tone="warning">{error}</Alert>
          <Button variant="outline" onClick={() => setAttempt((a) => a + 1)}>Try again</Button>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground" role="status">Opening with your CRM login…</p>
      )}
    </div>
  );
}
