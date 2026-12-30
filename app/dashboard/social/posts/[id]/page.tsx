import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { prisma } from "@/social/lib/db";
import { mediaUrl } from "@/social/lib/storage";
import { requirePageUser } from "@/social/lib/session";
import { canApprove, canDeletePost, canEditPostWithBrand, canRetryPost, canViewBrand, canCreatePost } from "@/social/lib/permissions";
import { formatInTz, tzLabel } from "@/social/lib/tz";
import { effectiveText, RULES, type PlatformKey } from "@/social/lib/platforms/rules";
import { Alert, Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/social/components/ui/card";
import { StatusBadge, TARGET_STATUS } from "@/social/components/ui/status";
import { AccountAvatar } from "@/social/components/ui/platform-icon";
import { MediaThumb } from "@/social/components/composer/media-picker";
import { PostActions, RetryButton } from "@/social/components/posts/post-actions";
import { ApprovalControls } from "@/social/components/posts/approval-controls";
import { AutoRefresh } from "@/social/components/posts/auto-refresh";

export const metadata = { title: "Post" };

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageUser();
  const post = await prisma.post.findUnique({
    where: { id },
    include: {
      brand: true,
      author: { select: { name: true } },
      approver: { select: { name: true } },
      media: { include: { media: true }, orderBy: { position: "asc" } },
      targets: { include: { account: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!post || !canViewBrand(user, post.brandId)) notFound();
  const tz = post.brand.timezone;
  const overrides = (post.platformText ?? {}) as Record<string, string>;
  const retryable = canRetryPost(user, post, post.brand) && ["FAILED", "PARTIALLY_PUBLISHED"].includes(post.status);
  const anySimulated = post.targets.some((t) => t.simulated);

  return (
    <>
      {["SCHEDULED", "PUBLISHING"].includes(post.status) && <AutoRefresh seconds={post.status === "PUBLISHING" ? 5 : 30} />}
      <PageHeader
        title="Post details"
        description={<><Link className="hover:underline" href="/dashboard/social/posts">Posts</Link> · {post.brand.name}</>}
        actions={
          <PostActions
            postId={post.id}
            status={post.status}
            canEdit={canEditPostWithBrand(user, post, post.brand)}
            canDelete={canDeletePost(user, post)}
            canDuplicate={canCreatePost(user, post.brandId)}
            canFix={retryable || (post.status === "FAILED" && canEditPostWithBrand(user, post, post.brand))}
          />
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {post.status === "REJECTED" && post.rejectionComment && <Alert tone="error"><strong>Rejected:</strong> {post.rejectionComment}</Alert>}
          {post.status === "PENDING_APPROVAL" && canApprove(user, post.brandId) && (
            <ApprovalControls postId={post.id} hasProposedTime={!!post.scheduledAt && post.scheduledAt > new Date()} tz={tz} tzLabel={tzLabel(tz)} />
          )}
          <Card>
            <CardHeader><CardTitle>Content</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="whitespace-pre-wrap break-words text-sm">{post.text || <span className="text-muted-foreground">(no text)</span>}</p>
              {Object.entries(overrides).filter(([, v]) => v?.trim()).map(([p, v]) => (
                <div key={p} className="rounded-md border bg-muted/40 p-3">
                  <p className="mb-1 text-xs font-medium text-muted-foreground">{RULES[p as PlatformKey]?.label ?? p} version</p>
                  <p className="whitespace-pre-wrap break-words text-sm">{v}</p>
                </div>
              ))}
              {post.media.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {post.media.map(({ media: m }) => <MediaThumb key={m.id} m={{ kind: m.kind, url: mediaUrl(m.storageKey), name: m.originalName }} className="aspect-square w-full rounded-md border" />)}
                </div>
              )}
              {post.firstComment && <p className="text-sm"><span className="font-medium">First comment:</span> {post.firstComment}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Accounts</CardTitle></CardHeader>
            <CardContent>
              {post.targets.length === 0 && <p className="text-sm text-muted-foreground">No accounts selected yet.</p>}
              <ul className="divide-y">
                {post.targets.map((t) => {
                  const s = TARGET_STATUS[t.status];
                  return (
                    <li key={t.id} className="flex flex-wrap items-start gap-3 py-3">
                      <AccountAvatar name={t.account.name} avatarUrl={t.account.avatarUrl} platform={t.account.platform} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{t.account.name}</p>
                        <p className={`text-xs font-medium ${s.className}`}>
                          {["DRAFT", "PENDING_APPROVAL", "REJECTED"].includes(post.status) && t.status === "WAITING" ? "Not scheduled yet" : s.label}
                          {t.status === "PUBLISHED" && t.simulated && " (simulated)"}
                          {t.attempts > 1 && ` · ${t.attempts} attempts`}
                          {t.publishedAt && ` · ${formatInTz(t.publishedAt, tz)} ${tzLabel(tz, t.publishedAt)}`}
                        </p>
                        {t.errorMessage && <p className="mt-1 text-xs text-red-700">{t.errorMessage}</p>}
                        {t.firstCommentError && <p className="mt-1 text-xs text-amber-700">First comment not posted: {t.firstCommentError}</p>}
                        <p className="mt-1 text-xs text-muted-foreground">
                          {effectiveText(t.account.platform as PlatformKey, post.text, overrides) !== post.text && "Uses a custom text version. "}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {t.permalink && <a href={t.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">View <ExternalLink className="h-3 w-3" /></a>}
                        {retryable && t.status === "FAILED" && <RetryButton postId={post.id} targetIds={[t.id]} label="Retry" />}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {retryable && post.targets.filter((t) => t.status === "FAILED").length > 1 && <RetryButton postId={post.id} label="Retry all failed" />}
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader><CardTitle>Status</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <StatusBadge status={post.status} simulated={anySimulated} />
            <dl className="space-y-2">
              <div><dt className="text-xs text-muted-foreground">Brand</dt><dd>{post.brand.name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Author</dt><dd>{post.author?.name ?? "deleted user"}</dd></div>
              {post.scheduledAt && (
                <div>
                  <dt className="text-xs text-muted-foreground">{["DRAFT", "PENDING_APPROVAL"].includes(post.status) ? "Proposed time" : "Scheduled for"}</dt>
                  <dd>{formatInTz(post.scheduledAt, tz)} <span className="text-muted-foreground">{tz} ({tzLabel(tz, post.scheduledAt)})</span></dd>
                </div>
              )}
              {post.publishedAt && <div><dt className="text-xs text-muted-foreground">Published</dt><dd>{formatInTz(post.publishedAt, tz)} <span className="text-muted-foreground">{tzLabel(tz, post.publishedAt)}</span></dd></div>}
              {post.approver && <div><dt className="text-xs text-muted-foreground">Approved by</dt><dd>{post.approver.name}</dd></div>}
              <div><dt className="text-xs text-muted-foreground">Last change</dt><dd>{formatInTz(post.updatedAt, tz)} {tzLabel(tz, post.updatedAt)}</dd></div>
            </dl>
            {["PUBLISHED", "PARTIALLY_PUBLISHED"].includes(post.status) && (
              <p className="text-xs text-muted-foreground">Deleting a published post here only removes it from this tool. It stays live on the platforms.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
