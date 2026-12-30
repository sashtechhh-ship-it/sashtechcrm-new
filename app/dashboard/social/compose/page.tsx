import Link from "next/link";
import { prisma } from "@/social/lib/db";
import { mediaUrl } from "@/social/lib/storage";
import { pageContext } from "@/social/lib/page-context";
import { canCreatePost, canEditPostWithBrand, canPublishDirectly, canApprove } from "@/social/lib/permissions";
import { utcToLocalInput, tzLabel } from "@/social/lib/tz";
import { Alert, EmptyState, PageHeader } from "@/social/components/ui/card";
import { Button } from "@/social/components/ui/button";
import { Composer, type ComposerBrand, type ComposerPost } from "@/social/components/composer/composer";

export const metadata = { title: "Compose" };

export default async function ComposePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user, brands, brand: activeBrand } = await pageContext();
  const usable = brands.filter((b) => canCreatePost(user, b.id));
  if (usable.length === 0) {
    return (
      <>
        <PageHeader title="Compose" />
        <EmptyState title="You can't create posts">{user.role === "VIEWER" ? "Viewers have read-only access." : "You aren't assigned to any brand yet."}</EmptyState>
      </>
    );
  }

  let existing: ComposerPost | null = null;
  let rejection: string | null = null;
  if (sp.id) {
    const p = await prisma.post.findUnique({
      where: { id: sp.id },
      include: { brand: true, targets: true, media: { include: { media: true }, orderBy: { position: "asc" } } },
    });
    if (!p || !usable.some((b) => b.id === p.brandId) || !canEditPostWithBrand(user, p, p.brand)) {
      return (
        <>
          <PageHeader title="Edit post" />
          <EmptyState title="This post can't be edited" action={p ? <Button asChild variant="outline"><Link href={`/dashboard/social/posts/${p.id}`}>View post</Link></Button> : undefined}>
            It may already be published or publishing, or you don't have permission to edit it.
          </EmptyState>
        </>
      );
    }
    rejection = p.status === "REJECTED" ? p.rejectionComment : null;
    existing = {
      id: p.id,
      status: p.status,
      brandId: p.brandId,
      accountIds: p.targets.map((t) => t.accountId),
      text: p.text,
      platformText: (p.platformText ?? {}) as Record<string, string>,
      firstComment: p.firstComment ?? "",
      scheduledLocal: p.scheduledAt ? utcToLocalInput(p.scheduledAt, p.brand.timezone) : "",
      media: p.media.map(({ media: m }) => ({
        id: m.id, name: m.originalName, kind: m.kind, mimeType: m.mimeType, sizeBytes: m.sizeBytes,
        width: m.width, height: m.height, durationSec: m.durationSec, url: mediaUrl(m.storageKey),
      })),
    };
  }

  const accounts = await prisma.socialAccount.findMany({ where: { brandId: { in: usable.map((b) => b.id) } }, orderBy: [{ platform: "asc" }, { name: "asc" }] });
  const composerBrands: ComposerBrand[] = usable.map((b) => ({
    id: b.id,
    name: b.name,
    timezone: b.timezone,
    tzLabel: tzLabel(b.timezone),
    canPublishDirectly: canPublishDirectly(user, b),
    canApprove: canApprove(user, b.id),
    accounts: accounts
      .filter((a) => a.brandId === b.id)
      .map((a) => ({ id: a.id, name: a.name, platform: a.platform, avatarUrl: a.avatarUrl, status: a.status, simulated: a.simulated })),
  }));
  const initialBrandId = existing?.brandId ?? (sp.brandId && usable.some((b) => b.id === sp.brandId) ? sp.brandId : activeBrand && usable.some((b) => b.id === activeBrand.id) ? activeBrand.id : usable[0].id);

  return (
    <>
      <PageHeader title={existing ? "Edit post" : "Compose"} description="Write once, adjust per platform, then schedule, publish or send for approval." />
      {rejection && <Alert tone="error" className="mb-4"><strong>Rejected:</strong> {rejection}{"\n"}Make the changes and submit it again.</Alert>}
      <Composer brands={composerBrands} initialBrandId={initialBrandId} post={existing} />
    </>
  );
}
