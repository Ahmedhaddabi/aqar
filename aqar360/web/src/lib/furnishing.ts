// How a flat or villa is furnished: three choices, the same in the CRM, on the website, in the search and for the WhatsApp agent.
export const FURNISHING = ["Furnished", "Semi-furnished", "Unfurnished"] as const;
export type Furnishing = (typeof FURNISHING)[number];
const NAMES: Record<Furnishing, { ar: string; arShe: string; en: string }> = {
  Furnished: { ar: "مؤثث", arShe: "مؤثثة", en: "Furnished" }, "Semi-furnished": { ar: "شبه مؤثث", arShe: "شبه مؤثثة", en: "Semi-furnished" }, Unfurnished: { ar: "غير مؤثث", arShe: "غير مؤثثة", en: "Unfurnished" },
};
/** "مؤثثة", "مفروش", however it is spelt (for a regular expression). */
export const FURNISHED_WORD = "(?:م[ؤوا]?ث+ث?|مفروش|م[ؤو]ثث)[ةه]?";
/** What was said or saved of it ("شبه مفروشة", "partly furnished", "غير مؤثث") as one of the three; null when nothing was. */
export function furnishingOf(text: string | null | undefined): Furnishing | null {
  const t = (text ?? "").toLowerCase();
  if (new RegExp(`(?:شبه|نصف|نص|جزئي\\S*)\\s*(?:ال)?${FURNISHED_WORD}|(?:${FURNISHED_WORD})\\s*جزئي|semi[- ]?furnish|part(?:ly|ially)?[- ]furnish|half[- ]furnish`, "iu").test(t)) return "Semi-furnished";
  if (new RegExp(`(?:غير|مو|مب|مش|بدون|ليست|ما\\s*هي)\\s*(?:ال)?${FURNISHED_WORD}|(?:بدون|بلا|من غير)\\s*(?:أثاث|اثاث|فرش)|un-?furnish|not furnish|no furniture|without furniture`, "iu").test(t)) return "Unfurnished";
  if (new RegExp(`${FURNISHED_WORD}|مع\\s*(?:أثاث|اثاث)|furnish`, "iu").test(t)) return "Furnished";
  return null;
}
export const furnishingName = (v: string | null | undefined, lang: "ar" | "en", she = false) => { const f = furnishingOf(v); return f ? (lang === "en" ? NAMES[f].en : she ? NAMES[f].arShe : NAMES[f].ar) : v ?? ""; };
