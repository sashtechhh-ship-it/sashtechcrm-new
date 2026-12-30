// LOCAL TESTING ONLY: fills an empty Social Posting database with demo data
// (two brands, one user per role, simulated accounts, sample posts).
// Don't run this against your real Supabase database.
// Usage:  SOCIAL_DATABASE_URL="postgresql://...?schema=social" npx tsx social/prisma/seed.ts
import { loadEnv } from "./load-env";
loadEnv();

import { PrismaClient } from "@prisma/client";
import { encrypt } from "../lib/crypto";

const prisma = new PrismaClient();

async function main() {
  if ((await prisma.user.count()) > 0) {
    console.log("Users already exist, so demo data was NOT added (nothing changed).");
    return;
  }
  await prisma.appSettings.upsert({ where: { id: 1 }, create: { id: 1, appName: "Social Posting", defaultTimezone: "Europe/London" }, update: {} });
  const coffee = await prisma.brand.create({ data: { name: "Demo Coffee Co", timezone: "Europe/London" } });
  const studio = await prisma.brand.create({ data: { name: "Northwind Studio", timezone: "America/New_York", editorsCanPublish: true } });

  // Emails must match CRM logins for people to get in (CRM admins are added automatically).
  const mk = (email: string, name: string, role: "ADMIN" | "MANAGER" | "EDITOR" | "VIEWER", brandIds: string[]) =>
    prisma.user.create({ data: { email, name, role, brands: { create: brandIds.map((brandId) => ({ brandId })) } } });
  const manager = await mk("manager@demo.test", "Morgan Manager", "MANAGER", [coffee.id]);
  const editor = await mk("editor@demo.test", "Eden Editor", "EDITOR", [coffee.id, studio.id]);
  await mk("viewer@demo.test", "Vic Viewer", "VIEWER", [coffee.id]);

  const acc = (brandId: string, platform: "FACEBOOK" | "INSTAGRAM" | "LINKEDIN" | "PINTEREST", accountType: string, name: string) =>
    prisma.socialAccount.create({
      data: { brandId, platform, accountType, name, externalId: `sim-${platform}-${brandId.slice(-4)}`, simulated: true, accessTokenEnc: encrypt("simulated-token"), meta: { simulated: true } },
    });
  const fb = await acc(coffee.id, "FACEBOOK", "PAGE", "Demo Coffee Co");
  const ig = await acc(coffee.id, "INSTAGRAM", "BUSINESS", "@democoffee");
  const li = await acc(coffee.id, "LINKEDIN", "PROFILE", "Morgan Manager");
  const pin = await acc(coffee.id, "PINTEREST", "BOARD", "Coffee recipes");
  await acc(studio.id, "PINTEREST", "BOARD", "Northwind moodboard");
  for (const a of [fb, ig, li, pin]) {
    for (const [dayOfWeek, time] of [[1, "09:00"], [3, "13:00"], [5, "17:30"]] as const) await prisma.postingSlot.create({ data: { accountId: a.id, dayOfWeek, time } });
  }

  const day = 86400_000;
  const now = Date.now();
  const post = (status: "DRAFT" | "PENDING_APPROVAL" | "SCHEDULED" | "PUBLISHED", text: string, authorId: string, accounts: string[], at?: Date) =>
    prisma.post.create({
      data: {
        brandId: coffee.id,
        authorId,
        status,
        text,
        scheduledAt: at,
        publishedAt: status === "PUBLISHED" ? at : null,
        targets: { create: accounts.map((accountId) => ({ accountId, status: status === "PUBLISHED" ? "PUBLISHED" : "WAITING", simulated: status === "PUBLISHED", publishedAt: status === "PUBLISHED" ? at : null })) },
      },
    });
  await post("PUBLISHED", "Fresh beans just landed ☕ Come taste our new Ethiopian roast!", editor.id, [fb.id, ig.id, pin.id], new Date(now - 2 * day));
  await post("SCHEDULED", "Weekend special: buy one latte, get a pastry free. #coffee", manager.id, [fb.id, li.id, pin.id], new Date(now + 2 * day));
  await post("PENDING_APPROVAL", "We're hiring a part-time barista! Send us a message.", editor.id, [fb.id, li.id], new Date(now + 3 * day));
  await post("DRAFT", "Idea: behind-the-scenes video of our roasting process.", editor.id, [ig.id]);
  console.log("Demo data ready.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
