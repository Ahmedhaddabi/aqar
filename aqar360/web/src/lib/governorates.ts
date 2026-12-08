// The 11 governorates of Oman. The website filters by governorate; each listing still shows its exact area.
// A listing's governorate comes from its area's wilayat (Admin → Website content → Areas).
export const GOVERNORATES = [
  { slug: "muscat", en: "Muscat", ar: "مسقط" },
  { slug: "dhofar", en: "Dhofar", ar: "ظفار" },
  { slug: "musandam", en: "Musandam", ar: "مسندم" },
  { slug: "al-buraimi", en: "Al Buraimi", ar: "البريمي" },
  { slug: "ad-dakhiliyah", en: "Ad Dakhiliyah", ar: "الداخلية" },
  { slug: "north-al-batinah", en: "North Al Batinah", ar: "شمال الباطنة" },
  { slug: "south-al-batinah", en: "South Al Batinah", ar: "جنوب الباطنة" },
  { slug: "north-ash-sharqiyah", en: "North Ash Sharqiyah", ar: "شمال الشرقية" },
  { slug: "south-ash-sharqiyah", en: "South Ash Sharqiyah", ar: "جنوب الشرقية" },
  { slug: "ad-dhahirah", en: "Ad Dhahirah", ar: "الظاهرة" },
  { slug: "al-wusta", en: "Al Wusta", ar: "الوسطى" },
] as const;

const ARTICLES = new Set(["al", "ad", "ash", "adh", "az", "as", "governorate", "محافظة"]);
/** Words in any order, without "Al"/"Ad"…: "Al Batinah North" and "North Al Batinah" give the same key. */
const key = (s: string) => s.toLowerCase().split(/[^a-z\u0600-\u06ff]+/).filter((w) => w && !ARTICLES.has(w)).sort().join(" ");

/** The governorate a wilayat's stored governorate name refers to (English or Arabic, spelling variations allowed). */
export function governorateOf(name: string | null | undefined) {
  if (!name) return null;
  const k = key(name);
  return GOVERNORATES.find((g) => k === key(g.en) || k === key(g.ar) || name.trim() === g.ar) ?? null;
}
