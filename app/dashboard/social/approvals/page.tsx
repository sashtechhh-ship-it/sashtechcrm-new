import Link from "next/link";
import { CheckCircle2, Pencil } from "lucide-react";
import { prisma } from "@/social/lib/db";
import { mediaUrl } from "@/social/lib/storage";
import { pageContext } from "@/social/lib/page-context";
import { canApprove } from "@/social/lib/permissions";
import { formatInTz, tzLabel } from "@/social/lib/tz";
import { Button } from "@/social/components/ui/button";
import { Card, CardContent, EmptyState, PageHeader } from "@/social/components/ui/card";
import { AccountAvatar } from "@/social/components/ui/platform-icon";
import { MediaThumb } from "@/social/components/composer/media-picker";
import { ApprovalControls } from "@/social/components/posts/approval-controls";

export const metadata = { title: "Approvals" };

export default async function ApprovalsPage() {
  const { user, brands } = await pageContext();
  const managed = brands.filter((b) => canApprove(user, b.id)).map((b) => b.id);
  if (managed.length === 0) {
    return (<><PageHeader title="Approvals" /><EmptyState title="Nothing for you here">Only Managers and Admins approve posts.</EmptyState></>);
  }
  const posts = await prisma.post.findMany({
    where: { status: "PENDING_APPROVAL", brandId: { in: managed } },
    include: { brand: true, author: { select: { name: true } }, targets: { include: { account: true } }, media: { include: { media: true }, orderBy: { position: "asc" } } },
    orderBy: { updatedAt: "asc" },
  });
  return (
    <>
      <PageHeader title="Needs approval" description="Approve to schedule a post, or reject it with a comment for the author." />
      {posts.length === 0 ? (
        <EmptyState icon={<CheckCircle2 />} title="All caught up">No posts are waiting for approval.</EmptyState>
      ) : (
        <div className="space-y-4">
          {posts.map((p) => (
            <Card key={p.id}>
              <CardContent className="grid gap-4 pt-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{p.brand.name}</span> · by {p.author?.name ?? "deleted user"}
                    {p.scheduledAt && <> · proposed {formatInTz(p.scheduledAt, p.brand.timezone)} {tzLabel(p.brand.timezone, p.scheduledAt)}</>}
                  </div>
                  <p className="line-clamp-6 whitespace-pre-wrap break-words text-sm">{p.text || "(no text)"}</p>
                  {p.media.length > 0 && (
                    <div className="flex gap-2">
                      {p.media.slice(0, 4).map(({ media: m }) => <MediaThumb key={m.id} m={{ kind: m.kind, url: mediaUrl(m.storageKey), name: m.originalName }} className="h-16 w-16 rounded border" />)}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {p.targets.map((t) => <span key={t.id} className="flex items-center gap-1.5 text-xs"><AccountAvatar name={t.account.name} avatarUrl={t.account.avatarUrl} platform={t.account.platform} size={20} />{t.account.name}</span>)}
                  </div>
                  <div className="flex gap-2">
                    <Button asChild size="sm" variant="outline"><Link href={`/dashboard/social/compose?id=${p.id}`}><Pencil /> Edit before approving</Link></Button>
                    <Button asChild size="sm" variant="ghost"><Link href={`/dashboard/social/posts/${p.id}`}>Details</Link></Button>
                  </div>
                </div>
                <div className="rounded-md border bg-muted/30 p-4">
                  <ApprovalControls compact postId={p.id} hasProposedTime={!!p.scheduledAt && p.scheduledAt > new Date()} tz={p.brand.timezone} tzLabel={tzLabel(p.brand.timezone)} />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
