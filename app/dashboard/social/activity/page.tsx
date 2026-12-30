import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/social/lib/db";
import { requirePageUser } from "@/social/lib/session";
import { getSettings } from "@/social/lib/settings";
import { formatInTz, tzLabel } from "@/social/lib/tz";
import { Button } from "@/social/components/ui/button";
import { EmptyState, PageHeader } from "@/social/components/ui/card";
import { Input, Select } from "@/social/components/ui/input";

export const metadata = { title: "Activity" };
const PAGE = 50;
const ACTIONS = [
  ["user.login", "Logins"], ["post.created", "Post created"], ["post.edited", "Post edited"], ["post.approved", "Post approved"],
  ["post.rejected", "Post rejected"], ["post.published", "Post published"], ["post.failed", "Post failed"], ["post.deleted", "Post deleted"],
  ["account.connected", "Account connected"], ["account.disconnected", "Account disconnected"], ["account.needs_reconnect", "Account needs reconnect"],
  ["user.created", "User created"], ["user.role_changed", "Role changed"], ["user.deactivated", "User deactivated"],
];

// Read-only log. Admins see everything; Managers see events of their brands.
export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requirePageUser();
  if (user.role !== "ADMIN" && user.role !== "MANAGER") return (<><PageHeader title="Activity" /><EmptyState title="No access">Only Admins and Managers can see the activity log.</EmptyState></>);
  const settings = await getSettings();
  const tz = settings.defaultTimezone;
  const brands = await prisma.brand.findMany({ where: user.role === "ADMIN" ? {} : { id: { in: user.brandIds } }, orderBy: { name: "asc" } });
  const where: Prisma.ActivityLogWhereInput = user.role === "ADMIN" ? {} : { brandId: { in: user.brandIds } };
  if (sp.brand && brands.some((b) => b.id === sp.brand)) where.brandId = sp.brand;
  if (sp.action) where.action = sp.action;
  if (sp.user) where.userId = sp.user;
  if (sp.q) where.summary = { contains: sp.q.slice(0, 100), mode: "insensitive" };
  if (sp.from || sp.to) where.createdAt = { ...(sp.from ? { gte: new Date(sp.from) } : {}), ...(sp.to ? { lt: new Date(new Date(sp.to).getTime() + 86400_000) } : {}) };
  const page = Math.max(1, Number(sp.page) || 1);
  const [rows, total, people] = await Promise.all([
    prisma.activityLog.findMany({ where, include: { user: { select: { name: true } }, brand: { select: { name: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
    prisma.activityLog.count({ where }),
    prisma.user.findMany({ where: user.role === "ADMIN" ? {} : { brands: { some: { brandId: { in: user.brandIds } } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const link = (p: number) => `/dashboard/social/activity?${new URLSearchParams({ ...(Object.fromEntries(Object.entries(sp).filter(([, v]) => v)) as Record<string, string>), page: String(p) })}`;

  return (
    <>
      <PageHeader title="Activity log" description={`Who did what, and when. Times in ${tz} (${tzLabel(tz)}).`} />
      <form className="mb-4 grid gap-2 rounded-lg border bg-card p-3 sm:grid-cols-3 lg:grid-cols-6" role="search">
        <Input name="q" defaultValue={sp.q} placeholder="Search" aria-label="Search" />
        <Select name="brand" defaultValue={sp.brand ?? ""} aria-label="Brand"><option value="">All brands</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
        <Select name="action" defaultValue={sp.action ?? ""} aria-label="Action"><option value="">All actions</option>{ACTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select name="user" defaultValue={sp.user ?? ""} aria-label="Person"><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        <Input type="date" name="from" defaultValue={sp.from} aria-label="From" />
        <Input type="date" name="to" defaultValue={sp.to} aria-label="To" />
        <div className="flex gap-2 sm:col-span-3 lg:col-span-6"><Button size="sm" type="submit">Filter</Button><Button asChild size="sm" variant="ghost"><Link href="/dashboard/social/activity">Clear</Link></Button></div>
      </form>
      {rows.length === 0 ? <EmptyState title="No activity found" /> : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="p-3 font-medium">When</th><th className="p-3 font-medium">Who</th><th className="p-3 font-medium">Brand</th><th className="p-3 font-medium">What happened</th></tr></thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap p-3 text-xs text-muted-foreground">{formatInTz(r.createdAt, tz, "d MMM yyyy, HH:mm")}</td>
                  <td className="p-3">{r.user?.name ?? <span className="text-muted-foreground">System</span>}</td>
                  <td className="p-3 text-xs">{r.brand?.name ?? "—"}</td>
                  <td className="p-3">{r.targetType === "post" && r.targetId && !r.action.endsWith("deleted") ? <Link href={`/dashboard/social/posts/${r.targetId}`} className="hover:underline">{r.summary}</Link> : r.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-center gap-2" aria-label="Pagination">
          {page > 1 && <Button asChild variant="outline" size="sm"><Link href={link(page - 1)}>Previous</Link></Button>}
          <span className="text-sm text-muted-foreground">Page {page} of {pages}</span>
          {page < pages && <Button asChild variant="outline" size="sm"><Link href={link(page + 1)}>Next</Link></Button>}
        </nav>
      )}
    </>
  );
}
