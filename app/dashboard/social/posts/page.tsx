import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { PenSquare, Search } from "lucide-react";
import { prisma } from "@/social/lib/db";
import { mediaUrl } from "@/social/lib/storage";
import { pageContext } from "@/social/lib/page-context";
import { getSettings } from "@/social/lib/settings";
import { formatInTz, localInputToUtc, tzLabel } from "@/social/lib/tz";
import { Button } from "@/social/components/ui/button";
import { EmptyState, PageHeader } from "@/social/components/ui/card";
import { Input, Select } from "@/social/components/ui/input";
import { StatusBadge, POST_STATUS } from "@/social/components/ui/status";
import { PlatformIcon } from "@/social/components/ui/platform-icon";

export const metadata = { title: "Posts" };
const PAGE_SIZE = 25;

export default async function PostsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user, brands, scopeIds, brand } = await pageContext();
  const settings = await getSettings();
  const tz = brand?.timezone ?? settings.defaultTimezone;
  const page = Math.max(1, Number(sp.page) || 1);

  // Filters arrive as normal URL parameters, so a filtered list can be bookmarked.
  const brandFilter = sp.brand && scopeIds.includes(sp.brand) ? [sp.brand] : scopeIds;
  const where: Prisma.PostWhereInput = { brandId: { in: brandFilter } };
  if (sp.status && sp.status in POST_STATUS) where.status = sp.status as Prisma.PostWhereInput["status"];
  if (sp.platform && ["FACEBOOK", "INSTAGRAM", "LINKEDIN", "PINTEREST"].includes(sp.platform)) {
    where.targets = { some: { account: { platform: sp.platform as "PINTEREST" } } };
  }
  if (sp.author) where.authorId = sp.author;
  if (sp.q) where.text = { contains: sp.q.slice(0, 200), mode: "insensitive" };
  const dateRange: Prisma.DateTimeFilter = {};
  try {
    if (sp.from) dateRange.gte = localInputToUtc(`${sp.from}T00:00`, tz);
    if (sp.to) dateRange.lt = new Date(localInputToUtc(`${sp.to}T00:00`, tz).getTime() + 86400_000);
  } catch {
    /* ignore malformed dates */
  }
  if (dateRange.gte || dateRange.lt) where.OR = [{ scheduledAt: dateRange }, { publishedAt: dateRange }];

  const [total, posts, authors] = await Promise.all([
    prisma.post.count({ where }),
    prisma.post.findMany({
      where,
      include: { brand: true, author: { select: { name: true } }, targets: { include: { account: { select: { platform: true } } } }, media: { take: 1, include: { media: true } } },
      orderBy: [{ updatedAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.user.findMany({ where: { posts: { some: { brandId: { in: scopeIds } } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (p: number) => {
    const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    u.set("page", String(p));
    return `/dashboard/social/posts?${u}`;
  };

  return (
    <>
      <PageHeader
        title="Posts"
        description={`${total} post${total === 1 ? "" : "s"} · times in ${tz} (${tzLabel(tz)})`}
        actions={user.role !== "VIEWER" && <Button asChild><Link href="/dashboard/social/compose"><PenSquare /> New post</Link></Button>}
      />
      <form className="mb-4 grid gap-2 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-7" role="search">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input name="q" defaultValue={sp.q} placeholder="Search text" className="pl-8" aria-label="Search text" />
        </div>
        {scopeIds.length > 1 && (
          <Select name="brand" defaultValue={sp.brand ?? ""} aria-label="Brand">
            <option value="">All brands</option>
            {brands.filter((b) => scopeIds.includes(b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        )}
        <Select name="platform" defaultValue={sp.platform ?? ""} aria-label="Platform">
          <option value="">All platforms</option>
          <option value="FACEBOOK">Facebook</option>
          <option value="INSTAGRAM">Instagram</option>
          <option value="LINKEDIN">LinkedIn</option>
          <option value="PINTEREST">Pinterest</option>
        </Select>
        <Select name="status" defaultValue={sp.status ?? ""} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(POST_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        <Select name="author" defaultValue={sp.author ?? ""} aria-label="Author">
          <option value="">All authors</option>
          {authors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
        <Input type="date" name="from" defaultValue={sp.from} aria-label="From date" />
        <Input type="date" name="to" defaultValue={sp.to} aria-label="To date" />
        <div className="flex gap-2 lg:col-span-7">
          <Button type="submit" size="sm">Apply filters</Button>
          <Button asChild variant="ghost" size="sm"><Link href="/dashboard/social/posts">Clear</Link></Button>
        </div>
      </form>

      {posts.length === 0 ? (
        <EmptyState title="No posts found" action={user.role !== "VIEWER" ? <Button asChild><Link href="/dashboard/social/compose">Write a post</Link></Button> : undefined}>
          Try different filters, or create a new post.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <ul className="divide-y">
            {posts.map((p) => {
              const m = p.media[0]?.media;
              const at = p.publishedAt ?? p.scheduledAt;
              return (
                <li key={p.id}>
                  <Link href={`/dashboard/social/posts/${p.id}`} className="flex items-start gap-3 p-3 hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none">
                    {m ? (
                      m.kind === "IMAGE" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mediaUrl(m.storageKey)} alt="" className="h-14 w-14 shrink-0 rounded object-cover" />
                      ) : (
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded bg-slate-800 text-[10px] text-white">VIDEO</span>
                      )
                    ) : (
                      <span className="h-14 w-14 shrink-0 rounded bg-muted" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm">{p.text || <span className="text-muted-foreground">(no text)</span>}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <StatusBadge status={p.status} simulated={p.targets.some((t) => t.simulated)} />
                        <span className="flex gap-0.5">{Array.from(new Set(p.targets.map((t) => t.account.platform))).map((pl) => <PlatformIcon key={pl} platform={pl} size={14} />)}</span>
                        {scopeIds.length > 1 && <span>{p.brand.name}</span>}
                        <span>by {p.author?.name ?? "deleted user"}</span>
                        {at && <span>{p.publishedAt ? "Published" : "For"} {formatInTz(at, p.brand.timezone)} ({tzLabel(p.brand.timezone, at)})</span>}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-center gap-2" aria-label="Pagination">
          <Button asChild variant="outline" size="sm" className={page <= 1 ? "pointer-events-none opacity-50" : ""}><Link href={qs(page - 1)}>Previous</Link></Button>
          <span className="text-sm text-muted-foreground">Page {page} of {pages}</span>
          <Button asChild variant="outline" size="sm" className={page >= pages ? "pointer-events-none opacity-50" : ""}><Link href={qs(page + 1)}>Next</Link></Button>
        </nav>
      )}
    </>
  );
}
