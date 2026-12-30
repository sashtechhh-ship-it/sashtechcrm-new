import { z } from "zod";
import { isValidTimezone } from "../tz";

// Server-side validation for every input. Never trust the browser.

export const id = z.string().min(1).max(64);
export const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(200);
export const personName = z.string().trim().min(1, "Name is required.").max(100);
export const password = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(200)
  .refine((p) => /[A-Za-z]/.test(p) && /[0-9]/.test(p), "Password must contain letters and numbers.");
export const role = z.enum(["ADMIN", "MANAGER", "EDITOR", "VIEWER"]);
export const platform = z.enum(["FACEBOOK", "INSTAGRAM", "LINKEDIN", "PINTEREST"]);
export const timezone = z.string().refine(isValidTimezone, "Unknown timezone.");
export const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time.");

export const postInput = z.object({
  id: id.optional(),
  brandId: id,
  accountIds: z.array(id).max(50),
  text: z.string().max(70000),
  platformText: z.partialRecord(platform, z.string().max(70000)).default({}),
  mediaIds: z.array(id).max(20),
  firstComment: z.string().max(5000).optional().nullable(),
  scheduledLocal: localDateTime.optional().nullable().or(z.literal("")),
  intent: z.enum(["draft", "submit", "schedule", "now", "queue"]),
});
export type PostInput = z.infer<typeof postInput>;
