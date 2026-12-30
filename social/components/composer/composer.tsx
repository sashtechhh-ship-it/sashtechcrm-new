"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ListPlus, Save, Send, Zap } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/social/lib/utils";
import { Button } from "@/social/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, Alert } from "@/social/components/ui/card";
import { Field, Input, Select } from "@/social/components/ui/input";
import { RichTextEditor } from "./rich-text-editor";
import { AccountAvatar, PlatformIcon } from "@/social/components/ui/platform-icon";
import { RULES, countChars, effectiveText, validateFor, type PlatformKey } from "@/social/lib/platforms/rules";
import { savePost } from "@/social/actions/posts";
import { MediaPicker, type ComposerMedia } from "./media-picker";
import { PlatformPreview } from "./preview";

export type ComposerAccount = { id: string; name: string; platform: string; avatarUrl: string | null; status: string; simulated: boolean };
export type ComposerBrand = {
  id: string;
  name: string;
  timezone: string;
  tzLabel: string;
  canPublishDirectly: boolean;
  canApprove: boolean;
  accounts: ComposerAccount[];
};
export type ComposerPost = {
  id: string;
  status: string;
  brandId: string;
  accountIds: string[];
  text: string;
  platformText: Record<string, string>;
  firstComment: string;
  scheduledLocal: string;
  media: ComposerMedia[];
};

type Intent = "draft" | "submit" | "schedule" | "now" | "queue";

export function Composer({ brands, initialBrandId, post }: { brands: ComposerBrand[]; initialBrandId: string; post: ComposerPost | null }) {
  const router = useRouter();
  const [brandId, setBrandId] = useState(initialBrandId);
  const brand = brands.find((b) => b.id === brandId)!;
  const [accountIds, setAccountIds] = useState<string[]>(post?.accountIds ?? []);
  const [text, setText] = useState(post?.text ?? "");
  const [overrides, setOverrides] = useState<Record<string, string>>(post?.platformText ?? {});
  const [tab, setTab] = useState<"ALL" | PlatformKey>("ALL");
  const [media, setMedia] = useState<ComposerMedia[]>(post?.media ?? []);
  const [firstComment, setFirstComment] = useState(post?.firstComment ?? "");
  const [when, setWhen] = useState(post?.scheduledLocal ?? "");
  const [busy, setBusy] = useState<Intent | null>(null);
  const [serverError, setServerError] = useState("");

  const selected = brand.accounts.filter((a) => accountIds.includes(a.id));
  const platforms = useMemo(() => Array.from(new Set(selected.map((a) => a.platform as PlatformKey))), [selected]);
  const supportsComment = platforms.some((p) => RULES[p].supportsFirstComment);

  // Same validation the server runs, so problems show up while typing.
  const issues = useMemo(
    () => platforms.flatMap((p) => validateFor(p, { text: effectiveText(p, text, overrides), media, firstComment: supportsComment ? firstComment : null })),
    [platforms, text, overrides, media, firstComment, supportsComment],
  );
  const reconnect = selected.filter((a) => a.status !== "CONNECTED");
  const pendingEdit = post?.status === "PENDING_APPROVAL";

  function changeBrand(id: string) {
    if (post) return; // a saved post stays in its brand
    if ((accountIds.length || media.length) && !confirm("Switching brand clears the selected accounts and media. Continue?")) return;
    setBrandId(id);
    setAccountIds([]);
    setMedia([]);
  }

  async function submit(intent: Intent) {
    setServerError("");
    if (intent === "schedule" && !when) return setServerError("Pick a date and time to schedule.");
    setBusy(intent);
    const r = await savePost({
      id: post?.id,
      brandId,
      accountIds,
      text,
      platformText: Object.fromEntries(platforms.map((p) => [p, overrides[p] ?? ""])),
      mediaIds: media.map((m) => m.id),
      firstComment: supportsComment ? firstComment : null,
      scheduledLocal: when || null,
      intent,
    });
    setBusy(null);
    if (!r.ok) return setServerError(r.error);
    toast.success(r.data.message);
    router.push(intent === "draft" ? `/dashboard/social/compose?id=${r.data.id}` : `/dashboard/social/posts/${r.data.id}`);
    router.refresh();
  }

  const finalBlocked = accountIds.length === 0 || issues.length > 0 || reconnect.length > 0;
  const tabText = tab === "ALL" ? text : overrides[tab] ?? "";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle>1. Brand and accounts</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field label="Brand" htmlFor="brand">
              <Select id="brand" value={brandId} onChange={(e) => changeBrand(e.target.value)} disabled={!!post}>
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
            {brand.accounts.length === 0 ? (
              <Alert tone="warning">This brand has no connected accounts yet. A Manager can connect them on the Accounts page.</Alert>
            ) : (
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Post to</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {brand.accounts.map((a) => {
                    const checked = accountIds.includes(a.id);
                    return (
                      <label key={a.id} className={cn("flex cursor-pointer items-center gap-3 rounded-md border p-2.5 text-sm transition", checked ? "border-primary bg-rose-50/60" : "hover:bg-accent")}>
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[hsl(var(--primary))]"
                          checked={checked}
                          onChange={(e) => setAccountIds((ids) => (e.target.checked ? [...ids, a.id] : ids.filter((x) => x !== a.id)))}
                        />
                        <AccountAvatar name={a.name} avatarUrl={a.avatarUrl} platform={a.platform} size={28} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{a.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {RULES[a.platform as PlatformKey].label}
                            {a.simulated && " · simulated"}
                            {a.status !== "CONNECTED" && <span className="text-red-600"> · needs reconnect</span>}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>2. Text</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1 border-b" role="tablist" aria-label="Text version">
              {(["ALL", ...platforms] as const).map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn("-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm", tab === t ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}
                >
                  {t === "ALL" ? "All platforms" : <><PlatformIcon platform={t} size={14} /> {RULES[t].label}{overrides[t]?.trim() ? " •" : ""}</>}
                </button>
              ))}
            </div>
            {tab !== "ALL" && (
              <p className="text-xs text-muted-foreground">
                Optional {RULES[tab].label}-only version. Leave empty to use the main text.
                {overrides[tab]?.trim() && (
                  <button className="ml-2 text-primary hover:underline" onClick={() => setOverrides((o) => ({ ...o, [tab]: "" }))}>Remove custom version</button>
                )}
              </p>
            )}
            <RichTextEditor
              key={tab}
              ariaLabel={tab === "ALL" ? "Post text" : `${RULES[tab as PlatformKey].label} text`}
              value={tabText}
              placeholder={tab === "ALL" ? "What would you like to share? Select text and use the toolbar for headings, bold, lists and emoji." : text || "Custom text for this platform"}
              onChange={(v) => (tab === "ALL" ? setText(v) : setOverrides((o) => ({ ...o, [tab]: v })))}
            />
            <div className="flex flex-wrap gap-2">
              {platforms.length === 0 && <span className="text-xs text-muted-foreground">Choose accounts to see character limits.</span>}
              {platforms.map((p) => {
                const n = countChars(p, effectiveText(p, text, overrides));
                const max = RULES[p].maxChars;
                return (
                  <span key={p} className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs tabular-nums", n > max ? "border-red-300 bg-red-50 text-red-700" : n > max * 0.9 ? "border-amber-300 bg-amber-50 text-amber-800" : "text-muted-foreground")}>
                    <PlatformIcon platform={p} size={12} /> {n.toLocaleString()} / {max.toLocaleString()}
                  </span>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>3. Images or video</CardTitle></CardHeader>
          <CardContent>
            <MediaPicker brandId={brandId} media={media} onChange={setMedia} />
          </CardContent>
        </Card>

        {supportsComment && (
          <Card>
            <CardHeader><CardTitle>First comment (optional)</CardTitle></CardHeader>
            <CardContent>
              <RichTextEditor compact ariaLabel="First comment" value={firstComment} onChange={setFirstComment} placeholder="Posted as a comment right after publishing (Facebook, Instagram, LinkedIn). Handy for hashtags or links." />
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader><CardTitle>4. When</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field label={`Date and time (${brand.timezone}, ${brand.tzLabel})`} htmlFor="when" hint={brand.canPublishDirectly ? "Needed for “Schedule”. “Publish now” and “Add to queue” ignore it." : "Optional: suggest a time for the approver."}>
              <Input id="when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="max-w-xs" />
            </Field>

            {issues.length > 0 && (
              <Alert tone="warning">
                <strong>Fix these before publishing:</strong>
                {"\n"}
                {issues.map((i) => `• ${i.message}`).join("\n")}
              </Alert>
            )}
            {reconnect.length > 0 && <Alert tone="error">{reconnect.map((a) => a.name).join(", ")} must be reconnected before publishing.</Alert>}
            {serverError && <Alert tone="error">{serverError}</Alert>}

            <div className="flex flex-wrap gap-2 border-t pt-4">
              <Button variant="outline" onClick={() => submit("draft")} loading={busy === "draft"} disabled={!!busy}><Save /> Save draft</Button>
              {brand.canPublishDirectly ? (
                <>
                  <Button onClick={() => submit("schedule")} loading={busy === "schedule"} disabled={!!busy || finalBlocked}><CalendarClock /> {pendingEdit ? "Approve & schedule" : "Schedule"}</Button>
                  <Button variant="secondary" onClick={() => submit("queue")} loading={busy === "queue"} disabled={!!busy || finalBlocked}><ListPlus /> Add to queue</Button>
                  <Button variant="secondary" onClick={() => confirm("Publish this post now?") && submit("now")} loading={busy === "now"} disabled={!!busy || finalBlocked}><Zap /> {pendingEdit ? "Approve & publish now" : "Publish now"}</Button>
                </>
              ) : (
                <Button onClick={() => submit("submit")} loading={busy === "submit"} disabled={!!busy || accountIds.length === 0 || issues.length > 0}><Send /> Submit for approval</Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start" aria-label="Previews">
        <h2 className="text-sm font-semibold text-muted-foreground">Preview</h2>
        {selected.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Choose an account to see a preview.</p>}
        {platforms.map((p) => {
          const acc = selected.find((a) => a.platform === p)!;
          return <PlatformPreview key={p} platform={p} accountName={acc.name} avatarUrl={acc.avatarUrl} text={effectiveText(p, text, overrides)} media={media} />;
        })}
        <p className="text-xs text-muted-foreground">Previews are an approximation; each platform decides the final look.</p>
      </aside>
    </div>
  );
}
