"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/social/components/ui/button";
import { AccountAvatar } from "@/social/components/ui/platform-icon";
import { confirmConnection } from "@/social/actions/accounts";
import { useAction } from "@/social/components/app/use-action";

export function ConnectPicker({ pendingId, candidates }: { pendingId: string; candidates: { externalId: string; name: string; avatarUrl: string | null; platform: string; accountType: string }[] }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [sel, setSel] = useState<string[]>(candidates.map((c) => c.externalId)); // all ticked by default
  return (
    <div className="max-w-xl space-y-4">
      <ul className="divide-y rounded-lg border bg-card">
        {candidates.map((c) => (
          <li key={c.externalId}>
            <label className="flex cursor-pointer items-center gap-3 p-3 hover:bg-accent/50">
              <input type="checkbox" className="h-4 w-4" checked={sel.includes(c.externalId)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, c.externalId] : s.filter((x) => x !== c.externalId)))} />
              <AccountAvatar name={c.name} avatarUrl={c.avatarUrl} platform={c.platform} size={36} />
              <span className="text-sm font-medium">{c.name}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button disabled={sel.length === 0} loading={pending} onClick={() => run(() => confirmConnection({ pendingId, externalIds: sel }), { success: (d) => `Connected ${d.count} account(s).`, onSuccess: () => router.push("/dashboard/social/accounts") })}>
          Connect {sel.length || ""} selected
        </Button>
        <Button variant="ghost" onClick={() => router.push("/dashboard/social/accounts")}>Cancel</Button>
      </div>
    </div>
  );
}
