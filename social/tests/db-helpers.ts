import { prisma } from "@/social/lib/db";
import { encrypt } from "@/social/lib/crypto";

export const hasDb = Boolean(process.env.TEST_DATABASE_URL);

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    `TRUNCATE social."ConnectInvite",social."PostTarget",social."PostMedia",social."Post",social."PostingSlot",social."SocialAccount",social."MediaAsset",social."BrandMember",social."Notification",social."ActivityLog",social."Brand",social."User" CASCADE`,
  );
}

/** A brand with N simulated accounts and one author. */
export async function makeFixture(accountCount = 1) {
  const user = await prisma.user.create({ data: { email: `u${Date.now()}${Math.random()}@t.test`, name: "Tester", role: "MANAGER" } });
  const brand = await prisma.brand.create({ data: { name: "Test brand", timezone: "UTC", members: { create: { userId: user.id } } } });
  const accounts = [];
  for (let i = 0; i < accountCount; i++) {
    accounts.push(
      await prisma.socialAccount.create({
        data: { brandId: brand.id, platform: (["FACEBOOK", "PINTEREST", "LINKEDIN", "INSTAGRAM"] as const)[i % 4], accountType: "PAGE", externalId: `ext-${i}-${Math.random()}`, name: `Acc ${i}`, simulated: true, accessTokenEnc: encrypt("t") },
      }),
    );
  }
  return { user, brand, accounts };
}

export async function scheduledPost(brandId: string, authorId: string, accountIds: string[], at = new Date(Date.now() - 1000)) {
  return prisma.post.create({
    data: { brandId, authorId, status: "SCHEDULED", text: "hello", scheduledAt: at, targets: { create: accountIds.map((accountId) => ({ accountId })) } },
  });
}
