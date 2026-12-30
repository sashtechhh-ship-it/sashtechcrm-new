import { prisma } from "@/social/lib/db";
import { pageContext } from "@/social/lib/page-context";
import { getSettings } from "@/social/lib/settings";
import { env } from "@/social/lib/env";
import { canCreateBrand, canEditAppSettings, canManageBrand } from "@/social/lib/permissions";
import { COMMON_TIMEZONES, formatInTz } from "@/social/lib/tz";
import { getCronSecret } from "@/social/lib/publishing/scheduler";
import { displayUrl } from "@/social/lib/storage";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from "@/social/components/ui/card";
import { BrandSettingsForm, BrandsList, AppSettingsForm, LegalForm } from "@/social/components/settings/settings-forms";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { user, brand } = await pageContext();
  const settings = await getSettings();
  const isAdmin = canEditAppSettings(user);
  const allBrands = await prisma.brand.findMany({
    where: isAdmin ? {} : { id: { in: user.brandIds } },
    orderBy: [{ archived: "asc" }, { name: "asc" }],
    include: { _count: { select: { accounts: true, posts: true } } },
  });
  const zones = Array.from(new Set([settings.defaultTimezone, ...(brand ? [brand.timezone] : []), ...COMMON_TIMEZONES]));

  return (
    <>
      <PageHeader title="Settings" description="Your name, password and two-factor login are managed in the CRM itself." />
      <div className="space-y-6">
        {brand && (
          <Card>
            <CardHeader><CardTitle>Brand: {brand.name}</CardTitle><CardDescription>Timezone, approval rule and logo for this brand.</CardDescription></CardHeader>
            <CardContent>
              <BrandSettingsForm
                brand={{ id: brand.id, name: brand.name, timezone: brand.timezone, editorsCanPublish: brand.editorsCanPublish, logoUrl: brand.logoUrl, logoPreview: displayUrl(brand.logoUrl) }}
                zones={zones}
                canEdit={canManageBrand(user, brand.id)}
              />
            </CardContent>
          </Card>
        )}

        {(isAdmin || user.role === "MANAGER") && (
          <Card id="brands">
            <CardHeader><CardTitle>Brands</CardTitle><CardDescription>Each brand (client) has its own accounts, posts and media.</CardDescription></CardHeader>
            <CardContent>
              <BrandsList
                canCreate={canCreateBrand(user, settings.managersCanCreateBrands)}
                defaultTimezone={settings.defaultTimezone}
                zones={zones}
                brands={allBrands.map((b) => ({ id: b.id, name: b.name, archived: b.archived, timezone: b.timezone, accounts: b._count.accounts, posts: b._count.posts, canManage: canManageBrand(user, b.id) }))}
              />
            </CardContent>
          </Card>
        )}

        {isAdmin && (
          <>
            <Card id="scheduler">
              <CardHeader>
                <CardTitle>Scheduler</CardTitle>
                <CardDescription>
                  {settings.lastCronAt && Date.now() - settings.lastCronAt.getTime() < 10 * 60_000
                    ? `✓ Working: the Supabase cron job last ran ${formatInTz(settings.lastCronAt, settings.defaultTimezone, "HH:mm")} (${settings.defaultTimezone}).`
                    : "✗ Not set up yet: the Supabase cron job hasn't run in the last 10 minutes."}
                  {" "}Scheduled posts go out when the scheduler runs. Vercel can&apos;t run a timer by itself, so a free Supabase cron job wakes it up every minute.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p><strong>One-time setup:</strong> open <strong>Supabase → SQL Editor → New query</strong>, paste this, and click <strong>Run</strong>. (Keep it private: it contains this tool&apos;s scheduler key.)</p>
                <pre className="max-w-full overflow-x-auto whitespace-pre rounded-md border bg-muted/40 p-3 font-mono text-xs">{cronSql(env.appUrl, await getCronSecret(settings.cronSecret))}</pre>
                <p className="text-muted-foreground">Until then, posts are still published whenever someone has the Social Posting tab open, and right after “Publish now”.</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>App settings</CardTitle></CardHeader>
              <CardContent>
                <AppSettingsForm settings={{ appName: settings.appName, defaultTimezone: settings.defaultTimezone, managersCanCreateBrands: settings.managersCanCreateBrands }} zones={zones} />
              </CardContent>
            </Card>
            <Card id="legal">
              <CardHeader>
                <CardTitle>Legal pages</CardTitle>
                <CardDescription>Public pages the platforms ask for during app setup. Paste these URLs into your Meta, LinkedIn and X app settings.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-1 rounded-md border bg-muted/30 p-3 font-mono text-xs">
                  <li>Privacy Policy: {env.appUrl}/social-legal/privacy</li>
                  <li>Terms of Service: {env.appUrl}/social-legal/terms</li>
                  <li>Data Deletion Instructions: {env.appUrl}/social-legal/data-deletion</li>
                  <li>Meta Data Deletion Callback: {env.appUrl}/api/social/meta/data-deletion</li>
                </ul>
                <LegalForm initial={{ privacyPolicy: settings.privacyPolicy, termsOfService: settings.termsOfService, dataDeletion: settings.dataDeletion }} />
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </>
  );
}

function cronSql(appUrl: string, secret: string) {
  return `create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('social-posting-tick') where exists (select 1 from cron.job where jobname = 'social-posting-tick');
select cron.schedule('social-posting-tick', '* * * * *', $$
  select net.http_post(
    url := '${appUrl}/api/social/cron',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer ${secret}"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);`;
}
