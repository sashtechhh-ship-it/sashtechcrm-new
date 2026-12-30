"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import * as Popover from "@radix-ui/react-dropdown-menu";
import { markNotificationsRead } from "@/social/actions/notifications";
import { formatDistanceToNow } from "date-fns";

type Item = { id: string; message: string; link: string | null; read: boolean; createdAt: string; type: string };

// Checks for new notifications every 60 seconds (simple polling, no extra services).
export function NotificationBell() {
  const [data, setData] = useState<{ unread: number; items: Item[] }>({ unread: 0, items: [] });

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/notifications", { cache: "no-store" });
      if (r.ok) setData(await r.json());
    } catch {
      /* offline: try again next time */
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  async function markAll() {
    await markNotificationsRead();
    load();
  }

  return (
    <Popover.Root onOpenChange={(o) => o && load()}>
      <Popover.Trigger className="relative rounded-md p-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Notifications, ${data.unread} unread`}>
        <Bell className="h-5 w-5" />
        {data.unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
            {data.unread > 9 ? "9+" : data.unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="social-root z-50 w-[22rem] max-w-[calc(100vw-1rem)] rounded-md border bg-white shadow-lg">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <span className="text-sm font-semibold">Notifications</span>
            {data.unread > 0 && (
              <button className="text-xs text-primary hover:underline" onClick={markAll}>
                Mark all as read
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {data.items.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted-foreground">You're all caught up.</p>}
            {data.items.map((n) => (
              <Popover.Item key={n.id} asChild>
                <Link
                  href={n.link ?? "#"}
                  onClick={() => !n.read && markNotificationsRead([n.id]).then(load)}
                  className={`block border-b px-3 py-2.5 text-sm outline-none last:border-0 data-[highlighted]:bg-accent ${n.read ? "text-muted-foreground" : "bg-rose-50/50"}`}
                >
                  <p className="line-clamp-3">{n.message}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}</p>
                </Link>
              </Popover.Item>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
