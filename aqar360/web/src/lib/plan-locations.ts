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
