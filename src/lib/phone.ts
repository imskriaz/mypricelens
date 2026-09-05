import { db } from "./db";

/** International numbers only: never guess a user's country from the page. */
export function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string" || !/^\+[0-9\s().-]+$/.test(value.trim())) return null;
  const normalized = value.trim().replace(/[\s().-]/g, "");
  return /^\+[1-9][0-9]{7,14}$/.test(normalized) ? normalized : null;
}

export async function findPhoneUser(phone: string) {
  // Legacy formatted contact numbers remain usable, but ambiguous ownership
  // must never silently select the first account.
  const matches = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "User" WHERE regexp_replace(phone, '[[:space:]().-]', '', 'g') = ${phone} LIMIT 2`;
  return matches.length === 1 ? db.user.findUnique({ where: { id: matches[0].id } }) : null;
}
