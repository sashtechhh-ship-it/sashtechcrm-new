"use client";

import { useState } from "react";
import { Heart, MessageCircle, Send, Share2, ThumbsUp, Bookmark } from "lucide-react";
import { cn } from "@/social/lib/utils";
import { AccountAvatar } from "@/social/components/ui/platform-icon";
import type { PlatformKey } from "@/social/lib/platforms/rules";
import { MediaThumb, type ComposerMedia } from "./media-picker";

// A simple approximation of each platform's post layout, to catch obvious
// problems (cut-off text, wrong first image) before publishing.

const TRUNCATE: Record<PlatformKey, number> = { FACEBOOK: 480, INSTAGRAM: 125, LINKEDIN: 210, PINTEREST: 500 };

export function PlatformPreview({ platform, accountName, avatarUrl, text, media }: { platform: PlatformKey; accountName: string; avatarUrl: string | null; text: string; media: ComposerMedia[] }) {
  const [more, setMore] = useState(false);
  const limit = TRUNCATE[platform];
  const shown = more || text.length <= limit ? text : text.slice(0, limit);
  const body = (
    <p className="whitespace-pre-wrap break-words text-sm">
      {shown || <span className="text-muted-foreground">Your text appears here</span>}
      {!more && text.length > limit && (
        <button className="ml-1 text-muted-foreground hover:underline" onClick={() => setMore(true)}>… more</button>
      )}
    </p>
  );
  const header = (
    <div className="flex items-center gap-2">
      <AccountAvatar name={accountName} avatarUrl={avatarUrl} platform={platform} size={32} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{accountName}</p>
        <p className="text-xs text-muted-foreground">Just now</p>
      </div>
    </div>
  );
  const gallery = media.length > 0 && (
    <div className={cn("grid gap-0.5 overflow-hidden", platform === "INSTAGRAM" ? "" : "rounded-lg border", media.length > 1 && platform !== "INSTAGRAM" && "grid-cols-2")}>
      {(platform === "INSTAGRAM" ? media.slice(0, 1) : media.slice(0, 4)).map((m, i) => (
        <div key={m.id} className="relative">
          <MediaThumb m={m} className={cn("w-full", platform === "INSTAGRAM" ? "aspect-[4/5]" : media.length > 1 ? "aspect-square" : "max-h-80")} />
          {platform !== "INSTAGRAM" && i === 3 && media.length > 4 && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-lg font-semibold text-white">+{media.length - 4}</span>
          )}
        </div>
      ))}
      {platform === "INSTAGRAM" && media.length > 1 && (
        <div className="flex justify-center gap-1 py-1.5">{media.map((m, i) => <span key={m.id} className={cn("h-1.5 w-1.5 rounded-full", i === 0 ? "bg-blue-500" : "bg-slate-300")} />)}</div>
      )}
    </div>
  );

  return (
    <div className="overflow-hidden rounded-lg border bg-white shadow-sm" aria-label={`${platform} preview`}>
      {platform === "PINTEREST" ? (
        <div className="space-y-2 p-3">
          <div className="relative overflow-hidden rounded-2xl bg-muted">
            {media[0] ? <MediaThumb m={media[0]} className="max-h-96 w-full" /> : <div className="flex aspect-[2/3] items-center justify-center text-xs text-muted-foreground">Pinterest needs an image or video</div>}
            <span className="absolute right-2 top-2 rounded-full bg-[#E60023] px-3 py-1.5 text-xs font-semibold text-white">Save</span>
            {media.length > 1 && <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">1/{media.length}</span>}
          </div>
          <p className="text-sm font-semibold">{text.split("\n").find((l) => l.trim())?.slice(0, 100)}</p>
          <div className="line-clamp-3 text-xs text-muted-foreground">{body}</div>
          <div className="flex items-center gap-2 pt-1">
            <AccountAvatar name={accountName} avatarUrl={avatarUrl} platform={platform} size={24} />
            <span className="truncate text-xs">{accountName}</span>
          </div>
        </div>
      ) : platform === "INSTAGRAM" ? (
        <>
          <div className="p-3">{header}</div>
          {gallery || <div className="flex aspect-[4/5] items-center justify-center bg-muted text-xs text-muted-foreground">Instagram needs an image or video</div>}
          <div className="space-y-2 p-3">
            <div className="flex gap-3"><Heart className="h-5 w-5" /><MessageCircle className="h-5 w-5" /><Send className="h-5 w-5" /><Bookmark className="ml-auto h-5 w-5" /></div>
            <div className="text-sm"><span className="mr-1 font-semibold">{accountName.replace(/^@/, "")}</span>{body}</div>
          </div>
        </>
      ) : (
        <div className="space-y-3 p-3">
          {header}
          {body}
          {gallery}
          <div className="flex justify-between border-t pt-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><ThumbsUp className="h-4 w-4" /> Like</span><span className="flex items-center gap-1"><MessageCircle className="h-4 w-4" /> Comment</span><span className="flex items-center gap-1"><Share2 className="h-4 w-4" /> Share</span>
          </div>
        </div>
      )}
    </div>
  );
}
