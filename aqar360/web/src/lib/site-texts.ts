// The website's own words (headings, buttons, short texts). They live in the code; what an admin changes, by WhatsApp or in the CRM, is
// kept in one setting and laid over them, so every page shows the new words at once and "original" always puts the first ones back.
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { settings } from "@/db/schema";
import { type Dictionary, getDictionary } from "@/i18n/dictionaries";

import type { Locale } from "./config";

export const SITE_TEXT_KEY = "siteTexts";
export type SiteTexts = Partial<Record<Locale, Record<string, string>>>;

/** Every text of a dictionary by its path ("site.home.title"), lists by number. */
function flat(value: unknown, path = "", out: Record<string, string> = {}) {
  if (typeof value === "string") out[path] = value;
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) flat(v, path ? `${path}.${k}` : k, out);
  return out;
}
const ORIGINAL: Partial<Record<Locale, Record<string, string>>> = {};
const original = (lang: Locale) => (ORIGINAL[lang] ??= flat(getDictionary(lang)));
/** The text as it stands in the code. */
export const textAt = (lang: Locale, path: string) => original(lang)[path] ?? "";

export async function savedTexts(): Promise<SiteTexts> {
  const [row] = await db.select().from(settings).where(eq(settings.key, SITE_TEXT_KEY));
  return (row?.value ?? {}) as SiteTexts;
}
/** The dictionary as customers read it now, uncached: for the agent, which must say what the website says. */
export const dictionaryNow = async (lang: Locale) => withTexts(lang, (await savedTexts())[lang]);
/** All texts of the website as customers read them now. (Values that are codes, the same in both languages, are not texts.) */
export async function allTexts() {
  const mine = await savedTexts();
  return Object.keys(original("ar")).filter((p) => /[\u0600-\u06FF]/.test(textAt("ar", p))).map((path) => ({ path, ar: mine.ar?.[path] ?? textAt("ar", path), en: mine.en?.[path] ?? textAt("en", path), changed: !!(mine.ar?.[path] ?? mine.en?.[path]) }));
}
/** The dictionary with these texts laid over it; paths that no longer exist are left out. */
export function withTexts(lang: Locale, texts: Record<string, string> | undefined): Dictionary {
  const base = getDictionary(lang), use = Object.entries(texts ?? {}).filter(([p, v]) => v && p in original(lang));
  if (!use.length) return base;
  const copy = structuredClone(base) as unknown as Record<string, unknown>;
  for (const [path, v] of use) {
    const steps = path.split("."), last = steps.pop()!;
    const at = steps.reduce((o, k) => o[k] as Record<string, unknown>, copy);
    at[last] = v;
  }
  return copy as unknown as Dictionary;
}
