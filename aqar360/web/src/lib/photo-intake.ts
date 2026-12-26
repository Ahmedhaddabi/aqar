// "Add by photos": which facts can be read from a photo, for which kind of property, and how several photos are put
// together. No AI and no database here, so the screen, the server and the tests share the same rules.
import { furnishingOf } from "./furnishing";
import { z } from "zod";

export const SHOTS = ["croquis", "title_deed", "id_card", "floor_plan", "sign", "exterior", "living", "kitchen", "bedroom", "bathroom", "land", "other_room", "other"] as const;
export type Shot = (typeof SHOTS)[number];
/** Papers stay in the property's private documents; an ID card is read and not kept at all. None of them is ever a listing photo. */
export const PRIVATE_SHOTS: Shot[] = ["croquis", "title_deed", "id_card"];

export const INTAKE_TYPES = ["Land", "Villa", "Apartment", "Shop", "Office", "Building", "Warehouse"] as const;
export type IntakeType = (typeof INTAKE_TYPES)[number];

type Key = { about: string; ar: string; en: string; num?: boolean; yes?: boolean; /** our records only: never on the website, never in the text */ inside?: boolean; types?: IntakeType[] };
/** Every fact that can be read. `about` tells the AI where it comes from. */
export const INTAKE_KEYS: Record<string, Key> = {
  area: { about: "the neighbourhood or village as written (e.g. الغبرة الشمالية), without the wilayat", ar: "المنطقة", en: "Area" },
  wilayat: { about: "the wilayat as written", ar: "الولاية", en: "Wilayat" },
  sizeSqm: { about: "area in square metres: of the land for a plot, villa or building, of the unit for the rest", ar: "المساحة (م²)", en: "Size (m²)", num: true },
  plotNumber: { about: "plot number (رقم القطعة)", ar: "رقم القطعة", en: "Plot number", inside: true, types: ["Land", "Villa", "Building", "Warehouse"] },
  landUse: { about: "land use as written (سكني, تجاري, صناعي, زراعي…)", ar: "نوع الاستخدام", en: "Land use", types: ["Land", "Building", "Warehouse"] },
  bedrooms: { about: "number of bedrooms", ar: "غرف النوم", en: "Bedrooms", num: true, types: ["Villa", "Apartment"] },
  bathrooms: { about: "number of bathrooms", ar: "دورات المياه", en: "Bathrooms", num: true, types: ["Villa", "Apartment", "Office", "Shop"] },
  floors: { about: "number of floors in the building", ar: "عدد الطوابق", en: "Floors", num: true, types: ["Villa", "Building"] },
  builtSqm: { about: "built-up area in square metres (مساحة البناء)", ar: "مساحة البناء (م²)", en: "Built area (m²)", num: true, types: ["Villa", "Building"] },
  building: { about: "name or number of the building", ar: "اسم البناية", en: "Building name", types: ["Apartment", "Office", "Shop"] },
  floor: { about: "which floor the unit is on (ground = 0)", ar: "الطابق", en: "Floor", num: true, types: ["Apartment", "Office"] },
  furnished: { about: "Furnished, Semi-furnished or Unfurnished, only when written", ar: "الأثاث", en: "Furnishing", types: ["Villa", "Apartment", "Office"] },
  units: { about: "number of units in the building", ar: "عدد الوحدات", en: "Units", num: true, types: ["Building"] },
  frontage: { about: "width of the shop or plot front in metres", ar: "عرض الواجهة (م)", en: "Frontage (m)", num: true, types: ["Shop", "Land"] },
  street: { about: "street name or width as written", ar: "الشارع", en: "Street", types: ["Shop", "Land", "Villa"] },
  height: { about: "ceiling height in metres", ar: "ارتفاع السقف (م)", en: "Ceiling height (m)", num: true, types: ["Warehouse"] },
  power: { about: "electric power in kW", ar: "الكهرباء (كيلوواط)", en: "Power (kW)", num: true, types: ["Warehouse"] },
  ownerName: { about: "the owner's full name on a deed or ID card", ar: "اسم المالك", en: "Owner's name", inside: true },
  ownerId: { about: "the owner's ID or civil number on a deed or ID card", ar: "رقم بطاقة المالك", en: "Owner's ID number", inside: true },
  deedNumber: { about: "number of the title deed", ar: "رقم سند الملكية", en: "Deed number", inside: true },
};
export const keysFor = (type: string) => Object.keys(INTAKE_KEYS).filter((k) => !INTAKE_KEYS[k].types || INTAKE_KEYS[k].types!.includes(type as IntakeType));

export type PhotoRead = { shot: Shot; propertyType: IntakeType | null; typeConfidence: number; fields: { key: string; value: string; confidence: number }[]; features: { ar: string; en: string }[] };

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".").replace(/[٬,](?=\d{3}\b)/g, "");
/** A number field keeps only a plain number ("600 م²" → "600"); a text field is trimmed. "" means unusable. */
export function cleanValue(key: string, raw: string) {
  const def = INTAKE_KEYS[key];
  const v = raw.trim().slice(0, 160);
  if (!def || !v || /^(null|none|n\/?a|unknown|-+|غير معروف|غير مذكور)$/i.test(v)) return "";
  if (key === "furnished") return furnishingOf(v) ?? (/^un|غير|بدون/i.test(v) ? "Unfurnished" : "");
  if (!def.num) return v;
  const n = digits(v).match(/\d+(?:\.\d+)?/g);
  if (!n || n.length > 1 || (Number(n[0]) === 0 && key !== "floor")) return ""; // two numbers in one answer: we cannot tell which is right
  return String(Number(n[0]));
}

const Raw = z.object({ shot: z.enum(SHOTS), propertyType: z.enum(INTAKE_TYPES).nullable().catch(null), typeConfidence: z.number().catch(0),
  fields: z.array(z.object({ key: z.string(), value: z.coerce.string(), confidence: z.number().catch(0) })).catch([]),
  features: z.array(z.object({ ar: z.string(), en: z.string() })).catch([]) });
const pct = (n: number) => Math.round(Math.min(Math.max(n > 0 && n <= 1 ? n * 100 : n, 0), 99));
const FROM_PAPER = ["ownerName", "ownerId", "deedNumber"];
const COUNTS = ["bedrooms", "bathrooms", "floors", "sizeSqm", "builtSqm", "units"];

/** Checks one answer in code: unknown keys and unusable values go, and a fact is kept only from a photo that can really show it. */
export function cleanPhoto(answer: unknown): PhotoRead | null {
  const parsed = Raw.safeParse(answer);
  if (!parsed.success) return null;
  const { shot, propertyType, typeConfidence, fields, features } = parsed.data;
  const written = PRIVATE_SHOTS.includes(shot) || shot === "floor_plan" || shot === "sign";
  const seen = new Set<string>();
  const kept = fields.map((f) => ({ key: f.key, value: cleanValue(f.key, f.value), confidence: pct(f.confidence) })).filter((f) => {
    if (!f.value || !f.confidence || seen.has(f.key)) return false;
    if (FROM_PAPER.includes(f.key) && !["title_deed", "id_card", "croquis"].includes(shot)) return false;
    if (COUNTS.includes(f.key) && !written) return false; // a photo of a room does not say how many there are
    if (shot === "id_card" && !["ownerName", "ownerId"].includes(f.key)) return false;
    seen.add(f.key);
    return true;
  });
  return { shot, propertyType: shot === "id_card" ? null : propertyType, typeConfidence: propertyType && shot !== "id_card" ? pct(typeConfidence) : 0, fields: kept,
    features: PRIVATE_SHOTS.includes(shot) ? [] : features.map((x) => ({ ar: x.ar.trim().slice(0, 60), en: x.en.trim().slice(0, 60) })).filter((x) => x.ar && x.en).slice(0, 6) };
}

export type Found = { value: string; confidence: number; photo: number; differs: boolean };
const same = (a: string, b: string) => a.replace(/\s+/g, " ").toLowerCase() === b.replace(/\s+/g, " ").toLowerCase();
/** All photos together: the surest reading of each fact wins. When two photos disagree it is marked to be checked, never decided silently. */
export function mergePhotos(photos: { id: number; read: PhotoRead | null }[]) {
  const found: Record<string, Found> = {};
  let type: { value: IntakeType; confidence: number } | null = null;
  const features = new Map<string, { ar: string; en: string }>();
  for (const { id, read } of photos) {
    if (!read) continue;
    if (read.propertyType && read.typeConfidence > (type?.confidence ?? 0)) type = { value: read.propertyType, confidence: read.typeConfidence };
    for (const f of read.features) if (!features.has(f.en.toLowerCase())) features.set(f.en.toLowerCase(), f);
    for (const f of read.fields) {
      const had = found[f.key];
      const differs = !!had && (had.differs || !same(had.value, f.value));
      if (!had || f.confidence > had.confidence) found[f.key] = { value: f.value, confidence: f.confidence, photo: id, differs };
      else had.differs = differs;
    }
  }
  for (const f of Object.values(found)) if (f.differs) f.confidence = Math.min(f.confidence, 60);
  return { found, type, features: [...features.values()].slice(0, 12) };
}
export const SURE = 80;

/** The middle half of comparable prices; null when there are too few to say anything. */
export function priceRange(prices: number[]) {
  const s = prices.filter((p) => p > 0).sort((a, b) => a - b);
  if (s.length < 4) return null;
  const at = (q: number) => { const i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
  return { low: Math.round(at(0.25)), mid: Math.round(at(0.5)), high: Math.round(at(0.75)), n: s.length };
}
