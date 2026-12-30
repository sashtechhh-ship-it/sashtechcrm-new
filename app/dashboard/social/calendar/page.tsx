import Link from "next/link";
import { PenSquare } from "lucide-react";
import { prisma } from "@/social/lib/db";
import { pageContext } from "@/social/lib/page-context";
import { getSettings } from "@/social/lib/settings";
import { calendarRange, type CalendarView } from "@/social/lib/calendar-range";
import { canEditPostWithBrand } from "@/social/lib/permissions";
import { tzLabel } from "@/social/lib/tz";
import { Button } from "@/social/components/ui/button";
import { EmptyState, PageHeader } from "@/social/components/ui/card";
import { CalendarBoard, type CalendarPost } from "@/social/components/calendar/calendar-board";

export const metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user, brand, brands, scopeIds, active } = await pageContext();
  if (scopeIds.length === 0) {
    return (
      <>
        <PageHeader title="Calendar" />
        <EmptyState title="No brands yet" action={user.role === "ADMIN" ? <Button asChild><Link href="/dashboard/social/settings#brands">Create a brand</Link></Button> : undefined}>
          {user.role === "ADMIN" ? "Create your first brand to start planning posts." : "You haven't been added to a brand yet. Ask an Admin or Manager."}
        </EmptyState>
      </>
    );
  }
  const settings = await getSettings();
  const tz = brand?.timezone ?? settings.defaultTimezone;
  const view: CalendarView = sp.view === "week" || sp.view === "day" ? sp.view : "month";
  const range = calendarRange(view, sp.date, tz);

  const posts = await prisma.post.findMany({
    where: {
      brandId: { in: scopeIds },
      OR: [
        { status: { in: ["PUBLISHED", "PARTIALLY_PUBLISHED"] }, publishedAt: { gte: range.fromUtc, lt: range.toUtc } },
        { status: { notIn: ["PUBLISHED", "PARTIALLY_PUBLISHED"] }, scheduledAt: { gte: range.fromUtc, lt: range.toUtc } },
      ],
    },
    include: { brand: true, targets: { include: { account: { select: { platform: true } } } } },
    orderBy: { scheduledAt: "asc" },
    take: 1000,
  });

  const items: CalendarPost[] = posts.map((p) => {
    const at = (["PUBLISHED", "PARTIALLY_PUBLISHED"].includes(p.status) ? p.publishedAt : p.scheduledAt) ?? p.createdAt;
    return {
      id: p.id,
      text: p.text,
      status: p.status,
      at: at.toISOString(),
      brandName: p.brand.name,
      brandTz: p.brand.timezone,
      platforms: Array.from(new Set(p.targets.map((t) => t.account.platform))),
      simulated: p.targets.some((t) => t.status === "PUBLISHED") && p.targets.filter((t) => t.status === "PUBLISHED").every((t) => t.simulated),
      canMove: ["DRAFT", "PENDING_APPROVAL", "SCHEDULED", "REJECTED"].includes(p.status) && canEditPostWithBrand(user, p, p.brand),
    };
  });

  return (
    <>
      <PageHeader
        title="Calendar"
        description={
          <>
            {active === "all" ? `All brands (${brands.length})` : brand?.name} · Times shown in {tz} ({tzLabel(tz)})
          </>
        }
        actions={
          user.role !== "VIEWER" && (
            <Button asChild>
              <Link href="/dashboard/social/compose"><PenSquare /> New post</Link>
            </Button>
          )
        }
      />
      <CalendarBoard view={view} range={{ days: range.days, title: range.title, today: range.today, anchor: range.anchor, prev: range.prev, next: range.next }} tz={tz} posts={items} showBrand={active === "all"} />
    </>
  );
}
