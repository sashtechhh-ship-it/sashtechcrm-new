"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { formatBytes } from "@/social/lib/utils";
import { Button } from "@/social/components/ui/button";
import { EmptyState } from "@/social/components/ui/card";
import { Input } from "@/social/components/ui/input";
import { POST_STATUS } from "@/social/components/ui/status";
import { MediaThumb, uploadFile } from "@/social/components/composer/media-picker";
import { deleteMedia } from "@/social/actions/media";
import { useAction } from "@/social/components/app/use-action";

type Item = {
  id: string; name: string; kind: string; url: string; sizeBytes: number; width: number | null; height: number | null; durationSec: number | null;
  uploadedBy: string; createdAt: string; canDelete: boolean; usedIn: { id: string; text: string; status: string }[];
};

export function MediaLibrary({ brandId, q, items, canUpload }: { brandId: string; q: string; items: Item[]; canUpload: boolean }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const { run, pending } = useAction();

  async function onFiles(files: FileList | null) {
    if (!files) return;
    for (const f of Array.from(files)) {
      setProgress(f.name);
      try {
        await uploadFile({ file: f, brandId }, (step) => setProgress(`${f.name} (${step})`));
        toast.success(`Uploaded ${f.name}`);
      } catch (e) {
        toast.error(`${f.name}: ${e instanceof Error ? e.message : "upload failed"}`);
      }
    }
    setProgress(null);
    if (fileRef.current) fileRef.current.value = "";
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form className="relative flex-1 sm:max-w-xs" role="search">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search by file name" className="pl-8" aria-label="Search by file name" />
        </form>
        {canUpload && (
          <>
            <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,video/mp4" className="sr-only" onChange={(e) => onFiles(e.target.files)} aria-label="Upload files" />
            <Button onClick={() => fileRef.current?.click()} loading={!!progress}><Upload /> {progress ? `Uploading ${progress}` : "Upload files"}</Button>
          </>
        )}
      </div>
      {items.length === 0 ? (
        <EmptyState icon={<ImagePlus />} title={q ? "No files match your search" : "No media yet"}>Upload JPG, PNG or MP4 files to reuse them in posts.</EmptyState>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((m) => (
            <li key={m.id} className="overflow-hidden rounded-lg border bg-card">
              <a href={m.url} target="_blank" rel="noopener noreferrer"><MediaThumb m={m} className="aspect-square w-full" /></a>
              <div className="space-y-1 p-2 text-xs">
                <p className="truncate font-medium" title={m.name}>{m.name}</p>
                <p className="text-muted-foreground">
                  {formatBytes(m.sizeBytes)}{m.width ? ` · ${m.width}×${m.height}` : ""}{m.durationSec ? ` · ${Math.round(m.durationSec)}s` : ""}
                </p>
                <p className="text-muted-foreground">by {m.uploadedBy}</p>
                <details>
                  <summary className="cursor-pointer text-primary">{m.usedIn.length ? `Used in ${m.usedIn.length} post(s)` : "Not used yet"}</summary>
                  <ul className="mt-1 space-y-1">
                    {m.usedIn.map((p) => (
                      <li key={p.id}><Link className="hover:underline" href={`/dashboard/social/posts/${p.id}`}>{p.text}</Link> <span className="text-muted-foreground">({POST_STATUS[p.status]?.label})</span></li>
                    ))}
                  </ul>
                </details>
                {m.canDelete && (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-red-700" disabled={pending} onClick={() => confirm(`Delete ${m.name}?`) && run(() => deleteMedia(m.id), { success: "File deleted.", onSuccess: () => router.refresh() })}>
                    <Trash2 /> Delete
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
