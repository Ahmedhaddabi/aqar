// The one location list of the owners' package form (client brief V5): Muscat only, one searchable field.
export const PLAN_LOCATIONS = [
  ["sultan-haitham-city", "مدينة السلطان هيثم", "Sultan Haitham City"], ["jifnain", "الجفنين", "Al Jifnain"], ["khoudh", "الخوض", "Al Khoudh"],
  ["khuwair", "الخوير", "Al Khuwair"], ["maabilah", "المعبيلة", "Al Maabilah"], ["mawaleh", "الموالح", "Al Mawaleh"], ["mouj", "الموج", "Al Mouj"],
  ["bustan", "البستان", "Al Bustan"], ["hail", "الحيل", "Al Hail"], ["sifah", "السيفة", "As Sifah"], ["wattayah", "الوطية", "Al Wattayah"],
  ["amerat", "العامرات", "Al Amerat"], ["ansab", "الأنصب", "Al Ansab"], ["azaiba", "العذيبة", "Al Azaiba"], ["bar-al-jissah", "بر الجصة", "Bar Al Jissah"],
  ["bausher", "بوشر", "Bausher"], ["darsait", "دارسيت", "Darsait"], ["ghala", "غلا", "Ghala"], ["ghubrah", "الغبرة", "Al Ghubrah"], ["halban", "حلبان", "Halban"],
  ["hamriyah", "الحمرية", "Al Hamriyah"], ["msq", "مدينة السلطان قابوس", "Madinat Sultan Qaboos"], ["manumah", "المنومة", "Al Manumah"], ["misfah", "المسفاة", "Al Misfah"],
  ["muscat-hills", "مسقط هيلز", "Muscat Hills"], ["muttrah", "مطرح", "Muttrah"], ["qantab", "قنتب", "Qantab"], ["qurum", "القرم", "Al Qurum"], ["rusayl", "الرسيل", "Ar Rusayl"],
  ["ruwi", "روي", "Ruwi"], ["seeb", "السيب", "As Seeb"], ["sidab", "سداب", "Sidab"], ["wadi-kabir", "الوادي الكبير", "Al Wadi Al Kabir"], ["yankit", "ينكت", "Yankit"],
  ["yiti", "يتي", "Yiti"], ["other", "أخرى", "Other"],
] as const;
export const locationName = (slug: string, lang: "ar" | "en") => PLAN_LOCATIONS.find((l) => l[0] === slug)?.[lang === "ar" ? 1 : 2] ?? slug;

/** Other spellings people, ads and maps use for them, under the name in the list. */
const ALSO: Record<string, string[]> = {
  "Al Jifnain": ["al jufnain", "jufnain", "al jafnayn", "jafnain"], "Bar Al Jissah": ["barr al jissah", "barr jissah", "bandar jissah"],
  "Bausher": ["bawshar", "bawsher", "bowsher", "boshar", "bousher"], "Madinat Sultan Qaboos": ["madinat al sultan qaboos", "madinat as sultan qaboos", "madinat qaboos", "sultan qaboos city", "msq"],
  "Al Wadi Al Kabir": ["wadi al kabir", "wadi kabir", "wadi al kabeer", "wadi kabeer"], "Al Amerat": ["al amarat", "amarat"], "Ar Rusayl": ["al rusayl", "rusayl", "rusail"], "As Sifah": ["al sifah"],
  "Muttrah": ["mutrah", "matrah"], "Al Azaiba": ["azaibah", "udhaybah"], "Al Mouj": ["the wave"], "As Seeb": ["al seeb"], "Al Khoudh": ["al khod", "al khoud"], "Al Maabilah": ["mabelah", "mabela", "maabela"],
};
const OTHER_NAMES = Object.entries(ALSO).flatMap(([name, others]) => others.map((o) => [new RegExp(`(?<![\\p{L}])${o.replace(/ /g, "[ -]+")}(?![\\p{L}])`, "giu"), name] as const));
/** The same text with our areas by the one name each has in the list ("Bawshar" becomes "Bausher"). */
export const listNames = (text: string) => OTHER_NAMES.reduce((t, [re, name]) => t.replace(re, name), text);
/** The name of an area as it reads in a sentence: "Other" is a choice in a list, no place. */
export const placeName = (n: string | null | undefined) => (!n || n === "أخرى" || n === "Other" ? "" : n);
