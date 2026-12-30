"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { format, parseISO } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { toast } from "sonner";
import { cn } from "@/social/lib/utils";
import { Button } from "@/social/components/ui/button";
import { POST_STATUS } from "@/social/components/ui/status";
import { PlatformIcon } from "@/social/components/ui/platform-icon";
import { reschedulePost } from "@/social/actions/posts";

export type CalendarPost = {
  id: string;
  text: string;
  status: string;
  at: string;
  brandName: string;
  brandTz: string;
  platforms: string[];
  simulated: boolean;
  canMove: boolean;
};

type Range = { days: string[]; title: string; today: string; anchor: string; prev: string; next: string };
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CalendarBoard({ view, range, tz, posts, showBrand }: { view: "month" | "week" | "day"; range: Range; tz: string; posts: CalendarPost[]; showBrand: boolean }) {
  const router = useRouter();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const dayOf = (p: CalendarPost) => formatInTimeZone(new Date(p.at), tz, "yyyy-MM-dd");
  const hourOf = (p: CalendarPost) => Number(formatInTimeZone(new Date(p.at), tz, "H"));
  const href = (v: string, d: string) => `/dashboard/social/calendar?view=${v}&date=${d}`;

  async function drop(day: string, hour: number | null) {
    const post = posts.find((p) => p.id === dragId);
    setDragId(null);
    setOverKey(null);
    if (!post) return;
    // Month view keeps the original time of day; week/day views use the hour row dropped on.
    const minutes = formatInTimeZone(new Date(post.at), tz, "mm");
    const hh = hour === null ? formatInTimeZone(new Date(post.at), tz, "HH") : String(hour).padStart(2, "0");
    const when = fromZonedTime(`${day}T${hh}:${minutes}`, tz);
    if (when.toISOString() === new Date(post.at).toISOString()) return;
    setBusy(true);
    const r = await reschedulePost({ postId: post.id, scheduledAt: when.toISOString() });
    setBusy(false);
    if (r.ok) {
      toast.success(`Moved to ${formatInTimeZone(when, tz, "EEE d MMM, HH:mm")}`);
      router.refresh();
    } else toast.error(r.error);
  }

  const dropProps = (key: string, day: string, hour: number | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragId) return;
      e.preventDefault();
      setOverKey(key);
    },
    onDragLeave: () => setOverKey((k) => (k === key ? null : k)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      drop(day, hour);
    },
  });

  const card = (p: CalendarPost, compact = false) => {
    const s = POST_STATUS[p.status] ?? POST_STATUS.DRAFT;
    return (
      <Link
        key={p.id}
        href={`/dashboard/social/posts/${p.id}`}
        draggable={p.canMove}
        onDragStart={(e) => {
          setDragId(p.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => setDragId(null)}
        title={`${s.label}${p.canMove ? " · drag to reschedule" : ""}\n${p.text}`}
        className={cn(
          "block rounded border px-1.5 py-1 text-xs leading-tight shadow-sm transition hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          s.className,
          p.canMove && "cursor-grab active:cursor-grabbing",
          dragId === p.id && "opacity-50",
        )}
      >
        <span className="flex items-center gap-1">
          <span className="font-semibold tabular-nums">{formatInTimeZone(new Date(p.at), tz, "HH:mm")}</span>
          <span className="flex gap-0.5">{p.platforms.map((pl) => <PlatformIcon key={pl} platform={pl} size={12} />)}</span>
        </span>
        <span className={cn("mt-0.5 break-words", compact ? "block truncate" : "line-clamp-2")}>{p.text || "(no text)"}</span>
        {showBrand && <span className="mt-0.5 block truncate text-[10px] opacity-80">{p.brandName}</span>}
      </Link>
    );
  };

  return (
    <div className={cn("rounded-lg border bg-card", busy && "pointer-events-none opacity-70")}>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <div className="flex items-center gap-1">
          <Button asChild variant="outline" size="icon" aria-label="Previous"><Link href={href(view, range.prev)}><ChevronLeft /></Link></Button>
          <Button asChild variant="outline" size="icon" aria-label="Next"><Link href={href(view, range.next)}><ChevronRight /></Link></Button>
          <Button asChild variant="outline" size="sm"><Link href={href(view, range.today)}>Today</Link></Button>
        </div>
        <h2 className="ml-1 text-base font-semibold">{range.title}</h2>
        <div className="ml-auto flex rounded-md border p-0.5" role="tablist" aria-label="Calendar view">
          {(["month", "week", "day"] as const).map((v) => (
            <Link key={v} role="tab" aria-selected={view === v} href={href(v, range.anchor)} className={cn("rounded px-3 py-1 text-sm capitalize", view === v ? "bg-primary text-white" : "hover:bg-accent")}>
              {v}
            </Link>
          ))}
        </div>
      </div>

      {view === "month" && (
        <div className="overflow-x-auto">
          <div className="grid min-w-[720px] grid-cols-7">
            {WEEKDAYS.map((d) => <div key={d} className="border-b px-2 py-1.5 text-xs font-medium text-muted-foreground">{d}</div>)}
            {range.days.map((day) => {
              const inMonth = day.slice(0, 7) === range.anchor.slice(0, 7);
              const list = posts.filter((p) => dayOf(p) === day);
              const key = `m-${day}`;
              return (
                <div key={day} {...dropProps(key, day, null)} className={cn("min-h-[110px] border-b border-r p-1", !inMonth && "bg-muted/40", overKey === key && "bg-rose-50 ring-2 ring-inset ring-primary")}>
                  <Link href={href("day", day)} className={cn("mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs hover:bg-accent", day === range.today && "bg-primary font-semibold text-white hover:bg-primary", !inMonth && "text-muted-foreground")}>
                    {Number(day.slice(8))}
                  </Link>
                  <div className="space-y-1">
                    {list.slice(0, 4).map((p) => card(p, true))}
                    {list.length > 4 && <Link href={href("day", day)} className="block px-1 text-xs text-primary hover:underline">+{list.length - 4} more</Link>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view !== "month" && (
        <div className="max-h-[70vh] overflow-auto">
          <div className="grid" style={{ gridTemplateColumns: `56px repeat(${range.days.length}, minmax(${view === "day" ? 240 : 120}px, 1fr))` }}>
            <div className="sticky top-0 z-10 border-b bg-card" />
            {range.days.map((day) => (
              <div key={day} className={cn("sticky top-0 z-10 border-b border-l bg-card px-2 py-1.5 text-xs font-medium", day === range.today && "text-primary")}>
                <Link href={href("day", day)} className="hover:underline">{format(parseISO(day), "EEE d MMM")}</Link>
              </div>
            ))}
            {HOURS.map((h) => (
              <div key={h} className="contents">
                <div className="border-b pr-2 pt-1 text-right text-[11px] text-muted-foreground">{String(h).padStart(2, "0")}:00</div>
                {range.days.map((day) => {
                  const key = `${day}-${h}`;
                  const list = posts.filter((p) => dayOf(p) === day && hourOf(p) === h);
                  return (
                    <div key={key} {...dropProps(key, day, h)} className={cn("min-h-[48px] space-y-1 border-b border-l p-1", overKey === key && "bg-rose-50 ring-2 ring-inset ring-primary")}>
                      {list.map((p) => card(p))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
        {Object.entries(POST_STATUS).map(([k, s]) => (
          <span key={k} className="inline-flex items-center gap-1"><span className={cn("h-2 w-2 rounded-full", s.dot)} />{s.label}</span>
        ))}
        <span className="ml-auto hidden sm:inline">Tip: drag a post to another day or hour to reschedule it.</span>
      </div>
    </div>
  );
}
