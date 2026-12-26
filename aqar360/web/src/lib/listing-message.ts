// The complete message about one listing: everything a customer asks for, in one go (price, size, features, contract terms,
// viewing times, place, photo links, video links, its page), written here from the listing's own fields and never by the AI.
// Whatever the team changes in the CRM is in the next message. Photos and videos are links, each kind under its own line.
import type { properties } from "@/db/schema";

import { siteUrl } from "./config";
import { furnishingName } from "./furnishing";
import { splitListingText } from "./listing-text";
import { newPlace, onlyNew } from "./once";
import { listNames } from "./plan-locations";
import { htmlToText } from "./text";
import type { ViewingRules } from "./viewings";

type Listing = typeof properties.$inferSelect;
type Lang = "ar" | "en";
type Named = { nameAr: string; nameEn: string } | null | undefined;

export const linkList = (t: string | null | undefined) => [...new Set((t ?? "").match(/https?:\/\/[^\s,،]+/g) ?? [])].slice(0, 10);
export const listingPage = (code: string, lang: Lang) => `${siteUrl}/${lang}/properties/${encodeURIComponent(code)}`;
const listLines = (t: string) => t.split("\n").map((x) => x.replace(/^\s*[•\-*·]\s*/, "").trim()).filter(Boolean);
const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });

// ---- Contract terms --------------------------------------------------------------------------------------------------
type Terms = Pick<Listing, "contractMinMonths" | "advanceMonths" | "restPayment" | "termsAr" | "termsEn">;
export const USUAL_TERMS = { contractMinMonths: 12, advanceMonths: 1, restPayment: "cheques" } as const;
const REST: Record<string, [string, string]> = {
  cheques: ["باقي مدة العقد بشيكات", "The rest of the contract by cheques"],
  transfer: ["باقي مدة العقد بتحويل بنكي", "The rest of the contract by bank transfer"],
  monthly: ["باقي مدة العقد يُدفع شهرياً", "The rest of the contract is paid monthly"],
  cash: ["باقي مدة العقد نقداً", "The rest of the contract in cash"],
  agreed: ["دفع باقي مدة العقد حسب الاتفاق", "Payment of the rest of the contract as agreed"],
};
const monthsAr = (n: number) => (n === 1 ? "شهر واحد" : n === 2 ? "شهرين" : n === 12 ? "12 شهراً (سنة كاملة)" : n === 24 ? "24 شهراً (سنتين)" : n <= 10 ? `${n} أشهر` : `${n} شهراً`);
const monthsEn = (n: number) => (n === 12 ? "12 months (one full year)" : n === 24 ? "24 months (two years)" : `${n} month${n === 1 ? "" : "s"}`);
/** Has the team filled in any of this listing's own terms? */
export const hasTerms = (p: Terms) => p.contractMinMonths != null || p.advanceMonths != null || !!p.restPayment || !!p.termsAr.trim() || !!p.termsEn.trim();
const TERMS_HEAD = /^[^\p{L}]*(?:شروط (?:ال)?(?:عقد|دفع)[^\n:]{0,20}|(?:rental |lease |contract |payment )[\w ]*terms)\s*:?\s*$/iu, MIN_AGAIN = /^(?:مد[ةه] العقد|[أا]قل مد[ةه]|العقد سن|minimum (?:lease|contract)|shortest contract|one full year)/iu, FIRST_AGAIN = /(?:الشهر الأول|[أا]ول شهر)[^\n]{0,20}مقد|مقدم[^\n]{0,12}(?:الشهر الأول|[أا]ول شهر)|first month[^\n]{0,20}advance/iu;
/** The contract terms as customers read them: the listing's own fields, what is empty as usual (a sale has only its extra terms). */
export function termLines(p: Terms & Pick<Listing, "purpose">, lang: Lang): string[] {
  const extra = listLines((lang === "ar" ? p.termsAr || p.termsEn : p.termsEn || p.termsAr) ?? "");
  if (p.purpose === "sale") return extra;
  const min = p.contractMinMonths ?? USUAL_TERMS.contractMinMonths, first = p.advanceMonths ?? USUAL_TERMS.advanceMonths, rest = REST[p.restPayment || USUAL_TERMS.restPayment] ?? REST.cheques;
  // (Written out in the extra lines too: the fields above say how long and what is paid first; "11 cheques" says more than "by cheques".)
  const more = extra.filter((x) => !TERMS_HEAD.test(x) && !(MIN_AGAIN.test(x) && x.length < 90) && !(FIRST_AGAIN.test(x) && !/شيك|cheque/i.test(x) && x.length < 90)), cheques = rest === REST.cheques && more.some((x) => /\d+\s*(?:شيك|(?:\w+\s+)?cheque)/i.test(x));
  return lang === "ar"
    ? [`أقل مدة للعقد: ${monthsAr(min)}`, first === 0 ? "بدون دفعة مقدمة" : `الدفعة المقدمة: ${first === 1 ? "إيجار أول شهر" : first === 2 ? "إيجار أول شهرين" : `إيجار أول ${monthsAr(first)}`}`, ...(cheques ? [] : [rest[0]]), ...more]
    : [`Shortest contract: ${monthsEn(min)}`, first === 0 ? "Nothing in advance" : `In advance: ${first === 1 ? "the first month's rent" : `the first ${first} months' rent`}`, ...(cheques ? [] : [rest[1]]), ...more];
}
/** The terms to show: its own fields when filled, else what its description says of the contract, else the usual ones. */
export function termsShown(p: Terms & Pick<Listing, "purpose" | "descriptionAr" | "descriptionEn">, lang: Lang): string[] {
  if (hasTerms(p)) return termLines(p, lang);
  const written = splitListingText(describe(p, lang)).contract;
  return written.length ? written : p.purpose === "sale" ? [] : termLines(p, lang);
}
const describe = (p: Pick<Listing, "descriptionAr" | "descriptionEn">, lang: Lang) => htmlToText((lang === "ar" ? p.descriptionAr || p.descriptionEn : p.descriptionEn || p.descriptionAr) ?? "");

// ---- When it can be seen ---------------------------------------------------------------------------------------------
type Visits = Pick<Listing, "viewingDays" | "viewingStart" | "viewingEnd" | "viewingBreaks" | "viewingByTeam">;
export const daysOf = (t: string | null | undefined) => [...new Set((t ?? "").split(",").map((x) => x.trim()).filter((x) => /^[0-6]$/.test(x)).map(Number))];
/** "13-16,19-20": hours nobody may come, in order; ones that touch become one. */
export function breaksOf(t: string | null | undefined): [number, number][] {
  const all = [...(t ?? "").matchAll(/(\d{1,2})\s*-\s*(\d{1,2})/g)].map((m): [number, number] => [Number(m[1]), Number(m[2])]).filter(([a, b]) => a >= 0 && b <= 24 && b > a).sort((x, y) => x[0] - y[0]), out: [number, number][] = [];
  for (const b of all) { const last = out.at(-1); if (last && b[0] <= last[1]) last[1] = Math.max(last[1], b[1]); else out.push([b[0], b[1]]); }
  return out;
}
/** The hours somebody can come: from start to end without the breaks. */
export function openHours(start: number, end: number, breaks: [number, number][] = []): [number, number][] {
  let open: [number, number][] = [[start, end]];
  for (const [a, b] of breaks) open = open.flatMap(([x, y]): [number, number][] => (b <= x || a >= y ? [[x, y]] : [[x, Math.min(a, y)], [Math.max(b, x), y]].filter(([p, q]) => q > p) as [number, number][]));
  return open;
}
/** The viewing rules of one listing: its own days and hours over the general ones. */
export function rulesFor(rules: ViewingRules, p: Partial<Visits> | null | undefined): ViewingRules {
  if (!p) return rules;
  const days = daysOf(p.viewingDays), start = p.viewingStart ?? rules.start, end = p.viewingEnd ?? rules.end;
  return { ...rules, days: days.length ? days : rules.days, start, end: end > start ? end : Math.min(24, start + 1), breaks: breaksOf(p.viewingBreaks), ...(p.viewingByTeam ? { selfBooking: false } : {}) };
}
const DAY: Record<Lang, string[]> = { ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"], en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] };
/** "الأحد إلى الخميس", "Sunday to Thursday and Saturday": days in a row are named by their first and last. */
export function daysSay(days: number[], lang: Lang): string {
  if (days.length === 7) return lang === "ar" ? "كل أيام الأسبوع" : "every day";
  const set = new Set(days), runs: number[][] = [];
  for (let d = 0; d < 7; d++) {
    if (!set.has(d) || set.has((d + 6) % 7)) continue;
    const run = [d];
    while (set.has((run.at(-1)! + 1) % 7) && run.length < 7) run.push((run.at(-1)! + 1) % 7);
    runs.push(run);
  }
  const say = runs.map((r) => (r.length > 2 ? `${lang === "ar" ? "من " : ""}${DAY[lang][r[0]]} ${lang === "ar" ? "إلى" : "to"} ${DAY[lang][r.at(-1)!]}` : r.map((d) => DAY[lang][d]).join(lang === "ar" ? " و" : " and ")));
  return say.join(lang === "ar" ? " و" : " and ");
}
export const hourSay = (h: number, lang: Lang) => { const x = h % 24, n = x % 12 || 12;
  return lang === "en" ? `${n} ${x < 12 ? "am" : "pm"}` : `${n} ${x < 12 ? (x === 0 ? "منتصف الليل" : "الصبح") : x < 15 ? "الظهر" : x < 18 ? "العصر" : "المساء"}`; };
/** "من 9 الصبح إلى 1 الظهر، ومن 4 العصر إلى 9 المساء": the hours one can come, the breaks left out without a word about them. */
export const hoursSay = (r: Pick<ViewingRules, "start" | "end" | "breaks">, lang: Lang) => openHours(r.start, r.end, r.breaks).map(([a, b]) => (lang === "ar" ? `من ${hourSay(a, lang)} إلى ${hourSay(b, lang)}` : `${hourSay(a, lang)} to ${hourSay(b, lang)}`)).join(lang === "ar" ? "، و" : " and ");
/** When this listing can be seen, in words. */
export function viewingSay(p: Visits & Pick<Listing, "viewingNoteAr" | "viewingNoteEn">, rules: ViewingRules, lang: Lang): string {
  const note = ((lang === "ar" ? p.viewingNoteAr || p.viewingNoteEn : p.viewingNoteEn || p.viewingNoteAr) ?? "").trim(), r = rulesFor(rules, p), own = daysOf(p.viewingDays).length || p.viewingStart != null || p.viewingEnd != null || !!r.breaks?.length;
  const when = `${daysSay(r.days, lang)}${lang === "ar" ? "، " : ", "}${hoursSay(r, lang)}`;
  const base = p.viewingByTeam ? (lang === "ar" ? `بموعد ينسقه لك فريق عقار${own ? ` (${when})` : ""}` : `by an appointment our team arranges for you${own ? ` (${when})` : ""}`)
    : lang === "ar" ? `${when}، بموعد مسبق` : `${when}, by appointment`;
  return note ? `${base}\n${note}` : base;
}

// ---- The message -----------------------------------------------------------------------------------------------------
const KIND: Record<string, string> = { apartment: "شقة", villa: "فيلا", land: "أرض", building: "بناية", shop: "محل", office: "مكتب", warehouse: "مخزن", showroom: "معرض", room: "غرفة", commercial: "مساحة تجارية", other: "عقار" };
const KIND_EN: Record<string, string> = { commercial: "Commercial space", other: "Property" };
/** Said with a feminine word ("شقة مؤثثة"). */
const SHE = /^(?:apartment|villa|land|building|room|commercial)$/i;
const count = (n: number, one: string, two: string, few: string, many: string) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);
/** "شقة للإيجار في الموالح", or the listing's own name. */
export function listingName(p: Pick<Listing, "kind" | "purpose" | "titleAr" | "titleEn">, area: Named, lang: Lang): string {
  const own = lang === "ar" ? p.titleAr || p.titleEn : p.titleEn || p.titleAr;
  if (own) return own;
  const place = area ? (lang === "ar" ? area.nameAr || area.nameEn : area.nameEn || area.nameAr) : "", k = p.kind.toLowerCase();
  return lang === "ar" ? `${KIND[k] ?? p.kind} ${p.purpose === "rent" ? "للإيجار" : p.purpose === "sale" ? "للبيع" : "للبيع أو الإيجار"}${place ? ` في ${place}` : ""}`
    : `${KIND_EN[k] ?? p.kind} for ${p.purpose === "rent" ? "rent" : p.purpose === "sale" ? "sale" : "sale or rent"}${place ? ` in ${place}` : ""}`;
}
/** The link of its place on Google Maps: its exact point when that is shown, else the link the team gave for it. */
export const mapLink = (p: Pick<Listing, "lat" | "lng" | "showExactLocation" | "mapUrl">) => (p.lat != null && p.lng != null && p.showExactLocation ? `https://www.google.com/maps?q=${p.lat},${p.lng}` : linkList(p.mapUrl)[0] ?? null);

const PRICE_LINE = /^(?:سعر|السعر|الإيجار|price|rent|asking)(?:\s+\S+)?\s*[:：]/i;
/** Fits one WhatsApp message (4,096 letters) with room for our words above and below it. */
const LONGEST = 3_300;
export function fullMessage(p: Listing, where: { area: Named; wilayat?: Named; photos: number }, rules: ViewingRules, lang: Lang): string {
  const ar = lang === "ar", text = splitListingText(describe(p, lang)), page = listingPage(p.code, lang), omr = (n: number) => (ar ? `${money(n)} ر.ع` : `OMR ${money(n)}`);
  const title = `🏡 ${listingName(p, where.area, lang)} (${p.code})`;
  const about = [...text.intro, ...text.more].flatMap((x) => x.split("\n")).filter((x) => x.trim());
  // ("سعر البيع: 220,000 ر.ع (غير قابل للتفاوض)": the number is the listing's own field; only what it says beside it is kept.)
  const beside = about.filter((x) => PRICE_LINE.test(x)).map((x) => /\(([^()\d]{3,60})\)/.exec(x)?.[1]).find((x) => x && !(p.negotiable && /تفاوض|نهائي|ثابت|negotia|final|fixed/iu.test(x)));
  // Its fields speak first; of the description only what they don't say stays, each thing once.
  const named = [where.area, where.wilayat].flatMap((x) => (x ? [x.nameAr, x.nameEn] : [])), places = [...new Set(named.flatMap((x) => [x, listNames(x)]))].filter(Boolean);
  const own = onlyNew(about.filter((x) => !PRICE_LINE.test(x)).map(listNames), text.offers, { kind: p.kind, price: [p.rentPrice, p.salePrice], bedrooms: p.bedrooms, bathrooms: p.bathrooms, sizeSqm: p.sizeSqm, furnished: p.furnished, places }), rest = own.lines;
  const price = [p.purpose !== "rent" && p.salePrice ? `${omr(p.salePrice)}${p.purpose === "sale_or_rent" ? (ar ? " للبيع" : " to buy") : ""}` : "", p.purpose !== "sale" && p.rentPrice ? `${omr(p.rentPrice)} ${ar ? "شهرياً" : "a month"}` : ""].filter(Boolean).join(ar ? "، أو " : ", or ");
  const specs = ar
    ? [p.bedrooms ? count(p.bedrooms, "غرفة نوم", "غرفتين نوم", "غرف نوم", "غرفة نوم") : "", p.bathrooms ? count(p.bathrooms, "دورة مياه", "دورتين مياه", "دورات مياه", "دورة مياه") : "", p.sizeSqm ? `المساحة: ${money(p.sizeSqm)} م²` : "", p.floor != null ? `الطابق: ${p.floor}` : "", furnishingName(p.furnished, "ar", SHE.test(p.kind))]
    : [p.bedrooms ? `${p.bedrooms} bedroom${p.bedrooms > 1 ? "s" : ""}` : "", p.bathrooms ? `${p.bathrooms} bathroom${p.bathrooms > 1 ? "s" : ""}` : "", p.sizeSqm ? `Size: ${money(p.sizeSqm)} m²` : "", p.floor != null ? `Floor: ${p.floor}` : "", furnishingName(p.furnished, "en")];
  const terms = termsShown(p, lang), map = mapLink(p), photos = linkList(p.photoLinks), videos = linkList(p.mediaLinks);
  // (The title names the area already, unless the listing has a name of its own.)
  const titled = !(p.titleAr || p.titleEn), beyond = newPlace(listNames(text.location ?? ""), places, lang);
  const place = [titled ? null : where.area, where.wilayat].map((x) => (x ? (ar ? x.nameAr || x.nameEn : x.nameEn || x.nameAr) : "")).filter((x, i, a) => x && a.indexOf(x) === i && !(titled && where.area && [where.area.nameAr, where.area.nameEn].includes(listNames(x)))).join(ar ? "، " : ", ");
  const list = (head: string, items: string[]) => (items.length ? `${head}\n${items.map((x) => `• ${x}`).join("\n")}` : "");
  const build = (features: { heading: string | null; items: string[] }[], more: string[]) => [
    [title, ...more].join("\n"),
    `💰 ${ar ? "السعر" : "Price"}: ${price || (ar ? "عند الطلب" : "on request")}${beside ? ` (${beside})` : ""}`,
    list(ar ? "📐 المواصفات" : "📐 At a glance", specs.filter(Boolean)),
    ...features.map((f) => list(`✨ ${f.heading ?? (ar ? "المميزات" : "Features")}`, f.items)),
    list(p.purpose === "sale" ? (ar ? "📝 شروط البيع" : "📝 Terms") : ar ? "📝 شروط العقد والدفع" : "📝 Contract and payment", terms),
    `🗓️ ${ar ? "مواعيد المعاينة" : "Viewings"}: ${viewingSay(p, rules, lang)}`,
    `📍 ${ar ? "الموقع" : "Location"}: ${[place, beyond].filter(Boolean).join(ar ? "، " : ", ") || (map ? (ar ? "على الخريطة" : "on the map") : ar ? "نرسله لك مع موعد المعاينة" : "sent with your viewing")}${map ? `\n${map}` : place || beyond ? `\n${ar ? "نرسل لك النقطة على الخريطة مع موعد المعاينة" : "We send you the exact spot with your viewing"}` : ""}`,
    // (No links of photos given: the page's own gallery is one.)
    photos.length || where.photos ? [ar ? "📷 روابط الصور" : "📷 Photo links", ...(photos.length ? photos : [`${page}#photos`])].join("\n") : "",
    videos.length ? [ar ? "🎥 روابط الفيديو" : "🎥 Video links", ...videos].join("\n") : "",
    `🔗 ${ar ? "رابط الإعلان" : "The listing"}\n${page}`,
  ].filter(Boolean).join("\n\n");
  let features = own.lists.map((f) => ({ ...f, items: [...f.items] })), more = rest, out = build(features, more);
  // A very long description: the last points go, its page has them all.
  while (out.length > LONGEST && (features.length || more.length)) {
    if (more.length > 1) more = more.slice(0, -1);
    else if (features.length) { features.at(-1)!.items.pop(); features = features.filter((f) => f.items.length); }
    else more = [];
    out = build(features, more);
  }
  return out;
}

const CARD = /🏡[^\n]*\(([A-Z][A-Z0-9]*-[A-Z]?\d+)\)[\s\S]*?🔗[^\n]*\n\s*(https?:\S+)/g;
/** The listings whose complete message is in this text. */
export const fullIn = (t: string) => [...t.matchAll(CARD)].map((m) => m[1]);
/** Our earlier complete messages as the AI reads them: that it was sent, not its words (today's data is given beside it). */
export const shortCards = (t: string) => t.replace(CARD, (_, code: string, link: string) => `(sent: everything about ${code}) ${link}`);
