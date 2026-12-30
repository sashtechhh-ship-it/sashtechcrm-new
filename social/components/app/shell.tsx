"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Toaster } from "sonner";
import { Activity, Home, CalendarDays, CheckCircle2, Image as ImageIcon, LayoutList, Link2, PenSquare, Settings, Users } from "lucide-react";
import { cn } from "@/social/lib/utils";
import { supabase } from "@/lib/supabase";
import { NotificationBell } from "./notification-bell";
import { BrandSwitcher, type BrandOption } from "./brand-switcher";

type Props = {
  appName: string;
  user: { name: string; role: string; crmUserId: string | null };
  brands: BrandOption[];
  activeBrandId: string | null;
  pendingApprovals: number;
  dryRun: boolean;
  children: React.ReactNode;
};

const ROLE_LABEL: Record<string, string> = { ADMIN: "Admin", MANAGER: "Manager", EDITOR: "Editor", VIEWER: "Viewer" };
const BASE = "/dashboard/social";

/**
 * Social Posting's own header inside the CRM: a row of tabs, the brand
 * switcher and the notification bell. The CRM's sidebar and top bar stay
 * around it unchanged.
 */
export function SocialShell({ appName, user, brands, activeBrandId, pendingApprovals, dryRun, children }: Props) {
  const pathname = usePathname();
  const isManager = user.role === "ADMIN" || user.role === "MANAGER";
  useCrmSessionGuard(user.crmUserId);
  const tabs = [
    { href: "/overview", label: "Overview", icon: Home, show: true },
    { href: "/calendar", label: "Calendar", icon: CalendarDays, show: true },
    { href: "/posts", label: "Posts", icon: LayoutList, show: true },
    { href: "/compose", label: "Compose", icon: PenSquare, show: user.role !== "VIEWER" },
    { href: "/approvals", label: "Approvals", icon: CheckCircle2, show: isManager, badge: pendingApprovals },
    { href: "/media", label: "Media", icon: ImageIcon, show: true },
    { href: "/accounts", label: "Accounts", icon: Link2, show: true },
    { href: "/team", label: "Team", icon: Users, show: isManager },
    { href: "/activity", label: "Activity", icon: Activity, show: isManager },
    { href: "/settings", label: "Settings", icon: Settings, show: true },
  ].filter((t) => t.show);

  return (
    <div>
      <div className="border-b bg-white">
        <div className="flex flex-wrap items-center gap-3 px-4 pt-3 sm:px-5">
          <span className="text-base font-semibold">{appName}</span>
          <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{user.name} · {ROLE_LABEL[user.role]}</span>
          <div className="ml-auto flex items-center gap-1">
            <BrandSwitcher brands={brands} activeBrandId={activeBrandId} isAdmin={user.role === "ADMIN"} />
            <NotificationBell />
          </div>
        </div>
        <nav aria-label="Social Posting" className="mt-2 flex gap-1 overflow-x-auto px-3 sm:px-4">
          {tabs.map((t) => {
            const href = BASE + t.href;
            const active = pathname === href || pathname.startsWith(href + "/");
            return (
              <Link
                key={t.href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <t.icon className="h-4 w-4" aria-hidden />
                {t.label}
                {t.badge ? <span className="rounded-full bg-primary px-1.5 text-xs text-white">{t.badge}</span> : null}
              </Link>
            );
          })}
        </nav>
      </div>
      {dryRun && (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900">
          <strong>Dry-run mode.</strong> Nothing is sent to real platforms; posts are marked “Published (simulated)”. Set SOCIAL_PUBLISH_MODE=live in your hosting settings to post for real.
        </div>
      )}
      <div className="p-4 sm:p-6">{children}</div>
      <Toaster richColors position="top-right" closeButton />
    </div>
  );
}

/**
 * Safety check: if someone else signs in to the CRM in this browser, drop the
 * previous person's Social session immediately.
 */
function useCrmSessionGuard(crmUserId: string | null) {
  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(async ({ data }) => {
      const current = data.session?.user?.id ?? null;
      if (cancelled || !crmUserId || current === crmUserId) return;
      await fetch("/api/social/session", { method: "DELETE" });
      window.location.reload();
    });
    return () => {
      cancelled = true;
    };
  }, [crmUserId]);
}
