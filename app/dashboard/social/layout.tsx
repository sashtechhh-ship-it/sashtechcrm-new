import { Suspense } from "react";
import { prisma } from "@/social/lib/db";
import { env } from "@/social/lib/env";
import { getActiveBrandId, getCurrentUser, getVisibleBrands } from "@/social/lib/session";
import { getSettings } from "@/social/lib/settings";
import { tickIfStale } from "@/social/lib/publishing/scheduler";
import { ensureSchema } from "@/social/lib/schema-upgrade";
import { displayUrl } from "@/social/lib/storage";
import { SocialShell } from "@/social/components/app/shell";
import { SsoBridge } from "@/social/components/app/sso-bridge";
import { SetupNeeded } from "@/social/components/app/setup-needed";
import { SocialSkeleton } from "@/social/components/app/skeleton";
import "@/social/components/app/social.css";

export const dynamic = "force-dynamic";
// "Publish now" runs right after the response; give it time to finish.
export const maxDuration = 60;

// Every Social Posting page goes through here. It sits inside the CRM's own
// dashboard (sidebar, top bar, CRM login and two-factor check).
//
// Speed: the frame is sent to the browser immediately (skeleton), and the data
// streams in as soon as it's ready. All lookups run in parallel and are shared
// with the page, because each database trip is slow when the database is far
// from the web server.
export default function SocialLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="social-root social-frame">
      <Suspense fallback={<SocialSkeleton />}>
        <SocialFrame>{children}</SocialFrame>
      </Suspense>
    </div>
  );
}

async function SocialFrame({ children }: { children: React.ReactNode }) {
  if (!env.databaseConfigured) return <SetupNeeded reason="env" />;

  let settings: Awaited<ReturnType<typeof getSettings>>;
  let user: Awaited<ReturnType<typeof getCurrentUser>>;
  try {
    await ensureSchema(); // applies database updates automatically (no manual SQL); cached per server
    [settings, user] = await Promise.all([getSettings(), getCurrentUser()]);
  } catch (e) {
    const missingTables = String((e as { code?: string })?.code) === "P2021" || /does not exist/i.test(String(e));
    console.error("[social] database check failed:", e);
    return <SetupNeeded reason={missingTables ? "tables" : "connection"} />;
  }
  if (!user) return <SsoBridge />;

  tickIfStale(settings.lastTickAt);
  const managed = user.role === "ADMIN" ? null : user.role === "MANAGER" ? user.brandIds : [];
  const [brands, activeBrandId, pendingApprovals] = await Promise.all([
    getVisibleBrands(user.id, user.role, user.brandIds),
    getActiveBrandId(user),
    managed && managed.length === 0
      ? Promise.resolve(0)
      : prisma.post.count({ where: { status: "PENDING_APPROVAL", ...(managed ? { brandId: { in: managed } } : { brand: { archived: false } }) } }),
  ]);

  return (
    <SocialShell
      appName={settings.appName}
      user={{ name: user.name, role: user.role, crmUserId: user.crmUserId }}
      brands={brands.map((b) => ({ id: b.id, name: b.name, logoUrl: displayUrl(b.logoUrl), timezone: b.timezone }))}
      activeBrandId={activeBrandId}
      pendingApprovals={pendingApprovals}
      dryRun={env.publishMode === "dry-run"}
    >
      {children}
    </SocialShell>
  );
}
