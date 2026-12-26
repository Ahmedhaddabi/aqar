// What a customer asks for, held against what we have. Nothing here is left to the AI: the kind, place, rent or sale, budget,
// rooms and wishes in their words are read in code and compared with our listings. When nothing matches, the reply says first
// that we don't have it, names the closest one and how it differs, and asks whether they want its details, which go out only then.
import { type Furnishing, furnishingName, furnishingOf } from "./furnishing";
import { listNames } from "./plan-locations";

type Lang = "ar" | "en";
export type FitListing = { code: string; type?: string | null; area?: string | null; areaNames?: string[]; wilayatNames?: (string | null)[]; purpose: string; priceOMR: number | null; alsoForRentOMR?: number | null;
  bedrooms?: number | null; furnished?: string | null; /** its own point on the map, when shared */ at?: { lat: number; lng: number } };
export type FitPlace = { nameAr: string | null; nameEn: string | null; lat: number | null; lng: number | null };
export type Asked = { kinds: string[]; places: FitPlace[]; rent: boolean; sale: boolean; budget?: number; /** "anything cheaper?": than this */ under?: number; beds?: number; wishes: string[]; /** a place read through a slip of the finger */ guessed?: boolean };
type Miss = "kind" | "place" | "purpose" | "price" | "rooms" | "wish";
export type Gap = { asked: Asked; misses: Miss[]; near: FitListing | null; km?: number; /** Areas where we do have that kind. */ elsewhere: string[]; /** That kind is there, but only for rent to someone who buys (or the other way). */ otherWay?: boolean };

const flat = (x: string) => x.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة(?![\p{L}])/gu, "ه").replace(/ى(?![\p{L}])/gu, "ي");
const bare = (n: string | null | undefined) => flat(String(n ?? "").replace(/\s*\(.*\)/, "").trim());
const digits = (t: string) => t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

const KINDS: Record<string, string> = { apartment: "شقه|شقق|شقتين|flats?|apartments?", villa: "فيلا|فيله|فله|فلل|فلا|villas?", shop: "محل|محلات|دكان|shops?", room: "غرفه|غرف|rooms?", commercial: "تجاري|تجاريه|commercial",
  land: "ارض|اراضي|قطعه ارض|lands?|plots?", office: "مكتب|مكاتب|offices?", house: "بيت|بيوت|house|houses", building: "بنايه|عماره|buildings?", warehouse: "مخزن|مستودع|مخازن|warehouses?", studio: "استوديو|استديو|studios?",
  farm: "مزرعه|مزارع|farms?", chalet: "شاليه|شاليهات|استراحه|chalets?", showroom: "معرض|showrooms?" };
const NAME_AR: Record<string, string> = { apartment: "شقة", villa: "فيلا", shop: "محل", room: "غرفة", commercial: "عقار تجاري", land: "أرض", office: "مكتب", house: "بيت", building: "بناية", warehouse: "مخزن", studio: "استوديو", farm: "مزرعة", chalet: "شاليه", showroom: "معرض" };
const COMMERCIAL = ["commercial", "shop", "office", "showroom", "warehouse"];
/** Another kind near enough to be named when there is none of the one they ask for. */
const NEXT_TO: Record<string, string[]> = { studio: ["room", "apartment"], house: ["apartment"], villa: ["house"], office: ["shop"], shop: ["commercial"], showroom: ["shop"], commercial: [], apartment: ["studio"], room: ["studio", "apartment"] };
const kindFits = (type: string, k: string) => type === k || (k === "commercial" && COMMERCIAL.includes(type)) || (k === "house" && type === "villa");
const kindRe = (k: string) => new RegExp(`(?<![\\p{L}])(?:[وفبل]?ال|لل|[وبل])?(?:${KINDS[k]})(?![\\p{L}])`, "iu");
/** "3 rooms", "غرفة نوم", "غرفة خدامة" are parts of a home, no room to rent. */
const PART_ROOMS = /(?:كم|عدد)\s*(?:من\s*)?(?:ال)?غرف\S*|how many (?:bed)?rooms?|(?:\d+|غرفتين|ثلاث\S*|تلات\S*|اربع\S*|خمس\S*|ست\S*)\s*غرف|غرف(?:ه|تين)?\s*(?:ال)?(?:نوم|خدام\S*|شغال\S*|سائق|غسيل|طعام|معيش\S*)|غرفتين|غرفه وصاله|\b(?:\d+|one|two|three|four|five|bed|bath|living|dining|maid'?s?)[- ]?rooms?\b/giu;
export function kindsIn(text: string): string[] {
  const t = flat(digits(text)).replace(PART_ROOMS, " ");
  const found = Object.keys(KINDS).filter((k) => kindRe(k).test(t));
  // ("محل تجاري" is a shop; "غرفة في شقة" a room.)
  return found.length > 1 ? found.filter((k) => k !== "commercial") : found;
}
/** "The flat" is one we spoke of, "a flat" one they look for. */
const definite = (text: string, k: string) => new RegExp(`(?<![\\p{L}])(?:[وفب]?ال|لل)(?:${KINDS[k]})(?![\\p{L}])|\\b(?:the|this|that)\\s+(?:\\w+\\s+)?(?:${KINDS[k]})\\b|(?<![\\p{L}])(?:هذي|هذا|هذه)\\s`, "iu").test(flat(text));

// ---- Places -------------------------------------------------------------------------------------------------------------
/** Said of a place that is not where they look: near it, their work, where they live now, not there. */
const NOT_THERE = /(?:قريب\S*(?:\s*(?:من|على|ل|عن))?|جنب|بجنب|جمب|بعيد\S*\s*(?:عن|من)|[تي]بعد\S*\s*(?:عن|من)?|عن|من|الي|الى|الين|لين|غير|ما\s*(?:ابا|ابي|اريد|ابغي)|مو(?:\s*في)?|مب(?:\s*في)?|بدل|(?:ا?شتغل|شغل\S*|دوام\S*|عمل\S*|[تي]شتغل|[اتي]?داوم|[اتي]درس|دراست\S*|ساكن\S*|عايش\S*|سكنت|جامع\S*|مدرس\S*)(?:\s*(?:في|ب))?|\b(?:near|nearby|close to|far from|from|to|work(?:s|ing)? (?:in|at)|jobs? (?:in|at)|live(?:s)? in|living in|stud(?:y|ying|ies) (?:in|at)|not (?:in)?|except|other than))\s*(?:ال)?$/iu;
/** The rest of Oman, and the cities next door: people ask for places we have no area for yet, and those are "not among ours" too. No point on the map, so no distance is given. */
const OMAN = ("مطرح/Muttrah, مطرح/Mutrah, مطرح/Matrah, قريات/Qurayyat, شناص/Shinas, لوى/Liwa, صحم/Saham, الخابورة/Al Khaburah, السويق/As Suwaiq, الرستاق/Ar Rustaq, نخل/Nakhal, وادي المعاول/Wadi Al Maawil, المصنعة/Al Musannah, بهلاء/Bahla, منح/Manah, الحمراء/Al Hamra, أدم/Adam, "
  + "إزكي/Izki, الجبل الأخضر/Jebel Akhdar, المضيبي/Al Mudhaibi, سناو/Sinaw, بدية/Bidiyah, جعلان/Jalan, مصيرة/Masirah, ينقل/Yanqul, ضنك/Dhank, البريمي/Al Buraimi, محضة/Mahdah, محوت/Mahout, هيماء/Haima, خصب/Khasab, مسندم/Musandam, دبا/Dibba, ثمريت/Thumrait, ظفار/Dhofar, الباطنة/Al Batinah, "
  + "دارسيت/Darsait, الوطية/Al Wattayah, سداب/Sidab, قنتب/Qantab, الرسيل/Ar Rusayl, يتي/Yiti, السيفة/As Sifah, فنجاء/Fanja, دبي/Dubai, أبوظبي/Abu Dhabi, أبو ظبي/Abu Dhabi, الشارقة/Sharjah, العين/Al Ain").split(", ").map((x) => { const [nameAr, nameEn] = x.split("/"); return { nameAr, nameEn, lat: null, lng: null }; });
/** Our areas, then every other place of Oman people may name. */
export const withOman = (ours: FitPlace[]): FitPlace[] => { const had = new Set(ours.flatMap((p) => [bare(p.nameAr), bare(p.nameEn)])); return [...ours, ...OMAN.filter((p) => !had.has(bare(p.nameAr)) && !had.has(bare(p.nameEn)))]; };
const COMMON = new Set(["صور", "غلا", "روي", "الموج", "sur", "ruwi", "منح", "أدم", "ادم", "نخل", "الحمراء", "حمراء", "ينقل", "ضنك", "لوى", "دبا", "طاقة", "العين", "عين", "بدية", "خصب", "adam", "ain", "al ain", "saham", "hamra", "الباطنة", "باطنة", "سيفة", "السيفة", "يتي", "وطية"].map(flat));
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const spellings = (p: FitPlace) => [p.nameAr, p.nameEn].filter(Boolean).flatMap((n) => { const b = bare(n), short = b.replace(/^(?:al|as|ad)[- ]|^ال/, ""); return b.length >= 3 ? [b, ...(short.length >= 4 && short !== b ? [short] : [])] : []; });
function at(t: string, name: string): number[] {
  const lil = name.startsWith("ال") ? `|[وف]?لل${esc(name.slice(2))}` : "";
  // (صور is also "photos", غلا "dearness": a place only after "in".)
  const re = COMMON.has(name) ? new RegExp(`(?<![\\p{L}])(?:في|in)\\s+${esc(name)}(?![\\p{L}])(?!\\s+ال)`, "gu") : new RegExp(`(?<![\\p{L}])(?:[وبف]?${esc(name)}${lil})(?![\\p{L}])`, "gu");
  return [...t.matchAll(re)].map((m) => m.index);
}
/** Letters that differ by a dot, or that people swap: "الحوض" for "الخوض". */
const bones = (x: string) => x.replace(/^(?:[وبفل]?ال|لل)/, "").replace(/(?<=.{3})[اه]$/u, "").replace(/[خج]/g, "ح").replace(/ذ/g, "د").replace(/ز/g, "ر").replace(/ش/g, "س").replace(/[ضظ]/g, "ص").replace(/ط/g, "ت").replace(/غ/g, "ع").replace(/[قگ]/g, "ك").replace(/(.)\1+/gu, "$1");
/** The same for English spellings: "Khod", "Khoud" and "Khoudh"; "Mabela" and "Maabilah". */
const latinBones = (x: string) => { const y = x.replace(/dh/g, "d").replace(/k(?!h)/g, "q").replace(/h$/, ""); return (y[0] + y.slice(1).replace(/[aeiouy]/g, "")).replace(/(.)\1+/g, "$1"); };
function away(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
/** The places of Oman these words name, where they look (not where they work); a misspelt one is read when nothing else is named. */
export function placesIn(text: string, all: FitPlace[]): { places: FitPlace[]; guessed: boolean } {
  const t = flat(listNames(text)), hits: { p: FitPlace; i: number; n: number }[] = [];
  for (const p of all) for (const n of spellings(p)) for (const i of at(t, n)) hits.push({ p, i, n: n.length });
  // ("Muscat Hills" is not "Muscat": the longest name at a spot counts.)
  const best = hits.filter((h) => !hits.some((o) => o !== h && o.n > h.n + 2 && o.i <= h.i + 3 && o.i + o.n >= h.i + h.n && bare(o.p.nameEn) !== bare(h.p.nameEn)));
  if (best.length) {
    const kept = best.filter((h) => !NOT_THERE.test(t.slice(Math.max(0, h.i - 28), h.i)));
    return { places: [...new Set(kept.map((h) => h.p))].filter((p, i, xs) => p.lat != null || xs.findIndex((x) => x.nameAr === p.nameAr) === i), guessed: false };
  }
  // The word that stands where a place stands: after "in", or right after the kind ("شقة الحوض").
  const kinds = Object.values(KINDS).join("|"), after = [...t.matchAll(new RegExp(`(?:(?<![\\p{L}])(?:في|ب|in|at)\\s+|(?<![\\p{L}])(?:${kinds})\\s+(?=ال))((?:al[- ])?[\\p{L}]{4,})`, "giu"))].map((m) => m[1].replace(/^al[- ]/, "")).filter((x) => !new RegExp(`^(?:ال|لل)?(?:${kinds})$`, "iu").test(x));
  for (const x of after) {
    const latin = /^[a-z]/.test(x), key = latin ? x : bones(x);
    if (key.length < 3 || /^(?:muscat|oman|حدود|ايجار|بيع|سعر|شهر|سنه|موقع)/.test(key) || COMMON.has(x)) continue;
    const close = all.filter((p) => spellings(p).some((n) => { if (n.includes(" ") || COMMON.has(n) || /^[a-z]/.test(n) !== latin) return false; const k = latin ? n : bones(n);
      return k.length >= 3 && (k === key || (latin && latinBones(k).length >= 3 && latinBones(k) === latinBones(key)) || (Math.min(k.length, key.length) >= 5 && away(k, key) <= (latin && k.length >= 7 ? 2 : 1)) || (latin && k.length >= 4 && k[0] === key[0] && away(k, key) <= 1)); }));
    const names = new Set(close.map((p) => bare(p.nameEn)));
    if (names.size === 1) return { places: close, guessed: true };
  }
  return { places: [], guessed: false };
}

// ---- Wishes ("with a pool", "furnished") ----------------------------------------------------------------------------------
const WISHES: { id: string; ar: string; en: string; re: RegExp }[] = [
  { id: "pool", ar: "مسبح", en: "a pool", re: /مسبح|بركه سباح|(?<![\p{L}])بركه(?![\p{L}])|\bpool\b/iu }, { id: "garden", ar: "حديقة", en: "a garden", re: /حديق|مزروع|\bgarden\b/iu },
  { id: "sea", ar: "إطلالة على البحر", en: "a sea view", re: /بحر|\bsea\b|beach/iu }, { id: "lift", ar: "مصعد", en: "a lift", re: /مصعد|اصانصير|اسانسير|\b(?:lift|elevator)\b/iu },
  { id: "balcony", ar: "بلكونة", en: "a balcony", re: /بلكون|شرفه|\bbalcon/iu }, { id: "parking", ar: "موقف سيارة", en: "parking", re: /موقف|مواقف|كراج|\b(?:parking|garage)\b/iu },
  { id: "maid", ar: "غرفة خدامة", en: "a maid's room", re: /خدام|شغال|عامله|\bmaid/iu }, { id: "gym", ar: "صالة رياضة", en: "a gym", re: /رياض|جيم|\bgym\b/iu },
  // (Three kinds of furnishing, held against the listing's own field: "شبه مؤثثة" is not "مؤثثة".)
  { id: "furnished", ar: "أثاث", en: "furniture", re: /(?<!(?:غير|شبه|نصف|نص|مو|بدون) )(?:مفروش|م[ؤو]?ثث)|(?<!un|un-|not |semi |semi-|partly |part )\bfurnished\b/iu },
  { id: "semi", ar: "شبه أثاث", en: "some furniture", re: /(?:شبه|نصف|نص) (?:مفروش|م[ؤو]?ثث)|\b(?:semi[- ]?|part(?:ly|ially)?[- ])furnished\b/iu },
  { id: "unfurnished", ar: "بدون أثاث", en: "no furniture", re: /(?:غير|مو|بدون) (?:مفروش|م[ؤو]?ثث)|(?:بدون|بلا|من غير) (?:ا?ثاث|فرش)|\bun-?furnished\b|\bnot furnished\b|\bno furniture\b/iu }];
const FURNISHING_WISH: Record<string, Furnishing> = { furnished: "Furnished", semi: "Semi-furnished", unfurnished: "Unfurnished" };
const wishAt = (id: string) => WISHES.find((w) => w.id === id)!;
const WITH = /(?<![\p{L}])(?:فيه|فيها|مع|معه|معها|ب|وفيها|وفيه|يكون|تكون|لازم|عليها|مطله?|اطلال\S*|مفروش\S*|م[ؤو]?ثث\S*|بدون|بلا)(?![\p{L}])|(?<![\p{L}])ب(?=مسبح|حديق|بلكون|مصعد|موقف)|\b(?:with|has|having|(?:un|semi)?-?furnished|furniture|must)\b/iu;

// ---- Reading the request ----------------------------------------------------------------------------------------------------
const LOOKS = /(?<![\p{L}])[وف]?(?:عندك(?:م|و)?|معكم|معاكم|اب(?:ا|ي|غي|غا)|نبا|نبي|تبا|اريد|نريد|ادو[ّ]?ر|ندو[ّ]?ر|ابحث|نبحث|محتاج\S*|[يت]توفر|متوفر[هة]?|يوجد|توجد|احصل|تحصل|حصل|مطلوب|في عندكم|فيه|شي|اشتري|استاجر|نستاجر|ناوي|حاب)(?![\p{L}])|\b(?:looking|need|want|do you have|have you|got|any|search|find|rent|buy|available)\b/iu;
/** Their own property, an advert they place, the market, a distance: no request for one of ours. */
const OTHER = /(?<![\p{L}])(?:شقتي|فيلتي|بيتي|ارضي|محلي|عقاري|عندي (?:شقه|فيلا|ارض|محل|بيت|عقار|غرفه|بنايه|مكتب|مزرعه)|لدي (?:شقه|فيلا|ارض|محل|بيت|عقار)|اسوق|تسوقون|متوسط|السوق|عاده|توقع\S*|كم يبعد|كم تبعد|المسافه|يبعد|تبعد|فرق بين|الفرق|استثمار\S*|عائد)(?![\p{L}])|\b(?:my (?:flat|villa|property|house|apartment|land|shop|office)|i (?:own|have) an?|average|market|usually|how far|distance|difference between|yield|roi)\b/iu;
/** What may stand beside a place that only answers "where?". */
const FILLER = /(?<![\p{L}])(?:في|ب|طيب|زين|اوك|اوكي|تمام|يعني|اذا|لو|ممكن|او|ولا|و|اي|ايش|ويش|شو|عندك|عندكم|معكم|شي|موجود|متوفر|متوفره|فيه|كم|ابا|ابي|ابغي|اريد|نبا|منطقه|مكان|بس|حدود|ريال|للايجار|للبيع|ايجار|شراء|من|الي|سلام|السلام|عليكم|هلا|مرحبا|لا|وفي|كذلك|بعد|هل|وين|وعندكم|حق|عن|غرف|غرفتين|نوم|وصاله|الميزانيه|ميزانيتي|والميزانيه|شهري|شهريا|in|at|ok|okay|and|or|what|about|how|any|do|you|have|for|rent|sale|buy|is|there|the|area|yes|no|omr|rial|rials|budget|max|under|up|bedrooms?|beds?|rooms?|please|maybe)(?![\p{L}])/giu;

/** "What do you have there?": everything, whatever kind they spoke of before. */
const WHAT_THERE = /(?<![\p{L}])(?:ما|ويش|وش|ايش|شو|شنو|كل ما|اللي)\s*(?:هي\s*)?(?:ال\S+\s*)?(?:عندك|معك|متوفر|موجود)|\bwhat (?:do you have|have you got|is available|else)\b/iu;
/** "محل بـ 300 في الخوض": an amount in the middle of the sentence. */
const AT_PRICE = (t: string): number | undefined => { const m = /(?<![\p{L}])بـ?\s*(\d{2,3}(?:[,٬]\d{3})+|\d{2,7})(?![\d.:])(?!\s*(?:غرف|غرفه|متر|م2|م²|دور|طابق|حمام|شخص|سنه|شهر|يوم|%))/u.exec(t); const n = m ? Number(m[1].replace(/[,٬]/g, "")) : 0; return n >= 50 ? n : undefined; };
const CHEAPER = /(?<![\p{L}])(?:ارخص|اقل سعر\S*|سعر\S* اقل|ايجار\S* اقل)(?![\p{L}])|\b(?:cheaper|less expensive|lower price[ds]?)\b/iu;
/** (Asking for less on the same one: an offer, not a search.) */
const HAGGLES = /(?<![\p{L}])(?:ممكن|يصير|تصير|تنزل\S*|ينزل\S*|نزل\S*|خصم|تخفيض|ليش|ليه|سوي\S*|سعرها|سعره)(?![\p{L}])|\b(?:make it|can (?:you|it)|could (?:you|it)|discount|why|lower the)\b/iu;
/** What they look for, from the last messages of this chat (old to new); null when the newest one asks for nothing of the kind. */
export function readAsk(mine: string[], all: FitPlace[], read: { money: (t: string) => { budget?: number; beds?: number }; bareMoney: (t: string) => number | undefined; purpose: (t: string) => { rent: boolean; sale: boolean } },
  chat: { /** a listing the chat is about */ focus?: boolean; /** that listing, for "anything cheaper?" */ about?: FitListing | null; /** our last message asked something */ asked?: boolean; /** a code in their newest message */ code?: boolean } = {}): Asked | null {
  const latest = (mine.at(-1) ?? "").replace(/[؟?\s]+$/u, ""), t = flat(digits(latest));
  if (chat.code || OTHER.test(t)) return null;
  const now = kindsIn(latest), spot = placesIn(latest, all), looks = LOOKS.test(t);
  // "Anything cheaper?" after one of ours: the same kind and purpose for less than it costs.
  const l = chat.about;
  if (l?.priceOMR && CHEAPER.test(t) && !HAGGLES.test(t) && t.trim().split(/\s+/).length <= 9 && !/\d/.test(t)) {
    const kinds = now.length ? now : kindsIn(typeOf(l)).length ? kindsIn(typeOf(l)) : [typeOf(l)], rent = l.purpose.startsWith("rent");
    return { kinds, places: spot.places, rent, sale: !rent, budget: l.priceOMR - 1, under: l.priceOMR, wishes: [] };
  }
  const from = now.length ? mine.length - 1 : Math.max(0, mine.findLastIndex((x) => kindsIn(x).length > 0)), kinds = now.length ? now : WHAT_THERE.test(t) ? [] : kindsIn(mine[from] ?? "");
  const money = read.money(latest), budget = money.budget ?? read.bareMoney(latest) ?? AT_PRICE(t), purpose = read.purpose(latest);
  const wishes = WISHES.filter((w) => w.re.test(t) && WITH.test(t)).map((w) => w.id);
  // A short answer or a change to what they said before: "الخوض", "طيب في القرم؟", "بحدود 200".
  let left = t.replace(/\d+/g, " ");
  for (const p of spot.places) for (const n of spellings(p)) left = left.replace(new RegExp(`(?<![\\p{L}])[وبف]?${esc(n)}(?![\\p{L}])`, "gu"), " ");
  left = left.replace(FILLER, " ").replace(/[^\p{L}]+/gu, " ").trim();
  const changes = !now.length && !!(spot.places.length || budget || money.beds || purpose.rent || purpose.sale) && (!left || spot.guessed) && t.trim().split(/\s+/).length <= 9;
  if (!now.length && !changes && !(spot.places.length && looks)) return null;
  const the = now.some((k) => definite(latest, k));
  // ("The flat for 170?": an offer for the one we spoke of. "Does the villa have a pool?": a question about it.)
  if (now.length && the && !spot.places.length && (chat.focus || !looks)) return null;
  if (now.length && !spot.places.length && !looks && !budget && !money.beds && !purpose.rent && !purpose.sale && !wishes.length) return null;
  // (With a property on the table, a bare amount is an offer for it.)
  if (changes && !spot.places.length && chat.focus && !(purpose.rent || purpose.sale) && !money.beds) return null;
  if (changes && !kinds.length && !looks && !WHAT_THERE.test(t)) return null;
  const before = now.length ? [] : mine.slice(from, -1), whole = [...before, latest].join("\n");
  const places = spot.places.length ? spot.places : before.map((x) => placesIn(x, all).places).filter((x) => x.length).at(-1) ?? [];
  const said = read.money(whole), said2 = read.purpose(whole), full = budget ?? said.budget ?? before.map(read.bareMoney).filter(Boolean).at(-1);
  const one = /غرفه وصاله|غرفه نوم(?! \S*(?:ثاني|ثالث))|\b(?:one|1|single)[- ]?bed/iu.test(flat(digits(whole))) && !said.beds ? 1 : said.beds;
  const beds = kinds.includes("room") ? undefined : one;
  // (Any price from 15,000 up is a price to buy.)
  const p = purpose.rent || purpose.sale ? purpose : said2;
  return { kinds, places, rent: p.rent && !p.sale, sale: (p.sale && !p.rent) || (!p.rent && (full ?? 0) >= 15_000), ...(full && !(the && chat.focus) && (looks || changes || !spot.places.length) ? { budget: full } : {}), ...(beds ? { beds } : {}), wishes: now.length || changes ? wishes : [], ...(spot.guessed ? { guessed: true } : {}) };
}

// ---- Against our listings -----------------------------------------------------------------------------------------------------
const isRent = (l: FitListing) => l.purpose.startsWith("rent") || !!l.alsoForRentOMR, isSale = (l: FitListing) => !l.purpose.startsWith("rent");
export const priceFor = (l: FitListing, a: Pick<Asked, "rent" | "sale">) => (a.rent && !l.purpose.startsWith("rent") && l.alsoForRentOMR ? l.alsoForRentOMR : l.priceOMR);
const typeOf = (l: FitListing) => String(l.type ?? "").toLowerCase();
const placeOf = (l: FitListing) => [l.area, ...(l.areaNames ?? []), ...(l.wilayatNames ?? [])].filter(Boolean).map((n) => bare(n));
const there = (l: FitListing, a: Asked) => !a.places.length || a.places.some((p) => [p.nameAr, p.nameEn].some((n) => !!n && placeOf(l).some((x) => x === bare(n) || x.startsWith(`${bare(n)} `))));
const kmTo = (a: FitPlace, b: FitPlace) => { const R = Math.PI / 180, x = Math.sin(((b.lat! - a.lat!) * R) / 2) ** 2 + Math.cos(a.lat! * R) * Math.cos(b.lat! * R) * Math.sin(((b.lng! - a.lng!) * R) / 2) ** 2; return 12_742 * Math.asin(Math.sqrt(x)); };

/** Does what they ask match one of our listings? "fits" when it does; else what is missing and the closest one we have. */
export function fitOf(a: Asked, ours: FitListing[], all: FitPlace[], /** each listing's own text, in both languages */ texts: Record<string, string> = {}): { fits: string[]; gap: Gap | null } {
  const has = (l: FitListing, id: string) => (FURNISHING_WISH[id] ? (furnishingOf(l.furnished) ? furnishingOf(l.furnished) === FURNISHING_WISH[id] : wishAt(id).re.test(flat(texts[l.code] ?? ""))) : wishAt(id).re.test(flat(texts[l.code] ?? "")));
  const missed = (l: FitListing): Miss[] => { const price = priceFor(l, a);
    return [...(a.kinds.length && !a.kinds.some((k) => kindFits(typeOf(l), k)) ? ["kind" as const] : []), ...(there(l, a) ? [] : ["place" as const]), ...((a.rent && !isRent(l)) || (a.sale && !isSale(l)) ? ["purpose" as const] : []),
      ...(a.budget && price != null && price > a.budget * (a.under ? 1 : 1.05) ? ["price" as const] : []), ...(a.beds && l.bedrooms != null && (l.bedrooms < a.beds || l.bedrooms > a.beds + 1) ? ["rooms" as const] : []), ...(a.wishes.some((w) => !has(l, w)) ? ["wish" as const] : [])]; };
  const fits = ours.filter((l) => !missed(l).length);
  if (fits.length || (!a.kinds.length && !a.places.length)) return { fits: fits.map((l) => l.code), gap: null };
  const spotOf = (l: FitListing) => all.find((p) => p.lat != null && p.lng != null && [l.area, ...(l.areaNames ?? [])].some((n) => !!n && [p.nameAr, p.nameEn].some((x) => !!x && x === n))) ?? all.find((p) => p.lat != null && p.lng != null && [p.nameAr, p.nameEn].some((x) => !!x && placeOf(l).includes(bare(x))));
  const km = (l: FitListing) => { const s = l.at ? { nameAr: null, nameEn: null, ...l.at } : spotOf(l), d = there(l, a) || !s ? [] : a.places.filter((p) => p.lat != null && p.lng != null).map((p) => kmTo(p, s)); return d.length ? Math.max(1, Math.round(Math.min(...d))) : undefined; };
  // The same kind and the same purpose, else a kind next to it; never a rent to someone who buys.
  const HOMES = ["apartment", "villa", "house"], kindIn = (ks: string[]) => ours.filter((l) => (!ks.length || ks.some((k) => kindFits(typeOf(l), k))) && !((a.rent && !isRent(l)) || (a.sale && !isSale(l))));
  const same = kindIn(a.kinds), next = a.kinds.length ? a.kinds.flatMap((k) => NEXT_TO[k] ?? []) : [];
  const nearby = (ls: FitListing[]) => ls.filter((l) => !same.includes(l) && (!a.budget || (priceFor(l, a) ?? 0) <= a.budget * (a.under ? 1 : 1.3)));
  // (None of that kind to buy: another home that is for sale is worth a word.)
  const other = next.length ? nearby(kindIn(next)) : [], pooled = [...same, ...other], homes = !pooled.length && a.sale && a.kinds.some((k) => HOMES.includes(k)) ? nearby(kindIn(HOMES)) : [];
  const score = (l: FitListing) => { const m = missed(l), price = priceFor(l, a) ?? 0; return (m.includes("kind") ? 12 : 0) + (there(l, a) ? 0 : 5 + Math.min(km(l) ?? 60, 200)) + (m.includes("price") ? 20 * Math.min(price / a.budget! - 1, 5) + 5 : 0) + (m.includes("rooms") ? 8 * Math.abs((l.bedrooms ?? 0) - a.beds!) : 0) + (m.includes("wish") ? 6 : 0); };
  // (Theirs to rent, ours in that very place is for sale: said as it is.)
  const turned = !pooled.length && a.places.length && (a.rent || a.sale) ? ours.filter((l) => there(l, a) && a.kinds.some((k) => kindFits(typeOf(l), k))) : [];
  const pool = [...pooled, ...(turned.length ? turned : homes)].filter((l) => !a.under || (priceFor(l, a) ?? Infinity) < a.under).map((l) => ({ l, far: km(l), s: score(l) })).filter((x) => (x.far ?? 0) <= 80).sort((x, y) => x.s - y.s), first = pool[0];
  // What is said to be missing: of the whole request when no listing meets it alone, or else of the closest one.
  const ofKind = ours.filter((l) => !a.kinds.length || a.kinds.some((k) => kindFits(typeOf(l), k)));
  const never: Miss[] = !ofKind.length ? ["kind"] : (["purpose", "place", "price", "rooms", "wish"] as Miss[]).filter((m) => ofKind.every((l) => missed(l).includes(m)));
  const misses = first ? missed(first.l) : never.length ? never : ["place" as const];
  const elsewhere = [...new Set(ours.filter((l) => a.kinds.some((k) => kindFits(typeOf(l), k)) && !((a.rent && !isRent(l)) || (a.sale && !isSale(l)))).map((l) => String(l.area ?? "").replace(/\s*\(.*\)/, "")).filter(Boolean))];
  return { fits: [], gap: { asked: a, misses, near: first?.l ?? null, ...(first?.far ? { km: first.far } : {}), elsewhere, otherWay: !same.length && ofKind.length > 0 && (a.rent || a.sale) } };
}

// ---- Words ------------------------------------------------------------------------------------------------------------------------
const num = (n: number) => n.toLocaleString("en-US");
const roomsAr = (n: number) => (n === 1 ? "غرفة نوم" : n === 2 ? "غرفتين نوم" : `${n} غرف نوم`);
const EN_NAME: Record<string, string> = { land: "plot of land", commercial: "commercial property" };
const enKind = (k: string, one = true) => { const n = EN_NAME[k] ?? k; return one ? `${/^[aeio]/.test(n) ? "an" : "a"} ${n}` : n; };
const placeName = (p: FitPlace, lang: Lang) => String((lang === "ar" ? p.nameAr : p.nameEn) ?? p.nameAr ?? p.nameEn ?? "").replace(/\s*\(.*\)/, "");
/** "شقة للإيجار في الخوض": what they asked for, the parts that matter to the answer. */
export function askedAs(g: Gap, lang: Lang, /** for the request we keep: "a villa to rent", with every wish */ kept = false): string {
  const a = g.asked, ar = lang === "ar", kinds = a.kinds.map((k) => (ar ? NAME_AR[k] : enKind(k))).join(ar ? " أو " : " or ") || (ar ? "عقار" : "a property"), where = [...new Set(a.places.map((p) => placeName(p, lang)))].join(ar ? " أو " : " or ");
  const m = (x: Miss) => g.misses.includes(x);
  return ar ? [kinds, a.sale ? (kept ? "للشراء" : "للبيع") : a.rent ? "للإيجار" : "", a.beds && (m("rooms") || !g.near) ? `بـ ${roomsAr(a.beds)}` : "", m("wish") && kept ? `مع ${a.wishes.map((w) => wishAt(w).ar).join(" و")}` : m("wish") ? [...a.wishes.filter((w) => FURNISHING_WISH[w]).map((w) => furnishingName(FURNISHING_WISH[w], "ar", !/^(?:shop|office|warehouse|showroom|house|building)$/.test(a.kinds[0] ?? ""))), ...[a.wishes.filter((w) => !FURNISHING_WISH[w]).map((w) => wishAt(w).ar).join(" و")].filter(Boolean).map((x) => `مذكور فيها ${x}`)].filter(Boolean).join(" و") : "", where ? `في ${where}` : "", a.under ? `أرخص من ${num(a.under)} ريال` : a.budget && (m("price") || !g.near) ? `بحدود ${num(a.budget)} ريال` : ""].filter(Boolean).join(" ")
    : [kinds, a.sale ? (kept ? "to buy" : "for sale") : a.rent ? (kept ? "to rent" : "for rent") : "", a.beds && (m("rooms") || !g.near) ? `with ${a.beds} bedroom${a.beds > 1 ? "s" : ""}` : "", m("wish") ? `${kept ? "with" : "that mentions"} ${a.wishes.map((w) => wishAt(w).en).join(" and ")}` : "", where ? `in ${where}` : "", a.under ? `for less than OMR ${num(a.under)}` : a.budget && (m("price") || !g.near) ? `for around OMR ${num(a.budget)}` : ""].filter(Boolean).join(" ");
}
/** "شقة في الموالح، حوالي 6 كم عن الخوض، إيجارها 200 ريال بالشهر": the closest one in a line, with what is different. */
export function nearAs(g: Gap, lang: Lang): string {
  const l = g.near!, a = g.asked, ar = lang === "ar", k = typeOf(l), rent = l.purpose.startsWith("rent") || (a.rent && !!l.alsoForRentOMR), price = priceFor(l, a), area = String((ar ? l.areaNames?.[0] : l.areaNames?.[1]) ?? l.area ?? "").replace(/\s*\(.*\)/, "");
  const he = /^(?:shop|office|warehouse|showroom|commercial|studio|house|building)$/.test(k), its = he ? "ه" : "ها", from = a.places.length === 1 ? placeName(a.places[0], lang) : "";
  const other = g.misses.includes("purpose") ? (ar ? (rent ? "للإيجار مو للبيع" : "للبيع مو للإيجار") : rent ? "for rent, not for sale" : "for sale, not for rent") : "", rooms = l.bedrooms && !he && k !== "room" && (g.misses.includes("rooms") || !!a.beds) ? (ar ? `${he ? "فيه" : "فيها"} ${roomsAr(l.bedrooms)}` : `${l.bedrooms} bedroom${l.bedrooms > 1 ? "s" : ""}`) : "";
  const lacks = g.misses.includes("wish") ? (ar ? `و${a.wishes.map((w) => (FURNISHING_WISH[w] ? (furnishingOf(l.furnished) ? `ه${he ? "و" : "ي"} ${furnishingName(l.furnished, "ar", !he)}` : `ما مذكور إذا ه${he ? "و" : "ي"} ${furnishingName(FURNISHING_WISH[w], "ar", !he)}`) : `ما مذكور فيه${he ? "" : "ا"} ${wishAt(w).ar}`)).join(" و")}` : [a.wishes.some((w) => FURNISHING_WISH[w]) && furnishingOf(l.furnished) ? `though it is ${furnishingName(l.furnished, "en").toLowerCase()}` : "", ...[a.wishes.filter((w) => !(FURNISHING_WISH[w] && furnishingOf(l.furnished)))].filter((x) => x.length).map((x) => `though its listing doesn't mention ${x.map((w) => wishAt(w).en).join(" or ")}`)].filter(Boolean).join(", ")) : "";
  return ar ? [`${NAME_AR[k] ?? "عقار"}${area ? ` في ${area}` : ""}`, g.km && from ? `حوالي ${g.km} كم عن ${from}` : "", other, rooms, price ? `${rent ? `إيجار${its}` : `سعر${its}`} ${num(price)} ريال${rent ? " بالشهر" : ""}` : "", lacks].filter(Boolean).join("، ")
    : [`${enKind(k)}${area ? ` in ${area}` : ""}`, g.km && from ? `about ${g.km} km from ${from}` : "", other, rooms, price ? `OMR ${num(price)}${rent ? " a month" : ""}` : "", lacks].filter(Boolean).join(", ");
}
const pick = (xs: string[], seed: string) => xs[[...seed].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 9973, 7) % xs.length];

/** The system's own words for "we don't have it, the closest is this one": sent when the AI's don't say it plainly. */
export function gapReply(g: Gap, lang: Lang, seed = ""): string {
  const ar = lang === "ar", what = askedAs(g, lang), he = !!g.near && /^(?:shop|office|warehouse|showroom|commercial|studio|house|building)$/.test(typeOf(g.near));
  const no = pick(ar ? [`السموحة منك، ما متوفر عندنا حالياً ${what}.`, `للأسف ما عندنا حالياً ${what}.`, `حالياً ما متوفر عندنا ${what}، السموحة منك 🌷`] : [`I'm sorry, we don't have ${what} right now.`, `Unfortunately we don't have ${what} at the moment.`], seed);
  if (!g.near && g.asked.under) return `${no}\n${ar ? "اللي تكلمنا عنه هو الأقل سعراً عندنا من هالنوع.\nكم المبلغ اللي يريحك؟" : "The one we spoke about is our lowest price of that kind.\nWhat amount would suit you?"}`;
  if (!g.near) {
    const only = g.misses.includes("purpose") && g.otherWay ? (ar ? `\nاللي عندنا من هالنوع حالياً ${g.asked.sale ? "للإيجار" : "للبيع"} بس. يناسبك، ولا تدور ${g.asked.sale ? "للشراء" : "للإيجار"} فقط؟` : `\nWhat we have of that kind is only for ${g.asked.sale ? "rent" : "sale"}. Would that suit you, or are you only looking to ${g.asked.sale ? "buy" : "rent"}?`) : "";
    const where = only || (g.elsewhere.length && g.asked.places.length ? (ar ? `\nالمتوفر عندنا من هالنوع في ${g.elsewhere.join(" و")}. يناسبك هناك؟` : `\nWhat we have of that kind is in ${g.elsewhere.join(" and ")}. Would that suit you?`) : "");
    return `${no}${where || (ar ? "\nتحب أشوف لك نوع ثاني، ولا هذا بس اللي يناسبك؟" : "\nWould another kind of property suit you, or only this one?")}`;
  }
  const but = pick(ar ? ["بس أقرب شي عندنا", "ولكن عندنا شي قريب من طلبك:"] : ["The closest we have is", "What we do have is"], `${seed}b`);
  return `${no}\n${but} ${nearAs(g, lang)}.\n\n${ar ? pick([`تحب أعطيك تفاصيل${he ? "ه" : "ها"}؟`, `يناسبك أرسل لك تفاصيل${he ? "ه" : "ها"}؟`], seed) : "Would you like its details?"}`;
}

const NO_SUCH = /(?<![\p{L}])[وف]?(?:ما|مو|مب|مش|لا|ماشي)\s*(?:عندنا|معنا|معانا|متوفر\S*|[يت]توفر\S*|موجود\S*|حصلت|فيه|في|شي|يوجد|توجد|لقيت|مذكور)|(?<![\p{L}])(?:ماعندنا|غير متوفر\S*|غير موجود\S*|ماشي)(?![\p{L}])|\b(?:don'?t|do not|didn'?t|doesn'?t) (?:currently |actually |yet )?(?:have|see|find|mention)|\b(?:no|not|none|nothing)\b[^.\n]{0,40}\b(?:available|have|there|right now|at the moment|listed|in our listings|for (?:rent|sale))\b|\b(?:isn'?t|aren'?t|unavailable)\b/iu;
const DETAILS_Q = /(?:تفاصيل|معلومات|details|more about|know more)[^؟?\n]*[؟?]/iu;
/** Does the AI's reply do what a gap needs: no such thing first, then only the closest one, short, without its details? */
export function saysGap(text: string, g: Gap, ours: FitListing[]): boolean {
  const t = flat(digits(text)).replace(/(\d)[,٬](?=\d{3})/g, "$1"), no = NO_SUCH.exec(text)?.index ?? -1;
  if (no < 0 || no > 170 || text.length > 520 || /[:：]\s*$/mu.test(text) || (text.match(/^\s*(?:[-•*▪✅]|\d+[.)])/gmu) ?? []).length > 1) return false;
  const names = (l: FitListing) => [l.area, ...(l.areaNames ?? [])].filter(Boolean).map((n) => bare(n)).flatMap((n) => [n, n.replace(/^(?:al|as)[- ]|^ال/, "")]).filter((n) => n.length >= 4);
  const wanted = g.asked.places.flatMap((p) => [bare(p.nameAr), bare(p.nameEn)]), firstAt = (ns: string[]) => Math.min(...ns.map((n) => t.indexOf(n)).filter((i) => i >= 0), Infinity);
  if (g.near) {
    // The closest one is named, and after the "no".
    const near = names(g.near), i = firstAt(near.filter((n) => !wanted.some((w) => w.includes(n))));
    if (!there(g.near, g.asked) && (i === Infinity || i < no)) return false;
    if (g.misses.includes("price") && g.near.priceOMR && !t.includes(String(priceFor(g.near, g.asked)))) return false;
  }
  // No price of another listing, and none that nobody gave.
  const fine = new Set([...(g.near ? digits(JSON.stringify(g.near)).replace(/https?:[^\s"]+/g, " ").replace(/(\d)[,٬](?=\d{3})/g, "$1").match(/\d{3,}/g) ?? [] : []), g.near?.priceOMR, g.near?.alsoForRentOMR, g.asked.budget, g.asked.under].filter(Boolean).map(String));
  if ((t.match(/(?<![\d.])\d{3,}(?![\d.]*\d)/g) ?? []).some((n) => !fine.has(n))) return false;
  const others = ours.filter((l) => l.code !== g.near?.code && !names(l).some((n) => wanted.some((w) => w.includes(n)) || (g.near && names(g.near).includes(n))));
  return !others.some((l) => names(l).some((n) => t.includes(n)));
}
/** A reply to a request we can't meet: the AI's words when they are plain about it, else ours; no links, no card, one question. */
export function gapped(text: string, g: Gap, lang: Lang, ours: FitListing[], asks: string): { text: string; own: boolean } {
  const plain = text.split("\n").map((l) => l.replace(/https?:\S+/g, "").replace(/\s*\(?\bAQ-[A-Z]?\d+\b\)?/gi, "").replace(/[ \t]{2,}/g, " ").trimEnd()).filter((l, i, all) => /[\p{L}\d]/u.test(l) ? !/^\s*(?:\P{L}*(?:الرابط|رابط[\p{L}\s]{0,20}|link))\s*[:：]?\s*👇?\s*$/iu.test(l) : !l.trim() && i > 0 && !!all[i - 1].trim()).join("\n").trim();
  const he = !!g.near && /^(?:shop|office|warehouse|showroom|commercial|studio|house|building)$/.test(typeOf(g.near));
  if (saysGap(plain, g, ours)) {
    if (!g.near || DETAILS_Q.test(plain)) return { text: plain, own: false };
    // (Any other question gives way to the one that matters: do they want to hear about it?)
    const paras = plain.split(/(?<=[.!؟?🌷🙏😊])\s+|\n+/u).map((x) => x.trim()).filter(Boolean), kept = paras.filter((x) => !/[؟?]\s*[\p{Extended_Pictographic}\s]*$/u.test(x));
    return { text: `${kept.join("\n")}\n\n${lang === "ar" ? `تحب أعطيك تفاصيل${he ? "ه" : "ها"}؟` : "Would you like its details?"}`, own: false };
  }
  // They asked something else besides: what the reply says of that stays above.
  const hello = /^\s*(?:و?عليكم السلام[^.،,!\n]{0,30}|هلا(?: والله)?|[أا]هل[اًا]+(?: وسهل[اًا]+)?|مرحبا|حي[ّ]?اك الله|hello|hi)(?![\p{L}])/iu.exec(plain)?.[0].trim();
  const own = gapReply(g, lang, asks);
  return { text: hello ? `${hello}${lang === "ar" ? "،" : ","} ${own}` : own, own: true };
}
/** For the AI: what the comparison found, and what the reply does with it. */
export function gapNote(g: Gap, lang: Lang): string {
  return `WE DO NOT HAVE WHAT THEY ASK FOR (compared by the system with every listing; this is certain and comes before every other rule here): they ask for ${JSON.stringify(askedAs(g, lang))}${g.asked.guessed ? " (their spelling of the place was a slip: use this name, don't mention the slip)" : ""} and there is none.${g.near ? ` The closest we have: ${JSON.stringify(nearAs(g, lang))}, ${g.near.code}.` : g.elsewhere.length ? ` We have that kind only in ${g.elsewhere.join(", ")}.` : g.asked.under ? " The one you spoke about is the lowest-priced of its kind here." : " There is nothing close to it either."}
So write three short, warm lines: 1. first, plainly and kindly, that we don't have it right now (name what they asked for: "ما متوفر عندنا حالياً …"); 2. ${g.near ? "then the closest one: where it is, its price and what is different from what they asked, with one true thing from its data that may win them over; 3. then ask whether they would like its details. No link, no list, no other listing, no photos: its details go out only once they say yes." : "then, in one line, what would help us find it for them; one question."} Never speak of ${g.near ? "the closest one" : "another listing"} as if it were the one they asked for.`;
}
/** The listing our last message offered in place of what they asked ("… في الموالح … تحب أعطيك تفاصيلها؟"). */
export function offeredIn(ours: string, list: FitListing[]): string | null {
  if (!DETAILS_Q.test(ours) || !NO_SUCH.test(ours)) return null;
  const linked = [...new Set([...ours.matchAll(/\/properties\/([\w-]+)|\b(AQ-[A-Z]?\d+)\b/gi)].map((m) => (m[1] ?? m[2]).toUpperCase()))];
  if (linked.length) return linked.length === 1 ? linked[0] : null;
  // (After the "no": the closest one is named there, with its price when two could be meant.)
  const no = NO_SUCH.exec(ours)!, t = flat(digits(ours)).replace(/(\d)[,٬](?=\d{3})/g, "$1").slice(Math.max(0, no.index));
  const hits = list.filter((l) => kindRe(typeOf(l) in KINDS ? typeOf(l) : "house").test(t) && [l.area, ...(l.areaNames ?? [])].some((n) => !!n && t.includes(bare(n))));
  const priced = hits.filter((l) => [l.priceOMR, l.alsoForRentOMR].some((p) => p && new RegExp(`(?<!\\d)${p}(?!\\d)`).test(t)));
  return priced.length === 1 ? priced[0].code : hits.length === 1 ? hits[0].code : null;
}
