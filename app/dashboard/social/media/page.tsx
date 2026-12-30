import { prisma } from "@/social/lib/db";
import { mediaUrl } from "@/social/lib/storage";
import { pageContext } from "@/social/lib/page-context";
import { canDeleteMedia, canUploadMedia } from "@/social/lib/permissions";
import { EmptyState, PageHeader } from "@/social/components/ui/card";
import { MediaLibrary } from "@/social/components/media/media-library";

export const metadata = { title: "Media" };

export default async function MediaPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const { user, brand } = await pageContext();
  if (!brand) return (<><PageHeader title="Media library" /><EmptyState title="Choose a brand">Pick a single brand in the top bar to see its media library.</EmptyState></>);
  const items = await prisma.mediaAsset.findMany({
    where: { brandId: brand.id, ...(q ? { originalName: { contains: q.slice(0, 100), mode: "insensitive" as const } } : {}) },
    include: { uploadedBy: { select: { name: true } }, posts: { include: { post: { select: { id: true, text: true, status: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  return (
    <>
      <PageHeader title="Media library" description={`Images and videos uploaded for ${brand.name}. Reuse them in new posts from the composer.`} />
      <MediaLibrary
        brandId={brand.id}
        q={q ?? ""}
        canUpload={canUploadMedia(user, brand.id)}
        items={items.map((m) => ({
          id: m.id,
          name: m.originalName,
          kind: m.kind,
          url: mediaUrl(m.storageKey),
          sizeBytes: m.sizeBytes,
          width: m.width,
          height: m.height,
          durationSec: m.durationSec,
          uploadedBy: m.uploadedBy?.name ?? "—",
          createdAt: m.createdAt.toISOString(),
          canDelete: canDeleteMedia(user, m.brandId, m.uploadedById),
          usedIn: m.posts.map((p) => ({ id: p.post.id, text: p.post.text.slice(0, 60) || "(no text)", status: p.post.status })),
        }))}
      />
    </>
  );
}
