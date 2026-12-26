// The area of a listing: one of the list agreed with the client (plan-locations.ts), the same in the CRM, on the website, in the search and for
// the WhatsApp agent. A name that is not in it is never added on the way: the person is told, and picks one (or "Other").
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { areas } from "@/db/schema";

import { guessArea } from "./agent-web";

export const listedAreas = () => db.select({ id: areas.id, nameEn: areas.nameEn, nameAr: areas.nameAr, lat: areas.lat, lng: areas.lng }).from(areas).where(eq(areas.active, true));
/** The area of the list these words name, or null. */
export async function areaInList(text: string): Promise<{ id: number; nameEn: string; nameAr: string } | null> {
  const list = await listedAreas(), t = text.trim();
  return list.find((a) => a.nameAr === t || a.nameEn.toLowerCase() === t.toLowerCase()) ?? guessArea(t, list.filter((a) => a.nameEn !== "Other"));
}
/** "ايش المناطق اللي عندكم؟", "where in Muscat?": they ask for the areas themselves, not for a property in one. */
export const asksAreas = (t: string) => t.length < 120 && /(?:[اأإ]يش|شو|وش|ما|[اأ]ي|كم|كل|وين)\s*(?:هي\s*|عندكم\s*)?(?:ال)?(?:مناطق|منطق[ةه]\s*(?:في مسقط|تغط|عندكم)|[اأ]ماكن)|(?:المناطق|مناطق|مناطقكم|مناطق مسقط)\s*(?:اللي|المتوفر|الموجود|عندكم|تغط|ايش|في مسقط)|تغطون\s*(?:كل|[اأ]ي|مسقط|وين)|وين\s*(?:بالضبط\s*)?(?:في|ب)\s*مسقط|\b(?:which|what|list of|all the) (?:areas?|locations?|places|parts of muscat)\b|\bareas? (?:do )?you (?:have|cover|serve)|\bwhere(?: exactly)? in muscat\b/iu.test(t);
/** All of them by name, where we have something now, and one question. */
export function areasSay(all: { nameEn: string; nameAr: string }[], have: string[], lang: "ar" | "en"): string {
  const ar = lang === "ar", names = all.filter((a) => a.nameEn !== "Other").map((a) => (ar ? a.nameAr : a.nameEn)).sort((a, b) => a.localeCompare(b, lang)), now = [...new Set(have)].filter((n) => names.includes(n)), sep = ar ? "، " : ", ";
  return ar ? `نغطي مسقط كلها 🌷 وهذي مناطقنا:\n${names.join(sep)}${now.length ? `\n\nوالحين عندنا عقارات متوفرة في: ${now.join(sep)}` : ""}\n\nأي منطقة تناسبك؟`
    : `We cover all of Muscat 🌷 These are our areas:\n${names.join(sep)}${now.length ? `\n\nRight now we have properties in: ${now.join(sep)}` : ""}\n\nWhich area suits you?`;
}
/** What the admin is told when it is not. */
export const notInList = (text: string) => `the area "${text}" is not in the agreed list of areas, so nothing was changed. Say so, and ask which area of the list it belongs to; if none, "أخرى" (Other).`;
