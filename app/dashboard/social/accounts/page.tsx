import { prisma } from "@/social/lib/db";
import { pageContext } from "@/social/lib/page-context";
import { canManageAccounts } from "@/social/lib/permissions";
import { adapters } from "@/social/lib/platforms";
import { env } from "@/social/lib/env";
import { tzLabel } from "@/social/lib/tz";
import { Alert, EmptyState, PageHeader } from "@/social/components/ui/card";
import { AccountsManager } from "@/social/components/accounts/accounts-manager";

export const metadata = { title: "Accounts" };

const ERRORS: Record<string, string> = {
  state: "The connection link expired or was opened in another browser. Please click Connect again.",
  cancelled: "The connection was cancelled on the platform's screen. Nothing was connected.",
  forbidden: "Only Admins and this brand's Managers can connect accounts.",
  not_configured: "This platform needs its one-time app setup first (see social/docs/SETUP-PLATFORMS.md).",
  platform: "The platform refused the connection. Check that your app keys and redirect URL match SETUP-PLATFORMS.md, then try again.",
  unknown: "Something went wrong while connecting. Please try again.",
  unknown_platform: "Unknown platform.",
};

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ error?: string; connected?: string }> }) {
  const sp = await searchParams;
  const { user, brand } = await pageContext();
  if (!brand) return (<><PageHeader title="Social accounts" /><EmptyState title="Choose a brand">Pick a single brand in the brand switcher (top right) to manage its accounts.</EmptyState></>);
  const manage = canManageAccounts(user, brand.id);
  const [accounts, invites] = await Promise.all([
    prisma.socialAccount.findMany({
      where: { brandId: brand.id, platform: { not: "X" } },
      include: { slots: { orderBy: [{ dayOfWeek: "asc" }, { time: "asc" }] } },
      orderBy: [{ platform: "asc" }, { name: "asc" }],
    }),
    manage
      ? prisma.connectInvite.findMany({ where: { brandId: brand.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
  ]);
  return (
    <>
      <PageHeader title={`${brand.name}: social accounts`} description={`Connect this brand's Facebook, Instagram, LinkedIn and Pinterest. Queue times use ${brand.timezone} (${tzLabel(brand.timezone)}).`} />
      {sp.error && <Alert tone="error" className="mb-4">{ERRORS[sp.error] ?? ERRORS.unknown}</Alert>}
      {sp.connected && <Alert tone="success" className="mb-4">Account connected.</Alert>}
      <AccountsManager
        brandId={brand.id}
        brandName={brand.name}
        canManage={manage}
        dryRun={env.publishMode === "dry-run"}
        configured={Object.fromEntries(Object.entries(adapters).map(([k, a]) => [k, a.isConfigured()]))}
        linkedinOrg={env.linkedinOrgEnabled}
        invites={invites.map((i) => ({ id: i.id, note: i.note, expiresAt: i.expiresAt.toISOString(), useCount: i.useCount, lastUsedAt: i.lastUsedAt?.toISOString() ?? null }))}
        accounts={accounts.map((a) => ({
          id: a.id,
          platform: a.platform,
          accountType: a.accountType,
          name: a.name,
          avatarUrl: a.avatarUrl,
          status: a.status,
          simulated: a.simulated,
          lastError: a.lastError,
          tokenExpiresAt: a.tokenExpiresAt?.toISOString() ?? null,
          mode: (a.meta as Record<string, unknown>)?.app === "organization" ? "organization" : null,
          slots: a.slots.map((s) => ({ id: s.id, dayOfWeek: s.dayOfWeek, time: s.time })),
        }))}
      />
    </>
  );
}
