import { beforeEach, describe, expect, it } from "vitest";
import { hashToken } from "@/social/lib/invites";
import { hasDb, makeFixture, resetDb } from "./db-helpers";

describe("connect links", () => {
  it("stores only a hash of the secret", () => {
    expect(hashToken("abc")).toHaveLength(64);
    expect(hashToken("abc")).not.toContain("abc");
  });
});

describe.skipIf(!hasDb)("connect links (database)", async () => {
  const { prisma } = await import("@/social/lib/db");
  const { createInvite, findActiveInvite } = await import("@/social/lib/invites");
  beforeEach(resetDb);

  it("works until it expires or is cancelled", async () => {
    const { user, brand } = await makeFixture(0);
    const { invite, token } = await createInvite(brand.id, user.id, "for Sarah");
    expect((await findActiveInvite(token))?.brandId).toBe(brand.id);
    expect(await findActiveInvite(token + "x")).toBeNull();
    expect(await findActiveInvite("../../etc")).toBeNull();
    await prisma.connectInvite.update({ where: { id: invite.id }, data: { revokedAt: new Date() } });
    expect(await findActiveInvite(token)).toBeNull();
    const second = await createInvite(brand.id, user.id, null, 1);
    await prisma.connectInvite.update({ where: { id: second.invite.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await findActiveInvite(second.token)).toBeNull();
  });

  it("stops working when the brand is archived", async () => {
    const { user, brand } = await makeFixture(0);
    const { token } = await createInvite(brand.id, user.id);
    await prisma.brand.update({ where: { id: brand.id }, data: { archived: true } });
    expect(await findActiveInvite(token)).toBeNull();
  });
});

describe.skipIf(!hasDb)("automatic database upgrade", async () => {
  const { ensureSchema } = await import("@/social/lib/schema-upgrade");
  it("is safe to run when already up to date", async () => {
    await expect(ensureSchema()).resolves.toBeUndefined();
  });
});
