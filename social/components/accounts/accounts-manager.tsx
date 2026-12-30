"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, Copy, Link2, Plus, RefreshCw, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/social/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from "@/social/components/ui/card";
import { Dialog, DialogContent } from "@/social/components/ui/dialog";
import { Field, Input, Select } from "@/social/components/ui/input";
import { AccountAvatar, PlatformIcon, platformLabel } from "@/social/components/ui/platform-icon";
import { addSlot, connectSimulated, disconnectAccount, removeSlot } from "@/social/actions/accounts";
import { createConnectLink, revokeConnectLink } from "@/social/actions/invites";
import { useAction } from "@/social/components/app/use-action";

type Account = {
  id: string; platform: string; accountType: string; name: string; avatarUrl: string | null; status: string; simulated: boolean;
  lastError: string | null; tokenExpiresAt: string | null; mode: string | null; slots: { id: string; dayOfWeek: number; time: string }[];
};
type Invite = { id: string; note: string | null; expiresAt: string; useCount: number; lastUsedAt: string | null };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TYPE_LABEL: Record<string, string> = { PAGE: "Facebook Page", BUSINESS: "Instagram Business/Creator", PROFILE: "Personal profile", ORGANIZATION: "Company page", BOARD: "Pinterest board" };
const GROUPS = [
  { key: "FACEBOOK", label: "Facebook" },
  { key: "INSTAGRAM", label: "Instagram" },
  { key: "LINKEDIN", label: "LinkedIn" },
  { key: "PINTEREST", label: "Pinterest" },
];

export function AccountsManager(props: {
  brandId: string; brandName: string; canManage: boolean; dryRun: boolean; configured: Record<string, boolean>; linkedinOrg: boolean; accounts: Account[]; invites: Invite[];
}) {
  const { brandId, brandName, canManage, dryRun, configured, linkedinOrg, accounts, invites } = props;
  const router = useRouter();
  const { run, pending } = useAction();
  const [linkOpen, setLinkOpen] = useState(false);
  const refresh = () => router.refresh();
  // Instagram is reconnected through Facebook (one Meta login covers both).
  const oauth = (platform: string, mode?: string | null) =>
    `/api/social/oauth/${(platform === "INSTAGRAM" ? "FACEBOOK" : platform).toLowerCase()}/start?brandId=${encodeURIComponent(brandId)}${mode ? `&mode=${mode}` : ""}`;

  const options = [
    { platform: "FACEBOOK", label: "Facebook & Instagram", hint: "One login connects the Pages and their linked Instagram accounts", demo: ["FACEBOOK", "INSTAGRAM"] },
    { platform: "LINKEDIN", label: "LinkedIn profile", hint: "A person's LinkedIn profile", demo: ["LINKEDIN"] },
    ...(linkedinOrg ? [{ platform: "LINKEDIN", mode: "organization", label: "LinkedIn company page", hint: "Pages where you are an admin", demo: [] as string[] }] : []),
    { platform: "PINTEREST", label: "Pinterest", hint: "Pick the boards to post to", demo: ["PINTEREST"] },
  ];

  return (
    <div className="space-y-6">
      {canManage && (
        <Card>
          <CardHeader className="sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Connect accounts</CardTitle>
              <CardDescription>You&apos;ll log in on the platform&apos;s own page and choose what to connect. Logins are stored encrypted.</CardDescription>
            </div>
            <Button variant="outline" onClick={() => setLinkOpen(true)}><Send /> Send connect link to client</Button>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {options.map((o) => {
              const ready = configured[o.platform];
              return (
                <div key={o.label} className="flex flex-col gap-3 rounded-xl border p-4">
                  <div className="flex items-center gap-3">
                    {o.platform === "FACEBOOK" ? (
                      <span className="flex -space-x-1"><PlatformIcon platform="FACEBOOK" size={28} /><PlatformIcon platform="INSTAGRAM" size={28} /></span>
                    ) : (
                      <PlatformIcon platform={o.platform} size={28} />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{o.label}</p>
                      <p className="text-xs text-muted-foreground">{o.hint}</p>
                    </div>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-2">
                    {ready ? (
                      <Button asChild size="sm"><a href={oauth(o.platform, "mode" in o ? o.mode : null)}><Plus /> Connect</a></Button>
                    ) : (
                      <span className="text-xs text-amber-700">Needs one-time app setup (SETUP-PLATFORMS.md)</span>
                    )}
                    {dryRun && o.demo.length > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() => run(async () => {
                          for (const p of o.demo) {
                            const r = await connectSimulated({ brandId, platform: p });
                            if (!r.ok) return r;
                          }
                          return { ok: true as const, data: null };
                        }, { success: "Demo account added.", onSuccess: refresh })}
                      >
                        Add demo
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {canManage && invites.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Active client links</CardTitle><CardDescription>Anyone with one of these links can connect accounts to {brandName} until it expires.</CardDescription></CardHeader>
          <CardContent>
            <ul className="divide-y">
              {invites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <Link2 className="h-4 w-4 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{i.note || "Connect link"}</span>
                    <span className="block text-xs text-muted-foreground">
                      Expires {new Date(i.expiresAt).toLocaleDateString()} · {i.useCount ? `used ${i.useCount}×` : "not used yet"}
                    </span>
                  </span>
                  <Button size="sm" variant="ghost" className="text-red-700" disabled={pending} onClick={() => confirm("Cancel this link? It will stop working immediately.") && run(() => revokeConnectLink(i.id), { success: "Link cancelled.", onSuccess: refresh })}>
                    Cancel link
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {accounts.length === 0 ? (
        <EmptyState icon={<Link2 />} title={`No accounts connected for ${brandName} yet`}>
          {canManage ? "Use Connect above, or send the client a connect link so they can do it themselves." : "Ask an Admin or Manager to connect this brand's social accounts."}
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {GROUPS.map((g) => {
            const list = accounts.filter((a) => a.platform === g.key);
            if (list.length === 0) return null;
            return (
              <section key={g.key} aria-label={g.label}>
                <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><PlatformIcon platform={g.key} size={18} /> {g.label} <span className="font-normal text-muted-foreground">({list.length})</span></h2>
                <div className="divide-y rounded-xl border bg-white">
                  {list.map((a) => <AccountRow key={a.id} a={a} canManage={canManage} configured={configured} oauth={oauth} onChange={refresh} />)}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        {linkOpen && <ConnectLinkDialog brandId={brandId} brandName={brandName} onDone={refresh} />}
      </Dialog>
    </div>
  );
}

function AccountRow({ a, canManage, configured, oauth, onChange }: { a: Account; canManage: boolean; configured: Record<string, boolean>; oauth: (p: string, m?: string | null) => string; onChange: () => void }) {
  const { run, pending } = useAction();
  const reconnectPlatform = a.platform === "INSTAGRAM" ? "FACEBOOK" : a.platform;
  return (
    <div className="flex flex-wrap items-start gap-3 p-4">
      <AccountAvatar name={a.name} avatarUrl={a.avatarUrl} platform={a.platform} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{a.name}</p>
        <p className="text-xs text-muted-foreground">{TYPE_LABEL[a.accountType] ?? platformLabel(a.platform)}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {a.status === "CONNECTED" ? (
            <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700"><CheckCircle2 className="mr-1 h-3 w-3" /> Connected</Badge>
          ) : (
            <Badge className="border-red-200 bg-red-50 text-red-700"><AlertTriangle className="mr-1 h-3 w-3" /> Needs reconnect</Badge>
          )}
          {a.simulated && <Badge className="border-amber-200 bg-amber-50 text-amber-800">Demo</Badge>}
          {a.tokenExpiresAt && !a.simulated && <Badge className="text-muted-foreground">Login valid until {new Date(a.tokenExpiresAt).toLocaleDateString()}</Badge>}
        </div>
        {a.status !== "CONNECTED" && a.lastError && <p className="mt-1 text-xs text-red-700">{a.lastError}</p>}
        <SlotEditor account={a} canManage={canManage} onChange={onChange} />
      </div>
      {canManage && (
        <div className="flex gap-2">
          {!a.simulated && configured[reconnectPlatform] && (
            <Button asChild size="sm" variant={a.status === "CONNECTED" ? "ghost" : "default"}><a href={oauth(a.platform, a.mode)}><RefreshCw /> Reconnect</a></Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="text-red-700"
            disabled={pending}
            aria-label={`Disconnect ${a.name}`}
            onClick={() => confirm(`Disconnect ${a.name}? Its saved login is deleted, and scheduled posts will no longer go to this account.`) && run(() => disconnectAccount(a.id), { success: "Account disconnected.", onSuccess: onChange })}
          >
            <Trash2 /> Disconnect
          </Button>
        </div>
      )}
    </div>
  );
}

function SlotEditor({ account, canManage, onChange }: { account: Account; canManage: boolean; onChange: () => void }) {
  const { run, pending } = useAction();
  const [day, setDay] = useState(1);
  const [time, setTime] = useState("09:00");
  return (
    <details className="mt-2 text-sm">
      <summary className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-primary">
        <Clock className="h-3.5 w-3.5" /> Queue times ({account.slots.length})
      </summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs text-muted-foreground">Weekly times used by “Add to queue” in the composer.</p>
        {account.slots.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {account.slots.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-1 rounded-full border bg-muted/50 px-2 py-0.5 text-xs">
                {DAYS[s.dayOfWeek]} {s.time}
                {canManage && (
                  <button className="rounded-full hover:bg-red-100" aria-label={`Remove ${DAYS[s.dayOfWeek]} ${s.time}`} onClick={() => run(() => removeSlot(s.id), { onSuccess: onChange })}>
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={day} onChange={(e) => setDay(Number(e.target.value))} className="h-8 w-24 text-xs" aria-label="Day">
              {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </Select>
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-8 w-28 text-xs" aria-label="Time" />
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => addSlot({ accountId: account.id, dayOfWeek: day, time }), { onSuccess: onChange })}>
              <Plus /> Add time
            </Button>
          </div>
        )}
      </div>
    </details>
  );
}

function ConnectLinkDialog({ brandId, brandName, onDone }: { brandId: string; brandName: string; onDone: () => void }) {
  const { run, pending } = useAction();
  const [note, setNote] = useState("");
  const [days, setDays] = useState(7);
  const [url, setUrl] = useState<string | null>(null);
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied.");
    } catch {
      toast.error("Couldn't copy automatically. Select the link and copy it.");
    }
  };
  return (
    <DialogContent title={`Send a connect link for ${brandName}`} description="Your client opens the link, logs in to their own Facebook, LinkedIn or Pinterest, and their accounts are added to this brand. They don't need a CRM login and never share a password.">
      {!url ? (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => createConnectLink({ brandId, note: note || undefined, days }), { onSuccess: (d) => { setUrl(d.url); onDone(); } }); }}>
          <Field label="Note (optional, only you see it)" htmlFor="cl-note"><Input id="cl-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sent to Sarah, marketing lead" /></Field>
          <Field label="Link works for" htmlFor="cl-days">
            <Select id="cl-days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={1}>1 day</option><option value={3}>3 days</option><option value={7}>7 days</option><option value={14}>14 days</option><option value={30}>30 days</option>
            </Select>
          </Field>
          <Button type="submit" loading={pending}><Link2 /> Create link</Button>
        </form>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">Copy this link and send it to your client (email, WhatsApp…). <strong>It&apos;s shown only once.</strong> You can cancel it anytime on this page.</p>
          <div className="flex gap-2">
            <Input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Connect link" className="font-mono text-xs" />
            <Button variant="outline" onClick={copy}><Copy /> Copy</Button>
          </div>
        </div>
      )}
    </DialogContent>
  );
}
