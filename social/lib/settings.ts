import { requestCache as cache } from "./request-cache";
import { prisma } from "./db";
import { DEFAULT_DATA_DELETION, DEFAULT_PRIVACY, DEFAULT_TERMS } from "./legal-defaults";

/**
 * App-wide settings row. Cached for the duration of one page request, and
 * only READ (the row is created once, the very first time), because every
 * database round trip costs time when the database is far from the server.
 */
export const getSettings = cache(async () => {
  const s = (await prisma.appSettings.findUnique({ where: { id: 1 } })) ?? (await prisma.appSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} }));
  return {
    ...s,
    privacyPolicy: s.privacyPolicy || DEFAULT_PRIVACY,
    termsOfService: s.termsOfService || DEFAULT_TERMS,
    dataDeletion: s.dataDeletion || DEFAULT_DATA_DELETION,
  };
});
