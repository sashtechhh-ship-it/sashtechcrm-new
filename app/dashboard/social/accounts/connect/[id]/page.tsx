import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/social/lib/db";
import { requirePageUser } from "@/social/lib/session";
import { decryptJson } from "@/social/lib/crypto";
import type { ConnectResult } from "@/social/lib/platforms/types";
import { Alert, PageHeader } from "@/social/components/ui/card";
import { Button } from "@/social/components/ui/button";
import { ConnectPicker } from "@/social/components/accounts/connect-picker";

export const metadata = { title: "Choose accounts" };

// After OAuth, show the Pages/accounts the platform returned and let the user
// tick which ones belong to this brand. Tokens never reach the browser.
export default async function ConnectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageUser();
  const pending = await prisma.pendingConnection.findUnique({ where: { id } });
  if (!pending || pending.userId !== user.id) notFound();
  const brand = await prisma.brand.findUnique({ where: { id: pending.brandId } });
  const result = decryptJson<ConnectResult>(pending.payloadEnc);
  return (
    <>
      <PageHeader title="Choose accounts to connect" description={`Brand: ${brand?.name ?? ""}`} />
      {result.notice && <Alert tone="warning" className="mb-4">{result.notice}</Alert>}
      {result.candidates.length > 0 ? (
        <ConnectPicker pendingId={pending.id} candidates={result.candidates.map((c) => ({ externalId: c.externalId, name: c.name, avatarUrl: c.avatarUrl ?? null, platform: c.platform, accountType: c.accountType }))} />
      ) : (
        <Button asChild variant="outline"><Link href="/dashboard/social/accounts">Back to accounts</Link></Button>
      )}
    </>
  );
}
