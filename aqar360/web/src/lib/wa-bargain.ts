// A customer who asks for a lower price. Each listing says in the CRM whether its price can be talked about: a fixed price is said
// kindly by the agent, a negotiable one passes the chat to management. The agent never gives a discount or takes another price.
import { latinDigits } from "./text";

const ASKS = new RegExp([
  "(?<![\\p{L}])(?:و|ف|ب|بـ|ال|بال|لل)?(?:خصم|خصومات|تخفيض(?:ات)?|تفاوض|نتفاوض|تتفاوض(?:ون|وا)?|أتفاوض|اتفاوض|مفاوض[ةه]|راعو?نا|راعوني|راعيني|راعينا)(?![\\p{L}])",
  "(?<![\\p{L}])(?:ت|ي|بت|بي|ن)(?:نزل|نزّل|خفض|خفّض|نقص|نقّص)(?:ون|وا|ين|ي)?(?:ها|ه|هم)?(?:\\s*(?:لي|لنا))?(?![\\p{L}])", "(?<![\\p{L}])(?:نزل|نزّل|خفض|خفّض|نقص|نقّص)(?:وا|و|ي)?(?:ها|ه)?\\s+(?:لي|لنا|شوي|السعر|سعر|ال[إا]يجار)(?![^\\n]{0,12}(?:صور|فيديو|رابط|تطبيق))",
  "(?:[آأا]خر|[أا]قل|[أا]فضل|[أا]حسن)\\s+سعر(?!\\s*(?:عندكم|عندك|متوفر|شق|فيل|غرف|محل))", "(?:كم|ايش|إيش|شو)\\s+[آأا]خر(?:ها|ه|\\s*كلام)", "سعر\\s+(?:خاص|[أا]حسن|[أا]قل|[أا]فضل)", "في[ةه]?\\s+مجال", "(?:السعر|سعرها|سعره|ال[إا]يجار|[إا]يجارها)\\s+(?:هذا\\s+)?(?:نهائي|ثابت)\\s*[؟?]", "(?:يقبل|تقبل|يرضى|ترضى|ترضون|يرضون)(?:ون|وا)?\\s+(?:ب[أا]قل|[أا]قل)",
  "\\b(?:discounts?|negotia\\w*|(?:best|last|final|lowest|better) (?:price|rent)|(?:lower|reduce|drop|bring down|cut) (?:the |your |this )?(?:price|rent)|(?:lower|reduce|bring) it(?: down)?|come down|any flexibility|flexible on|(?:price|rent|it) (?:is )?fixed\\s*\\?|is (?:it|the (?:price|rent)) (?:fixed|final|firm)|(?:accept|take) less)\\b",
].join("|"), "iu");
/** The market, a day it might fall, another cheaper place, or our own service packages: not this listing's price. */
const NOT_IT = /(?:متى|[اأ]نتظر|(?:ال)?[اأ]سعار|السوق)[^\n؟?]{0,25}(?:تنزل|ينزل|تنخفض)|(?:ال[اأ]سعار|السوق) ب|(?:نزل|طرش|[أا]رسل)[^\n]{0,8}(?:صور|فيديو|رابط)|باق[ةه]|الباقات|\b(?:prices (?:to )?(?:fall|drop|go down)|the market|packages?|download)\b/iu;
const OTHERS = /(?:شي|شقق|فلل|غيره[ا]?|غير هذ[يا]|خيار|واحد[ةه])\s*(?:ثاني[ةه]?\s*)?[أا]رخص|\b(?:anything|something|another|other|one) (?:\w+ )?cheaper|cheaper (?:one|option|flat|villa|place|apartment|room)/iu;
const SEARCHES = /(?:[أا]ب(?:ا|ي|غى|غي)|[أا]ريد|[أا]دور|[أا]بحث|محتاج|عندكم|ميزاني|looking for|\bneed\b|do you have|budget)/iu;
const OFFERS = /(?:^|[\s،,])(?:بـ?\s*|لـ?\s*|[إا]لى\s+|بس\s+|يصير\s+(?:بـ?\s*)?|يمشي\s+(?:بـ?\s*)?|(?:ب|[أا])?(?:عطيك|عطيكم|دفع|دفع لكم|دفع لك)\s+(?:لك\s+|لكم\s+)?|ندفع\s+|عرضي\s+|تقبلون\s+(?:بـ?\s*)?|يقبل\s+(?:بـ?\s*)?|for\s+|at\s+|to\s+|(?:you|they|we)\s+do\s+(?:it\s+for\s+)?|(?:how|what) about\s+|take\s+|accept\s+|pay\s+|offer(?:\s+is)?\s+|give you\s+)(?:OMR\s*)?(\d[\d,]*)/iu;

/** Do they ask for less than the listed price? With the amount they name, when it is one. */
export function bargains(ask: string, listed?: number | null): { offer?: number } | null {
  // ("200 ألف", "200k"; and of a villa at 220,000, "بـ 200" means thousands too.)
  const t = latinDigits(ask).replace(/https?:\S+|\b[A-Z]{2,}-[A-Z]?\d+\b/gi, " ").replace(/(\d[\d,]*(?:\.\d+)?)\s*(?:[أا]لف|آلاف|الاف|thousand\b|k\b)/giu, (_, x: string) => String(Math.round(Number(x.replace(/,/g, "")) * 1000)));
  if (NOT_IT.test(t) || (OTHERS.test(t) && !ASKS.test(t.replace(OTHERS, " ")))) return null;
  const named = Number(OFFERS.exec(t)?.[1]?.replace(/,/g, "")), n = listed && listed >= 20_000 && named >= 20 && named < 1000 ? named * 1000 : named, below = !!listed && n >= listed * 0.4 && n < listed;
  if (ASKS.test(t)) return below ? { offer: n } : {};
  return below && !SEARCHES.test(t) && !/\d\s*(?:م²|متر|sqm|m2|كم|km|غرف|شخص|سن[ةه]|شهر|people|month|year)/iu.test(t) ? { offer: n } : null;
}
/** Do they ask only that, so that the answer about the price is the whole answer? */
export function onlyBargains(ask: string, listed?: number | null): boolean {
  const parts = ask.split(/(?<=[؟?!.\n])\s*|،\s*و?(?=(?:متى|وين|كم|هل|ممكن))/u).map((x) => x.trim()).filter((x) => /\p{L}/u.test(x));
  return parts.every((x) => bargains(x, listed) || !/[؟?]|(?<![\p{L}])(?:كم|متى|وين|هل|كيف|صور|فيديو|موقع|لوكيشن|معاين[ةه]|[أا]شوفها|[أا]شوفه|موعد|مؤثث|مفروش|يشمل|شامل)|\b(?:how|when|where|what|photos?|video|location|view|visit|include|furnished)\b/iu.test(x));
}

type Lang = "ar" | "en";
const pick = (xs: string[], seed: string) => xs[[...seed].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 9973, 7) % xs.length];
const num = (n: number) => n.toLocaleString("en-US");
export type Priced = { what: string; price: number | null; rent: boolean; /** "ثابتة", or "ثابت" */ she?: boolean };
/** The price is fixed: said with understanding, once with a next step, and the second time with another way to help. */
export function fixedSays(l: Priced, lang: Lang, ask: string, again: boolean): string {
  const at = l.price ? (lang === "ar" ? ` على ${num(l.price)} ريال${l.rent ? " بالشهر" : ""}` : ` at OMR ${num(l.price)}${l.rent ? " a month" : ""}`) : "";
  if (again) return lang === "ar" ? pick(["مقدّر طلبك والله 🌷 بس السعر ثابت مثل ما ذكرت لك، وما أقدر أغيره. إذا ميزانيتك أقل، قول لي كم يناسبك وأشوف لك خيار أقرب لها؟", "ودي أساعدك والله، بس السعر ثابت وما عليه تفاوض 🌷 تحب أشوف لك خيار ثاني أقرب لميزانيتك؟"], ask)
    : pick(["I do understand 🌷 but the price is fixed, as I said, and I can't change it. If your budget is lower, tell me the amount and I'll look for something closer to it?", "I wish I could help with that, but the price is fixed 🌷 Shall I look for something closer to your budget?"], ask);
  return lang === "ar" ? pick([`أتفهمك والله 🌷 بس سعر ${l.what} ثابت${at}، وما عليه تفاوض. تحب أرتب لك موعد معاينة تشوف المكان على الطبيعة؟`, `معك حق تسأل 🌷 بس السعر المعلن ل${l.what.replace(/^ال/, "ل")} ثابت${at} وغير قابل للتفاوض. متى يناسبك تجي تشوف المكان؟`], ask)
    : pick([`I understand 🌷 but the price of ${l.what} is fixed${at} and not negotiable. Would you like me to arrange a viewing so you can see it for yourself?`, `Fair question 🌷 The price of ${l.what} is fixed${at}, so it isn't negotiable. When would suit you to come and see it?`], ask);
}
/** The price can be talked about, by management only. */
export function passedSays(lang: Lang, ask: string, offer?: number): string {
  return lang === "ar" ? pick([`ولا يهمك 🌷 موضوع السعر مع الإدارة مباشرة. حولت لهم محادثتك${offer ? ` وعرضك (${num(offer)} ريال)` : ""}، وبيكملون معك هني إن شاء الله.`, `حاضر 🌷 السعر تتكلم فيه الإدارة معك مباشرة، ووصلت لهم ${offer ? `عرضك (${num(offer)} ريال)` : "طلبك"} الحين. بيردون عليك هني في نفس المحادثة إن شاء الله.`], ask)
    : pick([`Of course 🌷 The price is something management discusses with you directly. I've passed them this chat${offer ? ` and your offer (OMR ${num(offer)})` : ""}, and they'll continue with you here.`, `Sure 🌷 Management will talk to you about the price themselves. They have your ${offer ? `offer (OMR ${num(offer)})` : "request"} now and will reply right here.`], ask);
}
export const SAYS_FIXED = /ثابت|نهائي|غير قابل|(?:ما|بدون)[^\n.]{0,12}تفاوض|\bfixed\b|non-?negotiable|not negotiable|isn'?t negotiable/iu;
