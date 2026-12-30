"use client";

import { useState } from "react";
import { AccountAvatar } from "@/social/components/ui/platform-icon";
import { Button } from "@/social/components/ui/button";

type C = { externalId: string; name: string; avatarUrl: string | null; platform: string };

/** Lets the client tick which Pages / Instagram accounts / boards to connect (all ticked by default). */
export function ClientPicker({ token, pendingId, candidates }: { token: string; pendingId: string; candidates: C[] }) {
  const [sel, setSel] = useState<string[]>(candidates.map((c) => c.externalId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function confirm() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/social/connect/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, pendingId, externalIds: sel }) });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(body.error || "Something went wrong. Please try again.");
    window.location.href = `/social-connect/${token}?done=${body.count}`;
  }
  return (
    <div className="space-y-4">
      <p className="text-sm font-medium">Which accounts should your agency post to?</p>
      <ul className="divide-y rounded-xl border">
        {candidates.map((c) => (
          <li key={c.externalId}>
            <label className="flex cursor-pointer items-center gap-3 p-3 hover:bg-accent/50">
              <input type="checkbox" className="h-4 w-4" checked={sel.includes(c.externalId)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, c.externalId] : s.filter((x) => x !== c.externalId)))} />
              <AccountAvatar name={c.name} avatarUrl={c.avatarUrl} platform={c.platform} size={32} />
              <span className="text-sm font-medium">{c.name}</span>
            </label>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Button className="w-full" disabled={sel.length === 0} loading={busy} onClick={confirm}>Connect {sel.length} account{sel.length === 1 ? "" : "s"}</Button>
    </div>
  );
}
