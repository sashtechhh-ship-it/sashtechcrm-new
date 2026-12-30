import { execSync } from "node:child_process";
import { loadEnv } from "../prisma/load-env";

// Database tests run against TEST_DATABASE_URL: a separate, THROWAWAY database
// (never the real one). Its "social" schema is recreated from the same SQL
// file you run in Supabase. Without TEST_DATABASE_URL those tests are skipped.
export default function setup() {
  loadEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    console.log("\n[tests] TEST_DATABASE_URL not set: database tests (locking, retries) will be skipped.\n");
    return;
  }
  execSync(`npx prisma db execute --url "${url}" --stdin`, { input: "drop schema if exists social cascade;", stdio: ["pipe", "ignore", "inherit"] });
  for (const f of ["20261104_social_posting.sql", "20261105_social_posting_v2.sql"]) {
    execSync(`npx prisma db execute --url "${url}" --file supabase/migrations/${f}`, { stdio: ["ignore", "ignore", "inherit"] });
  }
}
