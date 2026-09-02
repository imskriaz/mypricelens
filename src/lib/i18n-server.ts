// Server-only language resolver — reads the lang cookie. Kept separate from
// @/lib/i18n so client components can import the dictionaries safely.
import { cookies } from "next/headers";
import { DEFAULT_LANG, LANG_COOKIE, isLang, type Lang } from "./i18n";

export async function getLang(): Promise<Lang> {
  try {
    const jar = await cookies();
    const v = jar.get(LANG_COOKIE)?.value;
    return isLang(v) ? v : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}
