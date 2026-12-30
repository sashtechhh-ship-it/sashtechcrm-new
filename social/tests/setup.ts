import { loadEnv } from "../prisma/load-env";

loadEnv();
// Point the module at the test database (if any) BEFORE any test imports Prisma.
if (process.env.TEST_DATABASE_URL) {
  const u = new URL(process.env.TEST_DATABASE_URL);
  u.searchParams.set("schema", "social");
  process.env.SOCIAL_DATABASE_URL = u.toString();
} else {
  delete process.env.SOCIAL_DATABASE_URL;
}
process.env.SOCIAL_TOKEN_ENCRYPTION_KEY ||= "a".repeat(64);
process.env.SOCIAL_SESSION_SECRET ||= "test-session-secret";
process.env.NEXT_PUBLIC_SUPABASE_URL ||= "https://example.supabase.co";
process.env.SOCIAL_PUBLISH_MIN_GAP_SECONDS = "0";
