import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, Circle, Clock, Link2, PenSquare, Send, Users } from "lucide-react";
import { prisma } from "@/social/lib/db";
import { pageContext } from "@/social/lib/page-context";
import { getSettings } from "@/social/lib/settings";
import { canApprove, canCreateBrand, canManageAccounts } from "@/social/lib/permissions";
import { formatInTz, tzLabel } from "@/social/lib/tz";
import { Button } from "@/social/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/social/components/ui/card";
import { StatusBadge } from "@/social/components/ui/status";
import { PlatformIcon } from "@/social/components/ui/platform-icon";

export const metadata = { title: "Overview" };
const B = "/dashboard/social";

// The home page of Social Posting: what to do next, what's coming up, and
// what needs attention, for the brand picked in the switcher (or all brands).
export default async function OverviewPage() {
  const { user, brand, brands, scopeIds, active } = await pageContext();
  const settings = await getSettings();
  const tz = brand?.timezone ?? settings.defaultTimezone;
  const now = new Date();
  const week = new Date(now.getTime() + 7 * 86400_000);
  const monthAgo = new Date(now.getTime() - 30 * 86400_000);
  const scope = { brandId: { in: scopeIds } };
  const isManager = user.role === "ADMIN" || user.role === "MANAGER";

  const [accounts, needReconnect, scheduledWeek, pending, failed, publishedMonth, upcoming, teamCount, postCount] = await Promise.all([
    prisma.socialAccount.count({ where: { ...scope, platform: { not: "X" } } }),
    prisma.socialAccount.findMany({ where: { ...scope, status: "NEEDS_RECONNECT" }, select: { id: true, name: true, platform: true } }),
    prisma.post.count({ where: { ...scope, status: "SCHEDULED", scheduledAt: { gte: now, lt: week } } }),
    prisma.post.count({ where: { ...scope, status: "PENDING_APPROVAL" } }),
    prisma.post.findMany({ where: { ...scope, status: { in: ["FAILED", "PARTIALLY_PUBLISHED"] } }, orderBy: { updatedAt: "desc" }, take: 5, select: { id: true, text: true, status: true } }),
    prisma.post.count({ where: { ...scope, status: { in: ["PUBLISHED", "PARTIALLY_PUBLISHED"] }, publishedAt: { gte: monthAgo } } }),
    prisma.post.findMany({
      where: { ...scope, status: { in: ["SCHEDULED", "PENDING_APPROVAL"] }, scheduledAt: { gte: now } },
      orderBy: { scheduledAt: "asc" },
      take: 6,
      include: { brand: { select: { name: true, timezone: true } }, targets: { include: { account: { select: { platform: true } } } } },
    }),
    prisma.user.count({ where: { active: true } }),
    prisma.post.count({ where: scope }),
  ]);

  const canConnect = brand ? canManageAccounts(user, brand.id) : false;
  const steps = [
    { done: brands.length > 0, label: "Create a brand for each client", href: `${B}/settings#brands`, show: canCreateBrand(user, settings.managersCanCreateBrands) || brands.length === 0 },
    { done: accounts > 0, label: "Connect the brand's social accounts (or send the client a connect link)", href: `${B}/accounts`, show: isManager },
    { done: teamCount > 1, label: "Add your team (Managers, Editors, Viewers)", href: `${B}/team`, show: isManager },
    { done: postCount > 0, label: "Write your first post", href: `${B}/compose`, show: user.role !== "VIEWER" },
    { done: Boolean(settings.lastCronAt && now.getTime() - settings.lastCronAt.getTime() < 10 * 60_000), label: "Turn on the every-minute scheduler", href: `${B}/settings#scheduler`, show: user.role === "ADMIN" },
  ].filter((s) => s.show);
  const allDone = steps.every((s) => s.done);

  const stats = [
    { label: "Scheduled, next 7 days", value: scheduledWeek, icon: CalendarClock, href: `${B}/calendar?view=week` },
    { label: "Waiting for approval", value: pending, icon: Clock, href: isManager ? `${B}/approvals` : `${B}/posts?status=PENDING_APPROVAL` },
    { label: "Published, last 30 days", value: publishedMonth, icon: Send, href: `${B}/posts?status=PUBLISHED` },
    { label: "Connected accounts", value: accounts, icon: Link2, href: `${B}/accounts` },
  ];

  return (
    <>
      <PageHeader
        title={`Hi ${user.name.split(" ")[0]}`}
        description={active === "all" ? `All brands (${brands.length}) · times in ${tz} (${tzLabel(tz)})` : brand ? `${brand.name} · times in ${tz} (${tzLabel(tz)})` : "Let's get you set up."}
        actions={
          <>
            {user.role !== "VIEWER" && brands.length > 0 && <Button asChild><Link href={`${B}/compose`}><PenSquare /> New post</Link></Button>}
            {canConnect && <Button asChild variant="outline"><Link href={`${B}/accounts`}><Link2 /> Connect accounts</Link></Button>}
          </>
        }
      />

      {!allDone && steps.length > 0 && (
        <Card className="mb-6 border-rose-200">
          <CardHeader><CardTitle>Getting started</CardTitle></CardHeader>
          <CardContent>
            <ol className="space-y-2">
              {steps.map((s, i) => (
                <li key={s.label}>
                  <Link href={s.href} className="flex items-center gap-3 rounded-lg p-2 text-sm hover:bg-accent">
                    {s.done ? <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-label="Done" /> : <Circle className="h-5 w-5 text-muted-foreground" aria-label="To do" />}
                    <span className={s.done ? "text-muted-foreground line-through" : "font-medium"}>{i + 1}. {s.label}</span>
                    {!s.done && <span className="ml-auto text-xs text-primary">Start →</span>}
                  </Link>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="rounded-xl border bg-white p-4 transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <div className="flex items-center justify-between text-xs text-muted-foreground">{s.label}<s.icon className="h-4 w-4" aria-hidden /></div>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{s.value}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle>Coming up</CardTitle><Link href={`${B}/calendar`} className="text-sm text-primary hover:underline">Open calendar</Link></CardHeader>
          <CardContent>
            {upcoming.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nothing scheduled yet.{user.role !== "VIEWER" && brands.length > 0 && <> <Link className="text-primary hover:underline" href={`${B}/compose`}>Write a post</Link>.</>}</p>
            ) : (
              <ul className="divide-y">
                {upcoming.map((p) => (
                  <li key={p.id}>
                    <Link href={`${B}/posts/${p.id}`} className="flex items-center gap-3 py-3 hover:bg-accent/40">
                      <div className="w-24 shrink-0 text-xs">
                        <p className="font-semibold">{formatInTz(p.scheduledAt!, p.brand.timezone, "EEE d MMM")}</p>
                        <p className="text-muted-foreground">{formatInTz(p.scheduledAt!, p.brand.timezone, "HH:mm")} {tzLabel(p.brand.timezone, p.scheduledAt!)}</p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{p.text || "(no text)"}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <StatusBadge status={p.status} />
                          <span className="flex gap-0.5">{Array.from(new Set(p.targets.map((t) => t.account.platform))).map((pl) => <PlatformIcon key={pl} platform={pl} size={14} />)}</span>
                          {active === "all" && <span className="text-xs text-muted-foreground">{p.brand.name}</span>}
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Needs attention</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {needReconnect.length === 0 && failed.length === 0 && !(pending && brand && canApprove(user, brand.id)) && (
              <p className="flex items-center gap-2 text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> All good, nothing needs you right now.</p>
            )}
            {pending > 0 && isManager && (
              <Link href={`${B}/approvals`} className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900 hover:bg-amber-100">
                <Users className="h-4 w-4" /> {pending} post{pending === 1 ? "" : "s"} waiting for approval
              </Link>
            )}
            {needReconnect.map((a) => (
              <Link key={a.id} href={`${B}/accounts`} className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800 hover:bg-red-100">
                <AlertTriangle className="h-4 w-4 shrink-0" /> <PlatformIcon platform={a.platform} size={14} /> {a.name} needs to be reconnected
              </Link>
            ))}
            {failed.map((p) => (
              <Link key={p.id} href={`${B}/posts/${p.id}`} className="flex items-center gap-2 rounded-lg border p-3 hover:bg-accent">
                <StatusBadge status={p.status} /> <span className="truncate">{p.text || "(no text)"}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
