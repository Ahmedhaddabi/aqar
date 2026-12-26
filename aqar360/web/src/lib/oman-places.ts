// Where an ad on another site is: every wilayat of Oman plus well-known neighbourhoods, in English and Arabic spellings.
// Used by Market Radar when an ad names a place our own areas list does not have yet: the area is then added (switched
// off, so it does not appear on the website) under the right wilayat, so prices and matching can use it.
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { areas, wilayats } from "@/db/schema";

import { GOVERNORATES, WILAYATS } from "./governorates";
import { listNames } from "./plan-locations";

type Hood = { en: string; ar: string; wilayat: string; also?: string[] };
/** Neighbourhoods people write in ads, with the wilayat they belong to (as our own areas list files them). */
const HOODS: Hood[] = [
  // Bawshar
  { en: "Al Khuwair", ar: "الخوير", wilayat: "Bawshar", also: ["khuwair"] },
  { en: "Al Ghubrah", ar: "الغبرة", wilayat: "Bawshar", also: ["ghubra", "ghubrah"] },
  { en: "Muscat Hills", ar: "مسقط هيلز", wilayat: "Bawshar" },
  { en: "Al Ansab", ar: "الأنصب", wilayat: "Bawshar", also: ["ansab"] },
  { en: "Ghala", ar: "غلا", wilayat: "Bawshar" },
  { en: "Al Azaiba", ar: "العذيبة", wilayat: "Bawshar", also: ["azaiba", "azaibah"] },
  { en: "Al Qurum", ar: "القرم", wilayat: "Bawshar", also: ["qurum", "shatti al qurum", "shatti"] },
  { en: "Madinat Al Sultan Qaboos", ar: "مدينة السلطان قابوس", wilayat: "Bawshar", also: ["msq", "madinat qaboos", "madinat sultan qaboos"] },
  { en: "Al Misfah", ar: "المسفاة", wilayat: "Bawshar", also: ["misfah"] },
  { en: "Bawshar Heights", ar: "مرتفعات بوشر", wilayat: "Bawshar", also: ["bausher heights", "bawsher heights"] },
  { en: "Al Muna", ar: "المنى", wilayat: "Bawshar" },
  // As Seeb
  { en: "Al Mouj", ar: "الموج", wilayat: "As Seeb", also: ["almouj", "the wave", "juman"] },
  { en: "Al Hail", ar: "الحيل", wilayat: "As Seeb", also: ["hail"] },
  { en: "Al Mawaleh", ar: "الموالح", wilayat: "As Seeb", also: ["mawaleh", "mawalih"] },
  { en: "Al Khoudh", ar: "الخوض", wilayat: "As Seeb", also: ["khoudh", "al khod", "alkhoudh"] },
  { en: "Al Maabilah", ar: "المعبيلة", wilayat: "As Seeb", also: ["maabilah", "mabelah", "mabela", "maabela"] },
  { en: "Halban", ar: "حلبان", wilayat: "As Seeb" },
  { en: "Al Jufnain", ar: "الجفنين", wilayat: "As Seeb", also: ["jufnain"] },
  { en: "Al Amerat Heights", ar: "مرتفعات العامرات", wilayat: "Al Amerat" },
  // Muttrah
  { en: "Ruwi", ar: "روي", wilayat: "Muttrah" },
  { en: "Wadi Kabir", ar: "الوادي الكبير", wilayat: "Muttrah", also: ["wadi al kabir"] },
  { en: "Darsait", ar: "دارسيت", wilayat: "Muttrah" },
  { en: "Al Wattayah", ar: "الوطية", wilayat: "Muttrah", also: ["wattayah", "watayah"] },
  // Muscat
  { en: "Barr Al Jissah", ar: "بر الجصة", wilayat: "Muscat", also: ["barr jissah", "bandar jissah", "jissah"] },
  { en: "Al Bustan", ar: "البستان", wilayat: "Muscat", also: ["bustan"] },
  { en: "Sidab", ar: "سداب", wilayat: "Muscat" },
  { en: "Qantab", ar: "قنتب", wilayat: "Muscat" },
  // Elsewhere
  { en: "Al Fulayj", ar: "الفليج", wilayat: "Barka", also: ["fulayj"] },
  { en: "Wadi Al Ays", ar: "وادي العيص", wilayat: "Al Musanaah" },
  { en: "Lizugh", ar: "لزغ", wilayat: "Samail" },
];

const norm = (s: string) => ` ${listNames(s).toLowerCase().normalize("NFKD").replace(/[ً-ٟ]/g, "").replace(/[إأآ]/g, "ا").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** Spellings ads use for the wilayats themselves. */
const WILAYAT_ALSO: Record<string, string[]> = { "Bawshar": ["bausher", "bawsher", "boshar"], "As Seeb": ["seeb", "al seeb"], "Al Amerat": ["amerat", "al amarat", "amarat"],
  "Muttrah": ["matrah", "mutrah"], "Rustaq": ["rustaq", "al rustaq"], "Sur": ["sur ash sharqiyah", "sur"], "Ad Duqm": ["duqm"], "Barka": ["barka", "barkah"], "Sohar": ["suhar"] };

export type Place = { en: string; ar: string; wilayatEn: string; wilayatAr: string; governorateEn: string; governorateAr: string };

const wilayatInfo = (name: string) => {
  for (const [slug, list] of Object.entries(WILAYATS)) {
    const w = list.find((x) => x.en === name);
    const g = GOVERNORATES.find((x) => x.slug === slug);
    if (w && g) return { wilayatEn: w.en, wilayatAr: w.ar, governorateEn: g.en, governorateAr: g.ar };
  }
  return null;
};

/** The most specific place an ad's text names: a neighbourhood first, else a wilayat. */
export function placeFor(text: string): Place | null {
  const t = norm(text);
  const has = (s: string) => t.includes(norm(s));
  const hoods = [...HOODS].sort((a, b) => b.en.length - a.en.length);
  for (const h of hoods) {
    if ([h.en, h.ar, ...(h.also ?? [])].some(has)) {
      const w = wilayatInfo(h.wilayat);
      if (w) return { en: h.en, ar: h.ar, ...w };
    }
  }
  // "Muscat" alone usually means the governorate, not the old-town wilayat, so it places nothing.
  const all = Object.values(WILAYATS).flat().filter((w) => w.en !== "Muscat").sort((a, b) => b.en.length - a.en.length);
  for (const w of all) {
    if ([w.en, w.ar, ...(WILAYAT_ALSO[w.en] ?? [])].some(has)) {
      const info = wilayatInfo(w.en)!;
      return { en: w.en, ar: w.ar, ...info };
    }
  }
  return null;
}

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sameName = (a: string, b: string) => norm(a).replace(/ (al|as|ad|ash) /g, " ") === norm(b).replace(/ (al|as|ad|ash) /g, " ")
  || (WILAYAT_ALSO[b] ?? []).some((x) => norm(x) === norm(a));

/** The area row for a place, added (switched off) under its wilayat if we do not have it yet. */
export async function ensureArea(place: Place): Promise<number> {
  const all = await db.select().from(areas);
  const known = all.find((a) => sameName(a.nameEn, place.en) || a.nameAr === place.ar);
  if (known) return known.id;
  const ws = await db.select().from(wilayats);
  let w = ws.find((x) => sameName(x.nameEn, place.wilayatEn) || x.nameAr === place.wilayatAr);
  if (!w) [w] = await db.insert(wilayats).values({ nameEn: place.wilayatEn, nameAr: place.wilayatAr, governorateEn: place.governorateEn, governorateAr: place.governorateAr }).returning();
  const slug = slugOf(place.en === place.wilayatEn ? place.en : `${place.en}`) || `area-${Date.now()}`;
  const [row] = await db.insert(areas).values({ slug, nameEn: place.en, nameAr: place.ar, wilayatId: w.id, active: false }).onConflictDoNothing().returning();
  if (row) return row.id;
  const [bySlug] = await db.select().from(areas).where(eq(areas.slug, slug));
  return bySlug.id;
}

/** The area for an ad's text: one of ours if it is named, else the place it names (added if new), else none. */
export async function areaForText(text: string, ours: { id: number; nameEn: string; nameAr: string }[], guess: (t: string, a: typeof ours) => { id: number } | null) {
  const mine = guess(text, ours);
  if (mine) return mine.id;
  const place = placeFor(text);
  return place ? ensureArea(place) : null;
}
