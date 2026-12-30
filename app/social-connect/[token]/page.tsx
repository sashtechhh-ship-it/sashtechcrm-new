import { prisma } from "@/social/lib/db";
import { env } from "@/social/lib/env";
import { adapters } from "@/social/lib/platforms";
import { decryptJson } from "@/social/lib/crypto";
import { ensureSchema } from "@/social/lib/schema-upgrade";
import { findActiveInvite } from "@/social/lib/invites";
import { getSettings } from "@/social/lib/settings";
import { displayUrl } from "@/social/lib/storage";
import type { ConnectResult } from "@/social/lib/platforms/types";
import { PlatformIcon } from "@/social/components/ui/platform-icon";
import { ClientPicker } from "./client-picker";
import "@/social/components/app/social.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connect your social accounts", robots: { index: false, follow: false } };

const ERRORS: Record<string, string> = {
  expired: "This link has expired or was cancelled. Please ask your agency for a new one.",
  state: "That took a bit too long. Please click Connect again.",
  cancelled: "The connection was cancelled. Nothing was connected. You can try again below.",
  platform: "The platform didn't accept the connection. Please try again, and make sure you approve all the permissions it asks for.",
  not_configured: "This platform isn't available yet. Please tell your agency.",
  unknown: "Something went wrong. Please try again.",
};

// Public page a client opens from a "connect link". No CRM login needed: the
// link itself is the permission, and it only ever connects to ONE brand.
export default async function ClientConnectPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const shell = (children: React.ReactNode) => (
    <main className="social-root flex min-h-screen items-start justify-center bg-[hsl(220_20%_97%)] px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border bg-white p-8 shadow-sm">{children}</div>
    </main>
  );
  if (!env.databaseConfigured) return shell(<p className="text-sm">This page isn&apos;t available yet.</p>);
  await ensureSchema();
  const invite = await findActiveInvite(token);
  if (!invite) return shell(<><h1 className="text-xl font-semibold">Link expired</h1><p className="mt-2 text-sm text-muted-foreground">{ERRORS.expired}</p></>);
  const settings = await getSettings();

  let pending: { id: string; result: ConnectResult } | null = null;
  if (sp.pending) {
    const p = await prisma.pendingConnection.findUnique({ where: { id: sp.pending } });
    if (p && p.inviteId === invite.id) pending = { id: p.id, result: decryptJson<ConnectResult>(p.payloadEnc) };
  }
  const options = [
    { platform: "FACEBOOK", label: "Facebook & Instagram", hint: "Your Facebook Pages and the Instagram Business accounts linked to them", ok: adapters.FACEBOOK.isConfigured() },
    { platform: "LINKEDIN", label: "LinkedIn profile", hint: "Your personal LinkedIn profile", ok: adapters.LINKEDIN.isConfigured() },
    ...(env.linkedinOrgEnabled ? [{ platform: "LINKEDIN", mode: "organization", label: "LinkedIn company page", hint: "Company pages where you are an admin", ok: adapters.LINKEDIN.isConfigured() }] : []),
    { platform: "PINTEREST", label: "Pinterest", hint: "Choose the boards to post to", ok: adapters.PINTEREST.isConfigured() },
  ].filter((o) => o.ok);

  return shell(
    <>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{settings.appName}</p>
      <div className="mt-2 flex items-center gap-3">
        {invite.brand.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={displayUrl(invite.brand.logoUrl) ?? ""} alt="" className="h-10 w-10 rounded-lg object-cover" />
        )}
        <h1 className="text-xl font-semibold">Connect {invite.brand.name}&apos;s social accounts</h1>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Your agency will use this to schedule and publish posts for {invite.brand.name}. You log in on the platform&apos;s own page. We never see your password, and you can remove access at any time.
      </p>

      {sp.error && <div role="alert" className="mt-5 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{ERRORS[sp.error] ?? ERRORS.unknown}</div>}
      {(sp.connected || sp.done) && (
        <div role="status" className="mt-5 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          ✓ Connected{sp.done ? ` ${sp.done} account(s)` : ""}. Thank you! You can connect another platform below, or close this page.
        </div>
      )}

      {pending ? (
        <div className="mt-6">
          {pending.result.notice && <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{pending.result.notice}</div>}
          <ClientPicker
            token={token}
            pendingId={pending.id}
            candidates={pending.result.candidates.map((c) => ({ externalId: c.externalId, name: c.name, avatarUrl: c.avatarUrl ?? null, platform: c.platform }))}
          />
        </div>
      ) : options.length === 0 ? (
        <p className="mt-6 text-sm">Your agency hasn&apos;t finished setting up connections yet. Please check back later.</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {options.map((o) => (
            <li key={o.label}>
              <a
                href={`/api/social/oauth/${o.platform.toLowerCase()}/start?invite=${encodeURIComponent(token)}${"mode" in o && o.mode ? `&mode=${o.mode}` : ""}`}
                className="flex items-center gap-4 rounded-xl border p-4 transition hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {o.platform === "FACEBOOK" ? (
                  <span className="flex -space-x-1"><PlatformIcon platform="FACEBOOK" size={30} /><PlatformIcon platform="INSTAGRAM" size={30} /></span>
                ) : (
                  <PlatformIcon platform={o.platform} size={30} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">Connect {o.label}</span>
                  <span className="block text-xs text-muted-foreground">{o.hint}</span>
                </span>
                <span aria-hidden className="text-muted-foreground">→</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-8 text-xs text-muted-foreground">
        This link works until {invite.expiresAt.toUTCString().slice(0, 16)}. <a className="underline" href="/social-legal/privacy">Privacy policy</a>
      </p>
    </>,
  );
}
