import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/social/lib/db";
import { getSettings } from "@/social/lib/settings";
import { env } from "@/social/lib/env";
import { DEFAULT_DATA_DELETION, DEFAULT_PRIVACY, DEFAULT_TERMS } from "@/social/lib/legal-defaults";

export const dynamic = "force-dynamic";

const PAGES = {
  privacy: { field: "privacyPolicy", title: "Privacy Policy" },
  terms: { field: "termsOfService", title: "Terms of Service" },
  "data-deletion": { field: "dataDeletion", title: "Data Deletion Instructions" },
} as const;

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  return { title: PAGES[page as keyof typeof PAGES]?.title ?? "Not found" };
}

/**
 * Renders the admin-written text safely: it's split into headings, lists and
 * paragraphs and rendered as plain React text (no HTML), so it can't inject scripts.
 */
function renderText(text: string) {
  const blocks = text.split(/\n{2,}/);
  return blocks.map((block, i) => {
    const lines = block.split("\n").filter((l) => l.trim());
    if (lines.length === 1 && lines[0].startsWith("# ")) return <h2 key={i} className="mt-8 text-lg font-semibold">{lines[0].slice(2)}</h2>;
    if (lines.every((l) => /^(- |\d+\. )/.test(l))) {
      const ordered = /^\d+\. /.test(lines[0]);
      const items = lines.map((l, j) => <li key={j}>{l.replace(/^(- |\d+\. )/, "")}</li>);
      return ordered ? <ol key={i} className="ml-5 mt-3 list-decimal space-y-1">{items}</ol> : <ul key={i} className="ml-5 mt-3 list-disc space-y-1">{items}</ul>;
    }
    return lines.map((l, j) => (l.startsWith("# ") ? <h2 key={`${i}-${j}`} className="mt-8 text-lg font-semibold">{l.slice(2)}</h2> : <p key={`${i}-${j}`} className="mt-3 leading-relaxed">{l}</p>));
  });
}

export default async function LegalPage({ params, searchParams }: { params: Promise<{ page: string }>; searchParams: Promise<{ code?: string }> }) {
  const { page } = await params;
  const { code } = await searchParams;
  const def = PAGES[page as keyof typeof PAGES];
  if (!def) notFound();
  // Works even before the database is set up (shows the default drafts).
  const s = env.databaseConfigured
    ? await getSettings().catch(() => null)
    : null;
  const settings = s ?? { appName: "Social Posting", privacyPolicy: DEFAULT_PRIVACY, termsOfService: DEFAULT_TERMS, dataDeletion: DEFAULT_DATA_DELETION };
  const contact = env.contactEmail;
  const text = settings[def.field].replaceAll("{APP_NAME}", settings.appName).replaceAll("{CONTACT_EMAIL}", contact);
  const deletion = page === "data-deletion" && code && s ? await prisma.deletionRequest.findUnique({ where: { confirmationCode: code.slice(0, 64) } }) : null;

  return (
    <main className="mx-auto max-w-2xl px-4 py-12 text-[15px]">
      <p className="text-sm text-muted-foreground">{settings.appName}</p>
      {page === "data-deletion" && code && (
        <div className="mb-6 mt-4 rounded-md border bg-card p-4 text-sm" role="status">
          {deletion
            ? `Deletion request ${deletion.confirmationCode} was completed on ${deletion.createdAt.toUTCString()}. ${deletion.deletedAccounts} connected account(s) were deleted.`
            : "We couldn't find a deletion request with that code."}
        </div>
      )}
      <article>{renderText(text)}</article>
      <footer className="mt-12 border-t pt-4 text-xs text-muted-foreground">
        <Link href="/social-legal/privacy" className="hover:underline">Privacy</Link> · <Link href="/social-legal/terms" className="hover:underline">Terms</Link> · <Link href="/social-legal/data-deletion" className="hover:underline">Data deletion</Link> · <Link href="/dashboard/social" className="hover:underline">Open the tool</Link>
      </footer>
    </main>
  );
}
