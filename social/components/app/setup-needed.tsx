// Shown instead of the tool until its database is configured, so the CRM
// never shows an error page for this tab.
export function SetupNeeded({ reason }: { reason: "env" | "tables" | "connection" }) {
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-6 py-12 text-sm">
      <h2 className="text-lg font-semibold">Social Posting needs a one-time setup</h2>
      {reason === "env" && (
        <p>
          The database connection isn&apos;t configured yet. In your hosting settings (environment variables), add{" "}
          <code className="rounded bg-muted px-1">SOCIAL_DATABASE_URL</code> and redeploy.
        </p>
      )}
      {reason === "tables" && (
        <p>
          The database is connected, but the Social Posting tables don&apos;t exist yet. In <strong>Supabase → SQL Editor</strong>, run the file{" "}
          <code className="rounded bg-muted px-1">supabase/migrations/20261104_social_posting.sql</code>, then reload this page.
        </p>
      )}
      {reason === "connection" && (
        <p>
          The database can&apos;t be reached. Check that <code className="rounded bg-muted px-1">SOCIAL_DATABASE_URL</code> in your hosting settings is correct (password, and the
          &quot;Transaction pooler&quot; address), then redeploy.
        </p>
      )}
      <p className="text-muted-foreground">
        Step-by-step instructions are in <code className="rounded bg-muted px-1">social/docs/SETUP-IN-CRM.md</code> in the repository. The rest of the CRM is not affected.
      </p>
    </div>
  );
}
