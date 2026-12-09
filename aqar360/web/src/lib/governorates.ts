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

/** The wilayats of each governorate (the "City" choice that appears once a governorate is chosen). */
export const WILAYATS: Record<string, { en: string; ar: string }[]> = {
  "muscat": [{en: "Muscat", ar: "مسقط"}, {en: "Muttrah", ar: "مطرح"}, {en: "Bawshar", ar: "بوشر"}, {en: "As Seeb", ar: "السيب"}, {en: "Al Amerat", ar: "العامرات"}, {en: "Qurayyat", ar: "قريات"}],
  "dhofar": [{en: "Salalah", ar: "صلالة"}, {en: "Taqah", ar: "طاقة"}, {en: "Mirbat", ar: "مرباط"}, {en: "Rakhyut", ar: "رخيوت"}, {en: "Thumrait", ar: "ثمريت"}, {en: "Dhalkut", ar: "ضلكوت"}, {en: "Al Mazyona", ar: "المزيونة"}, {en: "Muqshin", ar: "مقشن"}, {en: "Shalim and Hallaniyat Islands", ar: "شليم وجزر الحلانيات"}, {en: "Sadah", ar: "سدح"}],
  "musandam": [{en: "Khasab", ar: "خصب"}, {en: "Bukha", ar: "بخا"}, {en: "Dibba", ar: "دبا"}, {en: "Madha", ar: "مدحاء"}],
  "al-buraimi": [{en: "Al Buraimi", ar: "البريمي"}, {en: "Mahdah", ar: "محضة"}, {en: "As Sunaynah", ar: "السنينة"}],
  "ad-dakhiliyah": [{en: "Nizwa", ar: "نزوى"}, {en: "Bahla", ar: "بهلاء"}, {en: "Manah", ar: "منح"}, {en: "Al Hamra", ar: "الحمراء"}, {en: "Adam", ar: "أدم"}, {en: "Izki", ar: "إزكي"}, {en: "Samail", ar: "سمائل"}, {en: "Bidbid", ar: "بدبد"}, {en: "Al Jabal Al Akhdar", ar: "الجبل الأخضر"}],
  "north-al-batinah": [{en: "Sohar", ar: "صحار"}, {en: "Shinas", ar: "شناص"}, {en: "Liwa", ar: "لوى"}, {en: "Saham", ar: "صحم"}, {en: "Al Khaburah", ar: "الخابورة"}, {en: "As Suwayq", ar: "السويق"}],
  "south-al-batinah": [{en: "Rustaq", ar: "الرستاق"}, {en: "Al Awabi", ar: "العوابي"}, {en: "Nakhal", ar: "نخل"}, {en: "Wadi Al Maawil", ar: "وادي المعاول"}, {en: "Barka", ar: "بركاء"}, {en: "Al Musanaah", ar: "المصنعة"}],
  "north-ash-sharqiyah": [{en: "Ibra", ar: "إبراء"}, {en: "Al Mudhaibi", ar: "المضيبي"}, {en: "Bidiyah", ar: "بدية"}, {en: "Al Qabil", ar: "القابل"}, {en: "Wadi Bani Khalid", ar: "وادي بني خالد"}, {en: "Dima Wa At Taein", ar: "دماء والطائيين"}, {en: "Sinaw", ar: "سناو"}],
  "south-ash-sharqiyah": [{en: "Sur", ar: "صور"}, {en: "Al Kamil Wal Wafi", ar: "الكامل والوافي"}, {en: "Jaalan Bani Bu Hassan", ar: "جعلان بني بو حسن"}, {en: "Jaalan Bani Bu Ali", ar: "جعلان بني بو علي"}, {en: "Masirah", ar: "مصيرة"}],
  "ad-dhahirah": [{en: "Ibri", ar: "عبري"}, {en: "Yanqul", ar: "ينقل"}, {en: "Dhank", ar: "ضنك"}],
  "al-wusta": [{en: "Haima", ar: "هيماء"}, {en: "Mahout", ar: "محوت"}, {en: "Ad Duqm", ar: "الدقم"}, {en: "Al Jazer", ar: "الجازر"}],
};

/** Two place names are the same apart from "Al"/"As", word order and case ("Seeb" = "As Seeb"). */
export const samePlace = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && key(a) === key(b);
