import { PrismaClient } from "@prisma/client";

/**
 * The Supabase address as pasted, plus the settings this module always needs:
 * - schema=social: our tables live in their own "social" schema
 * - pgbouncer=true: required by Supabase's transaction pooler (otherwise
 *   you get "prepared statement" errors)
 * - connection_limit=10: lets independent queries run at the same time
 *   (with 1, every query waits for the previous one: slow when the database
 *   is far away)
 * Adding them here means a plain copy-pasted address just works.
 */
export function socialDatabaseUrl(raw = process.env.SOCIAL_DATABASE_URL ?? ""): string {
  const value = raw.trim().replace(/^["']|["']$/g, "");
  if (!value) return value;
  try {
    const u = new URL(value);
    if (!u.searchParams.has("schema")) u.searchParams.set("schema", "social");
    if (u.port === "6543" || u.hostname.includes("pooler.supabase.com")) {
      if (!u.searchParams.has("pgbouncer")) u.searchParams.set("pgbouncer", "true");
      const limit = u.searchParams.get("connection_limit");
      if (!limit || limit === "1") u.searchParams.set("connection_limit", "10");
    }
    return u.toString();
  } catch {
    return value; // let Prisma report the problem
  }
}

// One shared database client. In development Next.js reloads modules often,
// so we keep the client on globalThis to avoid opening many connections.
const g = globalThis as unknown as { prisma?: PrismaClient };

function create() {
  const url = socialDatabaseUrl();
  return new PrismaClient({
    log: ["error"],
    // Generous time limits: with the database far away, a transaction of a few
    // statements can take a couple of seconds (Prisma's default limit is 5 s).
    transactionOptions: { maxWait: 15_000, timeout: 30_000 },
    ...(url ? { datasources: { db: { url } } } : {}),
  });
}

export const prisma = g.prisma ?? create();
if (process.env.NODE_ENV !== "production") g.prisma = prisma;
