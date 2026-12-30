"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/social/components/ui/button";
import { Badge } from "@/social/components/ui/card";
import { Field, Input, Select, Switch, Textarea } from "@/social/components/ui/input";
import { BrandLogo } from "@/social/components/app/brand-switcher";
import { uploadFile } from "@/social/components/composer/media-picker";
import { createBrand, setBrandArchived, updateBrand } from "@/social/actions/brands";
import { updateAppSettings, updateLegalPages } from "@/social/actions/settings";
import { useAction } from "@/social/components/app/use-action";

/** value = permanent logo address we save; preview = a viewable (signed) link for showing it. */
function LogoUpload({ value, preview, onChange, name }: { value: string | null; preview?: string | null; onChange: (v: string | null, preview?: string | null) => void; name: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <BrandLogo brand={{ name: name || "?", logoUrl: value ? preview ?? value : null }} size={44} />
      <input ref={ref} type="file" accept="image/jpeg,image/png" className="sr-only" aria-label="Upload logo" onChange={async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        setBusy(true);
        try {
          const r = await uploadFile({ file: f, purpose: "logo" }, () => {});
          onChange(String(r.url), r.preview ? String(r.preview) : null);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Upload failed.");
        }
        setBusy(false);
      }} />
      <Button type="button" size="sm" variant="outline" loading={busy} onClick={() => ref.current?.click()}><Upload /> {value ? "Change logo" : "Upload logo"}</Button>
      {value && <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>Remove</Button>}
    </div>
  );
}

export function BrandSettingsForm({ brand, zones, canEdit }: { brand: { id: string; name: string; timezone: string; editorsCanPublish: boolean; logoUrl: string | null; logoPreview?: string | null }; zones: string[]; canEdit: boolean }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [name, setName] = useState(brand.name);
  const [timezone, setTimezone] = useState(brand.timezone);
  const [editorsCanPublish, setEditors] = useState(brand.editorsCanPublish);
  const [logoUrl, setLogoUrl] = useState(brand.logoUrl);
  const [logoPreview, setLogoPreview] = useState(brand.logoPreview ?? null);
  const setLogo = (url: string | null, preview?: string | null) => {
    setLogoUrl(url);
    setLogoPreview(preview ?? null);
  };
  if (!canEdit) {
    return (
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-muted-foreground">Timezone</dt><dd>{brand.timezone}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Editors can publish without approval</dt><dd>{brand.editorsCanPublish ? "Yes" : "No"}</dd></div>
      </dl>
    );
  }
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => updateBrand({ brandId: brand.id, name, timezone, editorsCanPublish, logoUrl }), { success: "Brand saved.", onSuccess: () => router.refresh() }); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Brand name" htmlFor="b-name"><Input id="b-name" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Timezone" htmlFor="b-tz" hint="All times for this brand are shown and scheduled in this timezone.">
          <Select id="b-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</Select>
        </Field>
      </div>
      <LogoUpload value={logoUrl} preview={logoPreview} onChange={setLogo} name={name} />
      <Switch checked={editorsCanPublish} onChange={setEditors} label="Editors can publish without approval" />
      <p className="-mt-2 text-xs text-muted-foreground">Off (recommended): Editors submit posts and a Manager approves them.</p>
      <Button type="submit" loading={pending}>Save brand</Button>
    </form>
  );
}

type BrandRow = { id: string; name: string; archived: boolean; timezone: string; accounts: number; posts: number; canManage: boolean };

export function BrandsList({ brands, canCreate, defaultTimezone, zones }: { brands: BrandRow[]; canCreate: boolean; defaultTimezone: string; zones: string[] }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState(defaultTimezone);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const setLogo = (url: string | null, preview?: string | null) => {
    setLogoUrl(url);
    setLogoPreview(preview ?? null);
  };
  return (
    <div className="space-y-5">
      <ul className="divide-y rounded-md border">
        {brands.length === 0 && <li className="p-4 text-sm text-muted-foreground">No brands yet.</li>}
        {brands.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="font-medium">{b.name}</span> {b.archived && <Badge className="ml-1 text-muted-foreground">Archived</Badge>}
              <span className="block text-xs text-muted-foreground">{b.timezone} · {b.accounts} account(s) · {b.posts} post(s)</span>
            </span>
            {b.canManage && (
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => (b.archived || confirm(`Archive ${b.name}? Its scheduled posts are paused (moved back to drafts).`)) && run(() => setBrandArchived({ brandId: b.id, archived: !b.archived }), { success: b.archived ? "Brand restored." : "Brand archived.", onSuccess: () => router.refresh() })}>
                {b.archived ? <><ArchiveRestore /> Restore</> : <><Archive /> Archive</>}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {canCreate ? (
        <form className="space-y-3 rounded-md border p-4" onSubmit={(e) => { e.preventDefault(); run(() => createBrand({ name, timezone, editorsCanPublish: false, logoUrl }), { success: "Brand created. Now connect its accounts.", onSuccess: () => { setName(""); setLogo(null); router.push("/dashboard/social/accounts"); router.refresh(); } }); }}>
          <p className="text-sm font-medium">New brand</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="nb-name"><Input id="nb-name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. Acme Bakery" /></Field>
            <Field label="Timezone" htmlFor="nb-tz"><Select id="nb-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</Select></Field>
          </div>
          <LogoUpload value={logoUrl} preview={logoPreview} onChange={setLogo} name={name} />
          <Button type="submit" loading={pending}><Plus /> Create brand</Button>
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">Only Admins can create brands{" "}(an Admin can allow Managers in App settings).</p>
      )}
    </div>
  );
}

export function AppSettingsForm({ settings, zones }: { settings: { appName: string; defaultTimezone: string; managersCanCreateBrands: boolean }; zones: string[] }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [s, setS] = useState(settings);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => updateAppSettings(s), { success: "Settings saved.", onSuccess: () => router.refresh() }); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="App name" htmlFor="a-name"><Input id="a-name" value={s.appName} onChange={(e) => setS({ ...s, appName: e.target.value })} required /></Field>
        <Field label="Default timezone" htmlFor="a-tz" hint="Used for new brands and the All brands view."><Select id="a-tz" value={s.defaultTimezone} onChange={(e) => setS({ ...s, defaultTimezone: e.target.value })}>{zones.map((z) => <option key={z}>{z}</option>)}</Select></Field>
      </div>
      <Switch checked={s.managersCanCreateBrands} onChange={(v) => setS({ ...s, managersCanCreateBrands: v })} label="Managers may create new brands" />
      <div><Button type="submit" loading={pending}>Save settings</Button></div>
    </form>
  );
}

export function LegalForm({ initial }: { initial: { privacyPolicy: string; termsOfService: string; dataDeletion: string } }) {
  const { run, pending } = useAction();
  const [s, setS] = useState(initial);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => updateLegalPages(s), { success: "Legal pages saved." }); }}>
      <p className="text-xs text-muted-foreground">Write plain text. A line starting with “# ” becomes a heading; “- ” or “1. ” lines become lists. {"{APP_NAME}"} and {"{CONTACT_EMAIL}"} are filled in automatically. These drafts are not legal advice.</p>
      {([["privacyPolicy", "Privacy Policy", "/social-legal/privacy"], ["termsOfService", "Terms of Service", "/social-legal/terms"], ["dataDeletion", "Data Deletion Instructions", "/social-legal/data-deletion"]] as const).map(([k, label, href]) => (
        <Field key={k} label={label} htmlFor={`l-${k}`} hint={<Link href={href} target="_blank" className="text-primary hover:underline">View public page</Link>}>
          <Textarea id={`l-${k}`} value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} className="min-h-[220px] font-mono text-xs" />
        </Field>
      ))}
      <Button type="submit" loading={pending}>Save legal pages</Button>
    </form>
  );
}
