// Every fact once. A listing's description often says again what its own fields say (the price, furnishing, rooms, size, offer, place),
// in other words. In the complete message the fields speak, and of the description only what is new stays; the same for the lines
// written above the message and for the answers after it.
import { FURNISHED_WORD, furnishingOf } from "./furnishing";
import { latinDigits } from "./text";

type Lang = "ar" | "en";
export type Known = { kind: string; price: (number | null)[]; bedrooms: number | null; bathrooms: number | null; sizeSqm: number | null; furnished: string | null; /** its area and wilayat, in both languages */ places: string[] };

const flat = (t: string) => latinDigits(t).toLowerCase().replace(/[\u064B-\u0652ـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة(?![\p{L}])/gu, "ه").replace(/ى(?![\p{L}])/gu, "ي").replace(/[’']/g, "");
const words = (t: string) => (flat(t).replace(/(?<=\d)[,٬](?=\d{3})/g, "").match(/[\p{L}\d]+/gu) ?? []);
/** The words that carry something, without the small ones and their prefixes. */
const SMALL = new Set("في من مع على الى و او كل هذه هذا هي هو وهي بها فيها فيه عن ب ل a an the in on of for with and or its is are has to at by".split(" "));
const root = (w: string) => w.replace(/^(?:وال|بال|لل|ال|و(?=\p{L}{3})|ب(?=\p{L}{4}))/u, "").replace(/(?<=[a-z]{3})s$/, "");
const carry = (t: string) => words(t).filter((w) => !SMALL.has(w)).map(root).filter(Boolean);

const KIND_WORDS: Record<string, string> = { apartment: "شقه شقق apartment flat", villa: "فيلا فله villa", land: "ارض land plot", building: "بنايه عماره building", shop: "محل shop", office: "مكتب office", warehouse: "مخزن مستودع warehouse", showroom: "معرض showroom", room: "غرفه room", commercial: "" };
/** Words that say nothing alone once the facts are taken out of a line. */
const EMPTY = "بالكامل كامل كامله شهري شهريا بالشهر الشهر الشهري سعر السعر ايجار الايجار مساحه المساحه بمساحه الاجماليه سكني سكنيه تجاري عقار العقار وهي مسقط fully month monthly price rent size area total property muscat approx about حوالي ر ع omr rial ريال عماني".split(" ").map(root);
const FURN = new RegExp(`(?:(?:غير|شبه|نصف)\\s+)?${FURNISHED_WORD}(?:\\s+بالكامل)?|\\b(?:fully |semi[- ]?|partly |un-?)?furnished\\b`, "giu");
const NUM = "(\\d[\\d,٬]*(?:\\.\\d+)?)", n = (t: string) => Number(t.replace(/[,٬]/g, ""));
const PRICE = new RegExp(`(?:\\bOMR\\s*)?${NUM}\\s*(?:ر\\.?\\s?ع\\.?|ريال(?:\\s*عماني)?|OMR\\b|rials?\\b)?(?:\\s*(?:شهري[\\u0600-\\u065F]*|بالشهر|في الشهر|(?:a|per)\\s+month|\\/\\s*month|monthly))?`, "giu");
const SIZE = new RegExp(`${NUM}\\s*(?:م²|م2|متر(?:\\s*مربع)?|m²|m2|sqm|square met\\S+)`, "giu"), PLOT = /[أا]رض|\bland\b|\bplot\b/iu;
const BEDS = /^\s*(?:\d+(?:\s*\+\s*\d+)?\s+)?(?:غرف[ةه]?|غرفتا|غرفتان|غرفتين)\s+(?:ال)?نوم|^\s*(?:\d+(?:\s*\+\s*\d+)?|one|two|three|four|five)\s+bed\s?rooms?/iu;
const BATHS = /^\s*(?:\d+\s+)?(?:(?:دورات|دور[ةه]|دورتا|دورتان|دورتين)\s+(?:ال)?مياه|حمام(?:ات|ين)?)|^\s*(?:\d+|one|two|three|four|five)\s+bath\s?rooms?/iu;
const OFFER = /(?<![\p{L}])(?:للإيجار|للايجار|للبيع)(?![\p{L}])|\b(?:for|to)\s+(?:rent|sale|let|buy)\b/giu;
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const tidy = (t: string) => t.replace(/\(\s*\)/g, "").replace(/\s{2,}/g, " ").replace(/\s+([.،,:)])/g, "$1").replace(/^[\s،,.:؛;|]+/, "").replace(/[\s،,:؛;|]+$/, "").trim();
const upper = (t: string) => t.replace(/^[a-z]/, (c) => c.toUpperCase());

/** One sentence of the description without what the fields say already; "" when nothing new is left. */
function fresh(sentence: string, k: Known, opening: boolean): string {
  const own = new Set([...(KIND_WORDS[k.kind.toLowerCase()] ?? "").split(" ").filter(Boolean).map(root), ...EMPTY]);
  const empty = (t: string) => carry(t).every((w) => own.has(w));
  const names = [...new Set([...k.places, "مسقط", "Muscat"])].filter((x) => x && x.length > 2).sort((a, b) => b.length - a.length).map((x) => esc(flat(x)).replace(/ا/g, "[اأإآ]").replace(/ه(?![\p{L}])/gu, "[هة]").replace(/ي(?![\p{L}])/gu, "[يى]"));
  const place = new RegExp(`(?:(?<![\\p{L}])(?:في|in)\\s+)?(?<![\\p{L}])(?:${names.join("|")})(?![\\p{L}])`, "giu");
  const parts = sentence.split(/(،|,(?!\d)|[;؛|]|:(?!\/\/))/), kept: { text: string; sep: string; /** a label waiting for what it names */ soft?: boolean }[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const raw = parts[i], label = i > 1 && parts[i - 1] === ":" ? kept.at(-1) : undefined;
    let t = raw, sized = false;
    t = t.replace(PRICE, (m, v: string) => (/ر\.?\s?ع|ريال|OMR|rial/iu.test(m) && k.price.some((p) => p != null && p === n(v)) ? " " : m));
    if (k.sizeSqm != null && !(PLOT.test(`${label?.text ?? ""} ${raw}`) && k.kind.toLowerCase() !== "land")) t = t.replace(SIZE, (m, v: string) => { if (n(v) !== k.sizeSqm && !label?.soft) return m; sized = true; return " "; });
    if (k.bedrooms != null && BEDS.test(t)) { const rest = t.replace(BEDS, "").trim(); t = /^(?:مع|ب|و|\()/u.test(rest) ? `${k.bedrooms === 1 ? "غرفة" : "غرف"} النوم ${rest}` : /^(?:with|and|\()/i.test(rest) ? `Bedroom${k.bedrooms === 1 ? "" : "s"} ${rest}` : rest; }
    if (k.bathrooms != null && BATHS.test(t)) { const rest = t.replace(BATHS, "").trim(); t = !/\p{L}/u.test(rest) ? "" : /\p{Script=Arabic}/u.test(rest) ? `دورات المياه ${rest}` : `Bathrooms ${rest}`; }
    t = t.replace(/^\s*each with/i, "Each bedroom with");
    if (opening || empty(t.replace(OFFER, " "))) t = t.replace(OFFER, " ");
    if (opening || empty(t.replace(place, " "))) t = t.replace(place, " ");
    // ("A fitted kitchen, furnished" is the kitchen's; "a fully furnished room" is the field's.)
    if (furnishingOf(k.furnished) && empty(t.replace(FURN, " "))) t = "";
    if (empty(t)) {
      // (The label of a size or of a price that went goes with it.)
      if (label && (sized || label.soft)) kept.pop();
      if (parts[i + 1] === ":") kept.push({ text: raw, sep: kept.length ? parts[i - 1] ?? "" : "", soft: true });
      continue;
    }
    kept.push({ text: t === raw ? raw : tidy(t), sep: kept.length ? parts[i - 1] ?? "" : "" });
  }
  const line = kept.map((x) => (x.sep ? `${x.sep === "|" ? " |" : x.sep} ${x.text.trim()}` : x.text)).join("");
  return empty(line) ? "" : upper(tidy(line));
}
const sentencesIn = (t: string) => t.split(/(?<=[.!؟?])\s+(?=[\p{L}\d(])/u);

/** Is everything this line says already in one of the others? */
const within = (line: string, others: string[]) => { const mine = carry(line); return mine.length > 0 && others.some((o) => { const has = new Set(carry(o)); return mine.every((w) => has.has(w)); }); };

export type Part = { heading: string | null; items: string[] };
/** The description's own lines and lists, without what the listing's fields say and without anything twice. */
export function onlyNew(lines: string[], lists: Part[], k: Known): { lines: string[]; lists: Part[] } {
  const say = lines.map((l, i) => sentencesIn(l).map((s, j) => fresh(s, k, i === 0 && j === 0)).filter(Boolean).map((s) => (/[.!؟?]$/.test(s) ? s : `${s}.`)).join(" ")).filter(Boolean).filter((l, i, all) => !within(l, all.slice(0, i)));
  const items = lists.map((p) => ({ ...p, items: p.items.map((x) => fresh(x, k, false)).filter(Boolean) })), all = items.flatMap((p) => p.items);
  const seen: string[] = [];
  const left = items.map((p) => ({ ...p, items: p.items.filter((x) => {
    const others = all.filter((o) => o !== x), longer = others.filter((o) => carry(o).length > carry(x).length);
    if (within(x, [...say, ...seen, ...longer])) return false;
    seen.push(x);
    return true;
  }) })).filter((p) => p.items.length);
  return { lines: say.map((l) => l.replace(/\.$/, (d) => (/\s/.test(l) ? d : ""))), lists: left };
}
/** "الخوض، خلف محطة المها" beside "الخوض، السيب": only the part that is new. */
export const newPlace = (t: string, places: string[], lang: Lang) => { const had = places.map((x) => carry(x).join(" ")).filter(Boolean);
  return tidy(t.replace(/\.\s*$/, "").split(/،|,/).map((x) => x.trim()).filter((x) => x && !had.includes(carry(x).join(" "))).join(lang === "ar" ? "، " : ", ")); };

// ---- Around the message, and after it ------------------------------------------------------------------------------------------
const TOPICS: { ask: RegExp; said: (clause: string, card: string) => boolean }[] = [
  { ask: /سعر|بكم|كم\s*(?:ال)?[إا]يجار|غالي|رخيص|[أا]رخص|ميزاني|تفاوض|خصم|تنزل|ينزل|ريال|price|how much|rent is|cost|expensive|cheap|budget|negotia|discount|offer|OMR/iu,
    said: (c, card) => { const line = /💰[^\n]*/u.exec(card)?.[0] ?? ""; const mine = [...line.matchAll(new RegExp(NUM, "g"))].map((m) => n(m[1])).filter((x) => x >= 20); return [...c.matchAll(new RegExp(`${NUM}\\s*(?:ر\\.?\\s?ع|ريال|OMR|rial)|OMR\\s*${NUM}`, "giu"))].some((m) => mine.includes(n(m[1] ?? m[2]))); } },
  { ask: /[أا]ثاث|مفروش|م[ؤو]?ثث|فرش|furni/iu, said: (c, card) => { const f = furnishingOf(c); return !!f && f === furnishingOf(/📐[\s\S]*?(?=\n\n)/u.exec(card)?.[0]); } },
  { ask: /غرف|كم حمام|دور[ةا]ت? مياه|bed\s?room|bath\s?room|\brooms?\b/iu, said: (c, card) => { const spec = flat(/📐[\s\S]*?(?=\n\n)/u.exec(card)?.[0] ?? ""), m = /(?:\d+|غرفتين|دورتين)\s*(?:غرف[ةه]?\s*)?(?:نوم|دورات|دورة|مياه|bedrooms?|bathrooms?)|\d+\s*(?:غرف|دورات|bed|bath)/iu.exec(c)?.[0]; return !!m && spec.includes(flat(m)); } },
  { ask: /مساح|كم متر|حجم|size|big|sqm|m²/iu, said: (c, card) => [...c.matchAll(SIZE)].some((m) => new RegExp(`(?:المساحة|Size): ${m[1]} `).test(card)) },
];
/** A feature of the message word for word ("تشطيبات فندقية"). */
const copies = (clause: string, card: string) => { const c = ` ${carry(clause).join(" ")} `; return [...card.matchAll(/^• (.+)$/gmu)].some((m) => { const w = carry(m[1]); return w.length >= 2 && w.length <= 6 && c.includes(` ${w.join(" ")} `); }); };
/** What we write around the complete message, or after it, without the facts it gives already, unless they ask for that one. `above`: right over the message, where the price and its features stand a line below in any case. */
export function withoutKnown(sentence: string, card: string, asks: string, above = false): string {
  const parts = sentence.split(/(،|,(?!\d))/), again = (c: string) => TOPICS.some((t, i) => (above && i === 0 ? !/غالي|تفاوض|خصم|ميزاني|expensive|negotia|discount|budget/iu.test(asks) : !t.ask.test(asks)) && t.said(c, card)) || (above && copies(c, card));
  // ("نعم، فيها مسبح": the answer to what they asked, also when the message lists it.)
  if (/^\s*(?:(?:إي|اي)\s+)?(?:نعم|أيوه|ايوه)(?![\p{L}])|^\s*yes\b/iu.test(sentence) && /[؟?]/.test(asks)) return sentence;
  const at = parts.findIndex((c, i) => i % 2 === 0 && again(c));
  if (at < 0) return sentence;
  const first = parts.slice(0, Math.max(0, at - 1)).join("").trim();
  return carry(first).length >= 3 ? `${first}${/[.!؟?]\s*$/.exec(sentence)?.[0].trim() ?? "."}` : "";
}
