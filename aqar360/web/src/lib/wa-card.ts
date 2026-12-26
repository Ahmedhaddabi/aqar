// The complete message about a property and the words around it. The client asked (26 December) that a question about a property
// is answered with everything at once, in one tidy message: the facts are written by listing-message.ts from the listing's own
// fields, the AI only writes the warm line above them. Decided here: when it goes, for which listing, and what stands around it.
import { fullIn } from "./listing-message";
import { withoutKnown } from "./once";

type Lang = "ar" | "en";
const w = (body: string) => new RegExp(`(?<![\\p{L}])(?:${body})(?![\\p{L}])`, "iu");

/** They want all of it, or the message again: "كل التفاصيل في رسالة وحدة", "عشان احولها لصاحبي", "send me everything". */
const ALL_OF_IT = new RegExp([
  "(?<![\\p{L}])(?:كل|جميع|كامل)\\s*(?:ال)?(?:تفاصيل|معلومات|بيانات|شي عن)", "(?:ال)?(?:تفاصيل|معلومات|بيانات)\\s*(?:كلها|كامل[ةه]?|مر[ةه] ثاني[ةه]|من جديد)", "رسال[ةه]\\s*(?:وحد[ةه]|واحد[ةه]|كامل[ةه])",
  "(?:احول|أحول|[اأ]حو[ّ]?ل|ارسل|أرسل|اطرش|اشارك|أشارك)[\\p{L}]*\\s*(?:ل|حق|مع)\\s*(?:صاحب|صديق|زوج|[أا]هل|[أا]خ|ربع|حد|شخص)", "(?:ارسل|أرسل|عطني|عطيني|طرش|ابعث|[اأ]رسلي)[\\p{L}]*\\s*(?:لي\\s*)?(?:ال)?تفاصيل",
  "\\b(?:all|full|complete)\\s+(?:the\\s+)?(?:details|info|information)\\b", "\\beverything (?:about|on|in one)\\b", "\\b(?:one|single) message\\b", "\\bforward\\b", "\\bsend (?:me )?(?:the |its )?(?:details|info)\\b", "\\bdetails again\\b"].join("|"), "iu");
/** About what a property is: its price, size, photos, place, terms. */
const DETAIL = new RegExp(`${w("(?:و|ب|ال|بال|لل|عن\\s)?(?:تفاصيل|تفصيل|معلومات|مواصفات|مميزات|سعر|سعرها|سعره|[أا]سعار|بكم|كم|صور|صوره|صورها|فيديو|فيديوهات|موقع|موقعها|موقعه|لوكيشن|وين|مساح[ةه]|مساحتها|مساحته|غرف|شروط|عقد|دفع|شيك|شيكات|متوفر[ةه]?|متاح[ةه]?|موجود[ةه]?|[إا]يجارها|[إا]يجاره|details?|info|information|price|cost|how much|photos?|pictures?|videos?|location|where|size|terms|contract|available)").source}`, "iu");
/** To see it, and nothing else asked. */
const VISIT = w("(?:ال|لل)?معاين[ةه]|[أا]عاين(?:ها|ه)?|[أا]شوفها|[أا]شوفه|موعد|مواعيد|[أا]حجز|[أا]زور(?:ها|ه)?|viewing|visit|appointment|book|see it");
/** Their own property, a wish to be told, or a matter that is not about one of ours. */
const NOT_OURS = new RegExp(`${w("شقتي|فيلتي|بيتي|[أا]رضي|محلي|عقاري|عندي (?:شق[ةه]|فيل[اه]|[أا]رض|محل|بيت|عقار|غرف[ةه]|بناي[ةه])|[أا]سو[ّ]?ق|تسو[ّ]?قو?ن?|my (?:flat|villa|property|house|apartment|land|shop)").source}|\\bI (?:own|have) an? (?:flat|villa|property|house|apartment|land|shop)`, "iu");
/** Only chatting, or asking what we think of the market: no property is meant. */
const NOT_THAT = /(?<![\p{L}])(?:ما طلبت|ما س[أا]لت|[اأ]سولف|سوالف|[أا]دردش|دردش[ةه]|(?:ت|ن)?نصح(?:ني|وني|ك)?|(?:(?:ال)?[أا]سعار|السوق)[^\n]{0,25}(?:تنزل|ينزل|ترتفع|يرتفع|تزيد|تطيح|تهبط))(?![\p{L}])|\b(?:just chatting|didn'?t ask|prices? (?:to )?(?:fall|drop|rise|go (?:up|down))|do you (?:recommend|advise))\b/iu;
const TURNED_DOWN = /(?<![\p{L}])(?:ما|مب|مو|مش)\s+(?:[أا]ب(?:ا|ي|غى|غا)|[أا]ريد|عجب|ناسب|يناسب|مناسب|مهتم)|(?<![\p{L}])(?:خلاص|غيره[ام]?|غيرهم)(?![\p{L}])|\b(?:not interested|don'?t (?:want|like)|no thanks|another one|something else|others?)\b/iu;

/** "غالية علي", "that's a bit expensive": they want to be understood, not every detail of it again. */
const TOO_DEAR = /(?<!(?<![\p{L}])يا )(?<![\p{L}])(?:غالي[ةه]?|غالين|غاليات|مرتفع[ةه]?|فوق (?:ميزانيتي|قدرتي))(?![\p{L}])|\b(?:expensive|pricey|too much|over (?:my|our) budget|can'?t afford)\b/iu;

/** Asking after them is a greeting, no question. */
const HOW_ARE_YOU = /شحال|علوم(?:ك|كم)|[أا]خبار(?:ك|كم)|كيف(?:ك| حال)|\bhow are you\b/iu;
/** Management's rule: never several questions in one message. The first one at the end stays, the ones after it go. */
export function oneQuestion(text: string): string {
  const paras = text.split(/\n\s*\n/), last = paras.at(-1) ?? "";
  if (/https?:|^\s*(?:[-•]|\d+[.)])/mu.test(last)) return text;
  const parts = last.split(/(?<=[؟?][\p{Extended_Pictographic}\uFE0F\s]*)\s+(?=[\p{L}«"])/u), first = parts.findIndex((x) => /[؟?]/.test(x) && !HOW_ARE_YOU.test(x));
  if (first < 0) return text;
  // ("تبا إيجار ولا شراء؟ وكم الميزانية؟")
  const kept = parts.filter((x, i) => i <= first || !/[؟?]/.test(x));
  // ("كم غرفة تبا، ولكم شخص البيت؟")
  const Q = "(?:كم|لكم|لمن|متى|وين|ايش|إيش|أي|اي|هل|وش)(?![\\p{L}])";
  const two = new RegExp(`(^|[.!؟?\\n]\\s*)(${Q}[^\\n،؟?]{3,80})[،,]\\s*و(?=${Q})[^\\n؟?]{3,80}[؟?]`, "u");
  kept[first] = kept[first].replace(two, "$1$2؟");
  paras[paras.length - 1] = kept.join(" ");
  return paras.join("\n\n");
}
export const asksAll = (t: string) => ALL_OF_IT.test(t);
const codesIn = (t: string) => [...new Set([...t.matchAll(/\/properties\/([\w-]+)/g), ...t.matchAll(/\b(AQ-[A-Z]?\d+)\b/gi)].map((m) => m[1].toUpperCase()))];
/** The listings whose complete message this customer already has. */
export const cardsSent = (ours: string[]) => new Set(ours.flatMap(fullIn).map((c) => c.toUpperCase()));

export type CardAsk = {
  /** What the customer wrote since our last reply. */ asks: string; /** The AI's reply, null before it is written. */ reply: string | null;
  /** Codes of the listings available now. */ ours: string[]; sent: Set<string>;
  /** The one listing their words name. */ named?: string | null; /** The one the chat is about. */ focus?: string | null;
  /** What they ask for is not among ours: no other one goes out in full in its place. */ gap?: boolean; /** The one we offered instead, once they said yes to its details. */ yes?: string | null;
};
/** The listing whose complete message belongs in this reply, or null. */
export function cardFor(o: CardAsk): string | null {
  const ours = new Set(o.ours.map((c) => c.toUpperCase())), again = asksAll(o.asks), detail = again || DETAIL.test(o.asks);
  const ok = (c?: string | null) => { const u = c?.toUpperCase(); return u && ours.has(u) && (again || !o.sent.has(u)) ? u : null; };
  if (o.yes && ours.has(o.yes.toUpperCase())) return o.yes.toUpperCase();
  if (o.gap) return null;
  if (NOT_OURS.test(o.asks) || NOT_THAT.test(o.asks) || (!again && TOO_DEAR.test(o.asks)) || (VISIT.test(o.asks) && !detail)) return null;
  const said = o.reply === null ? [] : codesIn(o.reply).filter((c) => ours.has(c));
  // (Two or more listings are named: that is a list to choose from. The one chosen next gets its message.)
  if (said.length > 1 && !(again && o.named)) return null;
  if (said.length === 1 && !(again && o.named)) {
    // They turn one down or ask for others: a listing they already spoke of is not pushed again.
    return TURNED_DOWN.test(o.asks) && said[0] === o.focus?.toUpperCase() ? null : ok(said[0]);
  }
  if (!detail || TURNED_DOWN.test(o.asks)) return null;
  return ok(o.named) ?? (again || o.reply !== null ? ok(o.focus) : null);
}

const EXTRA = /\(sent: everything about [^)]*\)\s*(?:https?:\S+)?/gi;
/** Our own note about an earlier complete message, copied by the AI into its reply: never sent. */
export const withoutNotes = (t: string) => t.replace(EXTRA, "").replace(/\n{3,}/g, "\n\n").trim();

const OFFERS_CARD = /(?:[أا]رسل|نرسل|[أا]طرش|[أا]عطيك|تشوف|send|share|see)[^؟?\n]{0,30}(?:صور|تفاصيل|موقع|فيديو|رابط|photos?|details|location|videos?|link)|(?:صور|تفاصيل|photos?|details)[^؟?\n]{0,12}[؟?]/iu;
/** "كل التفاصيل فوق": the message goes again, so nothing is above. */
const ABOVE = /(?<![\p{L}])(?:فوق|[أا]علاه|سبق و?(?:[أا]رسل))(?![\p{L}])|\b(?:above|already sent|earlier message)\b/iu;
const HELLO = /^\s*(?:و?عليكم السلام(?: ورحم[ةه] الله)?(?: وبركاته)?|هلا(?: والله)?|[أا]هل[اًا]+(?: وسهل[اًا]+)?|مرحبا|حي[ّ]?اك الله|hello|hi|welcome)(?: (?:فيك|بك|فيكم))?(?![\p{L}])[\s،,!.]*/iu;
/** Says what is not as they asked ("ما عندنا بـ 5 غرف، الأقرب…", "for sale, not rent"): never left out. */
const DIFFERS = /(?<![\p{L}])[وف]?(?:ما|مو|مب|مش|لا|بس|لكن|غير|[أا]قرب|بدل)(?![\p{L}])|\b(?:no|not|the only|but|closest|nearest|instead|\w+n[’']t)\b/iu;
const POINTS_DOWN = /(?:هذ[يه]|هذه|تفضل|[إا]ليك|here (?:is|are)|below)[^\n]{0,40}(?:تفاصيل|معلومات|details|everything|information)/iu;
/** "وهذا رابط الإعلان 👇", at the end of a sentence: the links stand in the message below. */
const LINK_BELOW = /[،,]?\s*و?(?:(?:هذا|هذي|هذه|هذيل|تفضل)\s+(?:هو\s+)?(?:ال)?(?:رابط|روابط)|(?:and )?here(?:'s|’s| is| are) (?:the|its|their) (?:\w+ )?links?)[^\n.،,!؟?:：]{0,60}[:：]?\s*👇?\s*$/iu;
/** "إذا حاب ترتب معاينة، خبرني": the question under the message already offers it. */
const OFFERS = /^(?:و?(?:إذا|اذا|لو)(?![\p{L}])[^\n]*(?:خبر|قول|كلم|راسل|حاضر|موجود|اكتب)|(?:if you|let me know|feel free)\b)/iu;
/** Who it is for and nothing else ("الشقة في الموالح للعوائل بس."). */
const ONLY_FOR = /^(?:ال|the\b)[^\n.،,]{3,70}(?:للعوائل|للطالبات والموظفات|for families|for women)[^\n.،,]{0,30}\.?$/iu, WHO = /عوائل|عائل|عايل|عزاب|طالب|موظف|بنات|رجال|شباب|famil|bachelor|single|women|girls|student|men\b/iu;
/** Does the message below say itself that it is only for them? */
const saysWho = (card: string, x: string) => (/عوائل|famil/iu.test(x) ? /(?:للعوائل|للعائلات|families)\s*(?:فقط|بس|only)/iu : /(?:للطالبات|للموظفات|للنساء|women|female)[^\n)]{0,40}(?:فقط|بس|only)/iu).test(card);
/** "متوفرة؟", "is it available?" (not on a certain day or hour): only what is available has a message here, so the answer is yes. */
const STILL_THERE = /(?<![\p{L}])(?:متوفر|متاح|موجود)[ةه]?(?![\p{L}])|\b(?:still )?available\b/iu, AT_A_TIME = /\d|day\b|tomorrow|tonight|week|month|(?<![\p{L}])(?:اليوم|باكر|بكر[ةه]|ساع[ةه]|الساع[ةه]|موعد|معاين[ةه]|شهر|[اأ]سبوع|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمع[ةه]|السبت)(?![\p{L}])/iu;
/** "How much is it?": the line above the message says that its price is right below. */
const HOW_MUCH = /(?<![\p{L}])(?:كم|بكم|سعر\S*|[إا]يجار\S*)(?![\p{L}])|\b(?:how much|price|rent is|cost)\b/iu;
const MEASURE = /ر\.?\s?ع|ريال|م²|متر|شيك|OMR|sqm|m²|rial|cheque/iu;
/** The reply with the complete message in it: our warm line and direct answer above, one question below. */
export function withCard(reply: string, card: string, asks: string, lang: Lang): string {
  const ar = lang === "ar", plain = !HOW_MUCH.test(asks) && (!/[؟?]/.test(asks) || (DETAIL.test(asks) && asks.trim().split(/\s+/).length <= 6));
  // (Not the same words under every message: chosen by what they wrote and which one it is.)
  const seed = [...`${asks}${/\(([A-Z][\w-]*\d)\)/.exec(card)?.[1] ?? ""}`].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 9973, 7), pick = (xs: string[]) => xs[seed % xs.length];
  const sentences = withoutNotes(reply).split("\n").flatMap((line) => {
    // A list, a heading, a link: all of that stands in the message below. (An opening that says what differs stays: "ما عندنا بـ 5 غرف، بس الأقرب:".)
    const bare = line.replace(/https?:\S+/g, "").trim().replace(LINK_BELOW, "").replace(/\((?:AQ-[\w-]+)\)|\bAQ-[A-Z]?\d+\b/gi, "").replace(/[:：]\s*$/, (c) => (DIFFERS.test(line) ? " 👇" : c)).trim();
    if (!/\p{L}/u.test(bare) || /^\s*(?:[-•*▪✅✔]|\d{1,2}[.)]|[📍💰📐📝🗓📷🎥🔗✨🏡🏠🛏🛁📏💵])/u.test(line) || /[:：]\s*$/.test(bare)) return [];
    return bare.split(/(?<!\bno\.)(?<=[.!؟?🌷🌹🙏😊👋🌟👇])\s+(?=\S)/iu).map((x) => x.replace(LINK_BELOW, "").trim()).filter((x) => /\p{L}/u.test(x));
  });
  const asked = sentences.filter((x) => /[؟?]\s*[\p{Extended_Pictographic}\s]*$/u.test(x)), said = sentences.filter((x) => !asked.includes(x) && !ABOVE.test(x) && !OFFERS.test(x) && !(ONLY_FOR.test(x) && saysWho(card, x) && !WHO.test(asks))), told = [...said].sort((a, b) => Number(/👇$/u.test(a)) - Number(/👇$/u.test(b)));
  // (What the message gives a line below is not said above it too: the price, the furnishing, the rooms, a feature word for word.)
  told.splice(0, told.length, ...told.map((x) => (DIFFERS.test(x) ? x : withoutKnown(x, card, asks, true))).filter(Boolean));
  const inTheCard = new Set(card.replace(/[,٬]/g, "").match(/\d+(?:\.\d+)?/g) ?? []), inCard = (x: string) => { const n = x.replace(/[,٬]/g, "").match(/\d+(?:\.\d+)?/g) ?? []; return n.length > 0 && x.length < 75 && (n.length > 1 || MEASURE.test(x)) && !DIFFERS.test(x) && n.every((d) => inTheCard.has(d)); };
  // (Asked in general, a short sentence that only gives the price or the size says the message twice; one that says why it is worth it stays.)
  let lead: string[] = [];
  // ("عشان أعرف تناسبك ولا لا": the reason for a question that went below or was left out.)
  for (let i = told.length - 1; i >= 0; i--) if (asked.length && /^(?:عشان|علشان)\s|^so (?:that )?i\b/iu.test(told[i]) && told[i].length < 80) told.splice(i, 1);
  for (const x of told.filter((x) => !(plain && inCard(x)))) { if (lead.length >= 4 || lead.join(" ").length + x.length > 420) break; lead = [...lead, x.replace(/\s+([.!،,])/g, "$1")]; }
  const closing = asked.filter((x) => x.length < 140 && !OFFERS_CARD.test(x)).at(-1) ?? pick(ar ? ["تحب نرتب لك موعد معاينة؟", "متى يناسبك تجي تشوف المكان على الطبيعة؟", "ايش أكثر شي يهمك في المكان؟"] : ["Would you like us to arrange a viewing for you?", "When would suit you to come and see it?", "What matters most to you in a place?"]);
  // (Their hello is answered, also where the sentence it stood in was left out.)
  const hello = said.map((x) => HELLO.exec(x)?.[0]).find(Boolean);
  // (And stands first, not after the first facts.)
  const late = lead.findIndex((x, i) => i > 0 && HELLO.test(x));
  if (hello && late > 0) lead[late] = lead[late].replace(HELLO, "").trim();
  lead = lead.filter(Boolean);
  if (hello && !(lead[0] && HELLO.test(lead[0]))) lead.unshift(hello.replace(/[\s،,!.]+$/, "") + (ar ? "،" : "!"));
  if (STILL_THERE.test(asks) && !AT_A_TIME.test(asks) && !lead.some((x) => STILL_THERE.test(x) || DIFFERS.test(x))) lead.splice(lead.findIndex((x) => HELLO.test(x)) + 1, 0, ar ? "إي نعم، متوفر عندنا حالياً." : "Yes, it's available.");
  const top = lead.join(" ").trim(), here = pick(HOW_MUCH.test(asks) ? (ar ? ["السعر وكل التفاصيل هني 👇", "هذا السعر ومعه كل التفاصيل 👇"] : ["Here is the price with all the details 👇", "The price and everything else are right here 👇"]) : ar ? ["تفضل، هذي كل التفاصيل 👇", "وهنا كل اللي تحتاج تعرفه 👇", "وجمعت لك كل شي في رسالة وحدة 👇"] : ["Here is everything about it 👇", "I've put it all in one message for you 👇", "All the details are right here 👇"]);
  return [!top ? (ar ? `حيّاك الله، ${here}` : `With pleasure! ${here}`) : POINTS_DOWN.test(top) || /👇/u.test(top) ? top : `${top}${/^\S+(?: \S+){0,2}[،!]$/u.test(top) ? " " : "\n"}${here}`, card, closing].join("\n\n");
}

/** (Not "الـWhatsApp" or "بـAQAR": a prefix before a name is right.) */
const HALF_WORD = /(?<![\p{L}])[\u0621-\u064A]{1,3}[a-z]{3,}[\u0621-\u064A]+(?![\p{L}])/u;
/** Words the client does not want from us ("مرحبا الساع" is not Omani; "تامر على شي ثاني؟" at the end of every message), and digits as they want them. */
export function polished(text: string, lang: Lang): string {
  let t = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  // (A word half English half Arabic, "تforwardه", is no word: its sentence goes when the reply stands without it.)
  if (HALF_WORD.test(t)) {
    const rest = t.split("\n").map((l) => (HALF_WORD.test(l) ? l.split(/(?<=[.!؟?،,])\s+/).filter((x) => !HALF_WORD.test(x)).join(" ").replace(/[،,]\s*$/, "") : l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (rest.length >= 25) t = rest;
  }
  if (lang !== "ar") return t;
  t = t.replace(/مرحبا\s*الساع[ةه]?/gu, "حيّاك الله").replace(/(حيّاك الله)([\s،,!.]*)(?:و?حي[ّ]?اك الله)/gu, "$1")
    .replace(/(?:إذا|اذا|لو)\s*(?:كنت|انت|أنت)?\s*جاد[^\n.،,!؟?]*[،,]?\s*/gu, "")
    // (Omani, not Levantine: "لمن", "تحبين", "تقدرين".)
    .replace(/(?<![\p{L}])(?:للمين|لمين)(?![\p{L}])/gu, "لمن").replace(/(?<![\p{L}])(و?)(تحبي|تقدري|تريدي)(?![\p{L}])/gu, "$1$2ن");
  const CLOSES = /(?:^|(?<=[.!؟?\n]\s*|\n))\s*(?:و)?(?:تامر|ت[أا]مر|آمر|[أا]مر)(?:ني)?\s*(?:على|ب)?\s*(?:[أا]ي\s*)?شي\s*(?:ثاني|آخر|اخر|غيره)?\s*[؟?]?\s*[\p{Extended_Pictographic}\s]*$/gimu;
  const cut = t.replace(CLOSES, "").trim();
  if (cut !== t.trim()) t = cut.length >= 12 ? cut : `${cut}\nكيف أقدر أخدمك بعد؟`.trim();
  return t.replace(/\n{3,}/g, "\n\n").trim();
}
