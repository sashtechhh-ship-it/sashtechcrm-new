"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Film, ImagePlus, Library, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { cn, formatBytes } from "@/social/lib/utils";
import { Button } from "@/social/components/ui/button";
import { Dialog, DialogContent } from "@/social/components/ui/dialog";
import { Input } from "@/social/components/ui/input";
import { listMedia } from "@/social/actions/media";
import { supabase } from "@/lib/supabase";

export type ComposerMedia = {
  id: string;
  name: string;
  kind: "IMAGE" | "VIDEO";
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  url: string;
};

/**
 * Uploads a file in two steps: (1) ask our server for a one-time upload token,
 * (2) send the file straight to Supabase Storage, then (3) ask our server to
 * check it. Files never pass through Vercel, which limits uploads to 4.5 MB.
 */
export async function uploadFile(opts: { file: File; brandId?: string; purpose?: "media" | "logo" }, onProgress: (step: string) => void): Promise<Record<string, unknown>> {
  const purpose = opts.purpose ?? "media";
  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(String(json.error ?? `Upload failed (${res.status}).`));
    return json as Record<string, unknown>;
  };
  onProgress("preparing");
  const ticket = await post("/api/social/media/upload-url", { brandId: opts.brandId, name: opts.file.name, size: opts.file.size, purpose });
  onProgress("uploading");
  if (ticket.provider === "s3") {
    // Straight to Amazon S3 with a one-time signed link (15 minutes, this file only).
    const put = await fetch(String(ticket.url), { method: "PUT", headers: { "Content-Type": String(ticket.contentType) }, body: opts.file });
    if (!put.ok) throw new Error(`Upload to storage failed (${put.status}). If this keeps happening, check the S3 bucket's CORS setting.`);
  } else {
    const { error } = await supabase.storage
      .from(String(ticket.bucket))
      .uploadToSignedUrl(String(ticket.key), String(ticket.token), opts.file, { contentType: opts.file.type || undefined });
    if (error) throw new Error(`Upload failed: ${error.message}`);
  }
  onProgress("checking");
  return post("/api/social/media/finalize", { brandId: opts.brandId, name: opts.file.name, key: ticket.key, purpose });
}

export function MediaThumb({ m, className }: { m: { kind: string; url: string; name: string }; className?: string }) {
  return m.kind === "VIDEO" ? (
    <div className={cn("relative bg-black", className)}>
      <video src={`${m.url}#t=0.5`} className="h-full w-full object-cover" muted preload="metadata" aria-label={m.name} />
      <Film className="absolute bottom-1 left-1 h-4 w-4 text-white drop-shadow" aria-hidden />
    </div>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={m.url} alt={m.name} className={cn("object-cover", className)} loading="lazy" />
  );
}

export function MediaPicker({ brandId, media, onChange }: { brandId: string; media: ComposerMedia[]; onChange: (m: ComposerMedia[]) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<{ name: string; step: string }[]>([]);
  const [libOpen, setLibOpen] = useState(false);
  const [lib, setLib] = useState<ComposerMedia[]>([]);
  const [libQ, setLibQ] = useState("");
  const [libSel, setLibSel] = useState<string[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  async function onFiles(files: FileList | null) {
    if (!files) return;
    let current = media;
    for (const file of Array.from(files)) {
      if (!/\.(jpe?g|png|mp4)$/i.test(file.name)) {
        toast.error(`${file.name}: only JPG, PNG and MP4 files are allowed.`);
        continue;
      }
      setUploads((u) => [...u, { name: file.name, step: "preparing" }]);
      try {
        const res = await uploadFile({ file, brandId }, (step) => setUploads((u) => u.map((x) => (x.name === file.name ? { ...x, step } : x))));
        current = [...current, res.media as ComposerMedia];
        onChange(current);
      } catch (e) {
        toast.error(`${file.name}: ${e instanceof Error ? e.message : "upload failed"}`);
      } finally {
        setUploads((u) => u.filter((x) => x.name !== file.name));
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function openLibrary(q = "") {
    setLibOpen(true);
    const r = await listMedia({ brandId, q });
    if (r.ok) setLib(r.data as ComposerMedia[]);
    else toast.error(r.error);
  }

  const move = (from: number, to: number) => {
    if (to < 0 || to >= media.length) return;
    const next = [...media];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {media.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5" aria-label="Selected media (drag to reorder)">
          {media.map((m, i) => (
            <li
              key={m.id}
              draggable
              onDragStart={() => setDragIdx(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx !== null) move(dragIdx, i);
                setDragIdx(null);
              }}
              className="group relative overflow-hidden rounded-md border bg-muted"
            >
              <MediaThumb m={m} className="aspect-square w-full" />
              <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-[10px] font-semibold text-white">{i + 1}</span>
              <button type="button" onClick={() => onChange(media.filter((x) => x.id !== m.id))} className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black" aria-label={`Remove ${m.name}`}>
                <X className="h-3 w-3" />
              </button>
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-black/60 to-transparent p-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} className="rounded bg-white/90 p-0.5 disabled:opacity-30" aria-label={`Move ${m.name} left`}><ArrowLeft className="h-3 w-3" /></button>
                <button type="button" onClick={() => move(i, i + 1)} disabled={i === media.length - 1} className="rounded bg-white/90 p-0.5 disabled:opacity-30" aria-label={`Move ${m.name} right`}><ArrowRight className="h-3 w-3" /></button>
              </div>
              <span className="sr-only">{m.name}, {formatBytes(m.sizeBytes)}</span>
            </li>
          ))}
        </ul>
      )}
      {uploads.map((u) => (
        <div key={u.name} className="text-xs text-muted-foreground">
          {u.step === "checking" ? "Checking" : "Uploading"} {u.name}…
          <div className="mt-1 h-1.5 overflow-hidden rounded bg-muted"><div className="h-full animate-pulse bg-primary" style={{ width: u.step === "preparing" ? "15%" : u.step === "uploading" ? "60%" : "90%" }} /></div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,video/mp4" multiple className="sr-only" id="file-upload" onChange={(e) => onFiles(e.target.files)} />
        <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}><Upload /> Upload</Button>
        <Button type="button" variant="outline" onClick={() => openLibrary()}><Library /> Choose from library</Button>
      </div>
      <p className="text-xs text-muted-foreground">JPG, PNG or MP4. Several images become a carousel where the platform supports it. Media is checked against each platform's rules; nothing is edited or converted.</p>

      <Dialog open={libOpen} onOpenChange={(o) => { setLibOpen(o); if (!o) setLibSel([]); }}>
        <DialogContent title="Media library" description="Pick files you uploaded before for this brand." className="max-w-3xl">
          <form onSubmit={(e) => { e.preventDefault(); openLibrary(libQ); }} className="mb-3 flex gap-2">
            <Input value={libQ} onChange={(e) => setLibQ(e.target.value)} placeholder="Search by file name" aria-label="Search media" />
            <Button type="submit" variant="outline">Search</Button>
          </form>
          {lib.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground"><ImagePlus className="mx-auto mb-2 h-6 w-6" />No files yet.</p>
          ) : (
            <div className="grid max-h-[50vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
              {lib.map((m) => {
                const sel = libSel.includes(m.id);
                const already = media.some((x) => x.id === m.id);
                return (
                  <button
                    type="button"
                    key={m.id}
                    disabled={already}
                    onClick={() => setLibSel((s) => (sel ? s.filter((x) => x !== m.id) : [...s, m.id]))}
                    aria-pressed={sel}
                    className={cn("relative overflow-hidden rounded-md border text-left disabled:opacity-40", sel && "ring-2 ring-primary")}
                  >
                    <MediaThumb m={m} className="aspect-square w-full" />
                    <span className="block truncate px-1.5 py-1 text-[11px]">{m.name}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLibOpen(false)}>Cancel</Button>
            <Button
              disabled={libSel.length === 0}
              onClick={() => {
                onChange([...media, ...lib.filter((m) => libSel.includes(m.id))]);
                setLibOpen(false);
                setLibSel([]);
              }}
            >
              Add {libSel.length || ""} selected
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
