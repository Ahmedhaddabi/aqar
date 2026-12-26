// What counts as true in a WhatsApp chat. Learned from the real chats of Nov-Dec 2026: a listing the agent invented once
// stayed in the chat, and every later reply could "prove" itself by it. Here an earlier reply of the agent is no proof:
// each line must still agree with today's listings, or have been written or confirmed by a person of the team.
// No database and no AI in this file, so all of it is tested on its own (scripts/test-wa-facts.mts).

const LATIN = (t: string) => t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
export const codesOf = (t: string) => [...new Set([...t.matchAll(/\b[A-Z]{2,6}-[A-Z]?\d[\w-]*/gi)].map((m) => m[0].toUpperCase()).filter((c) => !/^(REQ|INV|QUO)-/.test(c)))];

/** "محادثة جديدة هذي", "start over": what was said before no longer counts. */
export const NEW_CHAT = /(?<![\p{L}])(محادث[ةه]|دردش[ةه]|سالف[ةه])\s+(جديد[ةه]|ثاني[ةه])|(?<![\p{L}])(نبد[أا]|خلنا نبد[أا]|[اأ]?بد[أا])\s+(من\s+)?(جديد|الصفر|[أا]ول وجديد)|\b(new (chat|conversation)|start (over|again|fresh))\b/iu;
type Said = { direction: "in" | "out"; body: string; createdAt: Date };
const PAUSE_MS = 3 * 3_600_000;
/**
 * Where the talk of today starts: at "this is a new chat", or at a greeting that came hours after the last message. Yesterday's
 * packages say nothing about what they want now (23 December: "which flats do you have?" was answered with the packages).
 */
export function talkStart(rows: Said[], greets: (t: string) => boolean): number {
  for (let i = rows.length - 1; i > 0; i--) {
    if (rows[i].direction !== "in") continue;
    if (NEW_CHAT.test(rows[i].body) || (rows[i - 1].direction === "out" && greets(rows[i].body) && rows[i].createdAt.getTime() - rows[i - 1].createdAt.getTime() >= PAUSE_MS)) return i;
  }
  return 0;
}
/** What the reply is written from: after "new chat" only what follows it; a greeting that opens the talk again is answered as a greeting. */
export function replyFrom(rows: Said[], greets: (t: string) => boolean): number {
  const at = talkStart(rows, greets);
  if (!at) return 0;
  return NEW_CHAT.test(rows[at].body) || !rows.slice(at).some((m) => m.direction === "in" && !greets(m.body)) ? at : 0;
}

const MANNER = String.raw`(?:(?:بطريق[ةه]|ب[أا]سلوب|بشكل|بنبر[ةه])\s+(?:ودي[ةه]?|لطيف[ةه]?|محترم[ةه]?|مرتب[ةه]?|حلو[ةه]?|رسمي[ةه]?|مهذب[ةه]?|راقي[ةه]?|جميل[ةه]?|طيب[ةه]?)|بلطف|ب[أا]دب|باحترام|in a (?:friendly|nice|polite|kind|warm) (?:way|manner|tone))`;
/** "قوله … كيف أقدر أساعدك بطريقة ودية": the last words say how to speak; they are no part of the sentence to send. */
export const spokenRule = (rule: string) => (/["«“]|(?<![\p{L}])[وف]?(قول|قل|رد|اكتب|جاوب)(ه|ها|له|لهم)?(?![\p{L}])|\b(say|tell|reply|answer|write)\b/iu.test(rule)
  ? rule.replace(new RegExp(`\\s*(${MANNER})\\s*(["»”]?)`, "giu"), (_m, how: string, q: string) => `${q} (${how}: this is how to speak, never write these words to the customer)`) : rule);
/**
 * The admin teaches the agent: "اللي يسألك عن الشقق ترسل له الشقق", "المفروض تعرض له كل المعروض", "أول شي خليك لطيف في ردك".
 * That is a rule to keep, however it is worded; a question ("ليش ما تعرض له؟") is none.
 */
const DOES = "(?:تعرض|ترسل|تطرش|تعطي|توفر|تقول|تقوله|ترد|تجاوب|توضح|تخبر|تسأل|تسوي|تذكر|تكتب|تحط|تنصح|تقترح|ترحب|تكلم|تتكلم|تعامل|[أا]?عرض|[أا]?رسل|طرش|[أا]?عطي?[ةه]?|وف[ّ]?ر|قول|قوله|رد|جاوب|وض[ّ]?ح|خب[ّ]?ر|[اأ]?سأل|رح[ّ]?ب|يعرض|يرسل|يعطي|يقول|يرد|يجاوب|يخبر|يسأل|يوضح)(?:ه|ها|هم|لهم|له|لها)?";
const TEACHES = [
  new RegExp(`(?<![\\p{L}])[وف]?(?:[إا]?ل+ي|والس|من|[إا]ذا|لو|لما|كل من|[أا]ي (?:حد|[أا]حد|عميل|زبون|شخص|واحد)|(?:ال)?عميل|(?:ال)?زبون|حد|[أا]حد)\\s+(?:(?:حد|[أا]حد|عميل|زبون|واحد|شخص|ال(?:عميل|زبون))\\s+)?(?:يس[أا]ل|س[أا]ل|يكلم|كلم|يقول|قال|يطلب|طلب|يبا|يبغى|يبي|يريد|يدور|يسلم|سلم|يستفسر|استفسر|يتواصل|تواصل)(?:ك|وك|كم)?(?![\\p{L}])[^\\n]{0,80}?(?<![\\p{L}])[وف]?${DOES}(?![\\p{L}])`, "iu"),
  new RegExp(`(?<![\\p{L}])(?:المفروض|لازم|دايم[اًا]*|دائم[اًا]*|من اليوم|من الحين)\\s+[^\\n]{0,60}?(?<![\\p{L}])${DOES}(?![\\p{L}])`, "iu"),
  // "لما ترسل رابط الغرفة ارسل معاه الفيديوهات", "مع كل رابط ارسل الصور": what goes with what the agent does itself (not "to me").
  new RegExp(`(?<![\\p{L}])[وف]?(?:لما|[إا]ذا|لو|كل\\s?ما|وقت ما|يوم)\\s+(?:ت[\\p{L}]{2,}|أنت [\\p{L}]+|انت [\\p{L}]+)(?!\\s+(?:لي|لنا|الي)(?![\\p{L}]))[^\\n]{0,80}?(?<![\\p{L}])[وف]?${DOES}(?!\\s+(?:لي|لنا|الي)(?![\\p{L}]))(?![\\p{L}])`, "iu"),
  new RegExp(`(?<![\\p{L}])(?:مع|عند|في)\\s+كل\\s+[^\\n]{0,40}?(?<![\\p{L}])${DOES}(?!\\s+(?:لي|لنا|الي)(?![\\p{L}]))(?![\\p{L}])`, "iu"),
  /\b(?:when|whenever|every time) you (?:send|show|give|answer|reply|list)\b[^\n]{0,80}\b(?:show|send|tell|give|say|add|include|attach|ask)\b(?! me\b)/iu,
  // "احسن ترسل له كامل التفاصيل في رسالة واحدة" (to the customer, not "to me").
  new RegExp(`(?<![\\p{L}])(?:[أا]حسن|ال[أا]حسن|ال[أا]فضل|[أا]فضل|يفضل|[أا]ب[اي]ك|[أا]بغاك|[أا]ريدك|يا ?ريت)\\s+(?:لو\\s+|[إا]نك\\s+|[أا]ن\\s+)?[^\\n]{0,30}?(?<![\\p{L}])${DOES}(?!\\s+(?:لي|لنا|الي)(?![\\p{L}]))(?![\\p{L}])`, "iu"),
  /(?<![\p{L}])خل[ّ]?ي?\s+(?:ال)?(?:رد|ردود|رسال[ةه]|رسائل|رسايل|كلام|جواب|[أا]سلوب|تفاصيل)(?:ك|ه|ها)?\s+\p{L}{3,}/iu,
  /(?<![\p{L}])(خل(ي|ّي)?ك|خلك|كن|صير)\s+(لطيف|ودي|محترم|مختصر|واضح|رسمي|طبيعي|مؤدب|مهذب|صبور|سريع|دقيق|أهدى|حلو)/iu,
  // "نكون راقين في التعامل", "أفضل طريقة التواصل فيها نوع من الود", "ردودك تكون فيها ترحيب": the manner they want.
  /(?<![\p{L}])[وف]?(?:[نتي]كون(?:وا|ي)?|[أا]كون)\s+(?:\p{L}+\s+)?(?:راق|لطيف|لطف|ودود|ودي|محترم|مهذب|مؤدب|مرحب|بشوش|متعاون|رسمي|مختصر|واضح)/iu,
  /(?<![\p{L}])(?:ال)?(?:طريق[ةه]|[أا]سلوب|تواصل|تعامل|رد|ردود|كلام|رسائل|رسايل)(?:ك|ه|ها)?\s+[^\n]{0,30}(?<![\p{L}])(?:ب|من |فيها |فيه |وال|و|ال)*(?:ود|ودي[ةه]|لطاف[ةه]|لطف|رقي|راقي[ةه]?|[إا]حترام|ترحيب|[أا]دب)(?![\p{L}])/iu,
  /\b(?:be|sound|keep it)\s+(?:more |very |a bit |always )?(?:friendl(?:y|ier)|warm(?:er)?|polite|kind(?:er)?|welcoming|respectful|professional|brief|clear(?:er)?)\b/iu,
  /\b(when|whenever|if)\s+(some(one|body)|any(one|body)|a (customer|client)|they|customers?|clients?)\s+(asks?|says?|wants?|greets?|messages?|writes?)\b[^\n]{0,80}\b(show|send|tell|give|say|offer|reply|answer|ask)\b/iu,
];
export const teaches = (text: string) => !/[؟?]|(?<![\p{L}])(ليش|هل|متى|كم(?! مر[ةه]))(?![\p{L}])|\bwhy\b/iu.test(text) && !/^\s*لو سمحت/u.test(text) && TEACHES.some((re) => re.test(text));
/** "خلينا ندربك شوي شوي", "ما يصير أخبرك هنا وأنته تعدل؟": wants to train the agent in this chat. The answer is yes. */
export const wantsToTrain = (text: string) => text.length < 90 && !teaches(text) && /((?<![\p{L}])(ن|[أا])(درب|علم)(ك|ه|كم)(?![\p{L}])|(?<![\p{L}])(تدريب|تعليم)(ك|ه)?(?![\p{L}])|([أا]خبرك|[أا]قول لك|[أا]قولك|[أا]علمك|[أا]كتب لك)[^\n]{0,20}(هنا|هني)[^\n]{0,25}(تعدل|تتعدل|تغير|تتغير|تحفظ|تسوي)|\b(train|teach|coach) (you|the agent)\b)/iu.test(text);
/** "تجاهل هذا الطلب": the message before it was a slip. */
export const ignoreThat = (text: string) => /^[\s\p{P}]*(تجاهل(ه|ها|ي)?|طنش(ه|ها)?|[إا]نسى?(ه|ها)?|لا تهتم|مو لك|غلط(ان)?|بالغلط|ignore( (it|that|this))?|never ?mind|disregard( (it|that|this))?|wrong chat)(\s+(هذا|هذي|هذه|هال|ال|على|عن|the|my|that|this|last|previous|لل?ي قبل|الأخير[ةه]?|الاخير[ةه]?)*\s*(ال)?(طلب|رسال[ةه]|كلام|موضوع|message|request|one|فوق|قبل)?)*[\s\p{P}]*$/iu.test(text);
/** Asked why the agent answered a customer as it did: nobody recorded a reason, so any reason given is made up. */
export const asksWhyAgent = (text: string) => /(?<![\p{L}])(ليش|لماذا|ليه|ايش السبب|شو السبب)(?![\p{L}])|\bwhy\b/iu.test(text) && /((?<![\p{L}])(ما\s+)?(ت|ي)(وفر|رد|عرض|رسل|قول|جاوب|عطي|كتب|سأل)|(?<![\p{L}])(ردي?ت|قلت|عرضت|أرسلت|ارسلت|جاوبت|كتبت|رد|قال)(?![\p{L}])|الوكيل|\b(you|agent|it)\b[^\n]{0,30}\b(say|said|reply|replied|answer|show|send|offer|tell|told)\w*)/iu.test(text);
export const GIVES_REASON = /(السبب|(?<![\p{L}])(لأن|لان|لأنه|لانه|لأني|لاني|عشان)(?![\p{L}])|\bbecause\b|\bthe reason\b)/iu;

/** The same slip in a finished reply: "كيف أقدر أساعدك بطريقة ودية؟" → "كيف أقدر أساعدك؟". */
export const noManner = (text: string) => text.replace(new RegExp(`((?:[أان]|ن)?(?:ساعد|خدم)(?:ك|كم|كي)?(?:\\s+اليوم)?|help you(?: today)?)\\s+${MANNER}`, "giu"), "$1");

const norm = (t: string) => t.replace(/[\u064B-\u0652ـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").toLowerCase();
const withoutManner = (t: string) => t.replace(new RegExp(`\\s*${MANNER}`, "giu"), "");
/** The greeting the admin dictated ("اللي يقول سلام عليكم، قوله وعليكم السلام كيف ممكن أقدر أساعدك"): said in their words. The newest rule counts. */
export function dictatedGreeting(rules: string): string | null {
  for (const rule of rules.split("\n").reverse()) {
    if (!/(سلام|يسلم|يرحب|تحي[ةه]|يكلمك|greet|\bhello\b|\bhi\b)/iu.test(rule)) continue;
    const at = /(?<![\p{L}])[وف]?(?:قول|قل|تقول|رد|ترد|جاوب|يقول|يرد|اكتب)(?:ي)?(?: ?(?:ه|ها|له|لها|لهم|عليه)(?![\p{L}]))?(?: بـ?(?![\p{L}]))?\s*[:،]?\s*|\b(?:say|reply(?: with)?|answer(?: with)?|write|tell them)\s*:?\s*/giu;
    for (const m of rule.matchAll(at)) {
      const rest = rule.slice(m.index + m[0].length), quoted = /^["«“]([^"»”]{4,160})["»”]/u.exec(rest)?.[1];
      const said = withoutManner(quoted ?? rest).replace(/^["«“\s]+|["»”\s.،]+$/gu, "").trim();
      // (Only the sentence itself: no names of things to do inside it.)
      if (!/^(و?عليكم السلام|هلا|مرحبا|[أا]هلا|حي[ّ]?اك|يا هلا|hello|hi\b|welcome|good )/iu.test(said) || said.length > 160) continue;
      return /(?<![\p{L}])(كيف|ايش|شو|وش)(?![\p{L}])|\bhow (can|may)\b/iu.test(said) && !/[؟?!]$/.test(said) ? `${said}${/[\u0600-\u06FF]/.test(said) ? "؟" : "?"}` : said;
    }
  }
  return null;
}
/** Only a greeting of peace or a hello (no "how are you", no "where are you"). */
export const hello = (t: string) => /^[\s\p{P}\p{S}]*(?:(?:ال)?سلام(?: ?و?عليك(?:م)?)?(?: و?رحم[ةه] الله)?(?: و?بركاته)?|هلا(?: والله)?|هلو|مرحبا|[أا]هلا(?: وسهلا)?|صباح (?:ال)?(?:خير|نور)|مساء (?:ال)?(?:خير|نور)|hi|hey|hello|salam|good (?:morning|evening|afternoon))[\s\p{P}\p{S}]*$/iu.test(t.replace(/^🎤\s*/, ""));
/** One greeting is enough: "وعليكم السلام، كيف أقدر أساعدك" on top of the answer to what they asked loses the question, a second hello
 * right after the first goes, and peace is returned only to who gave it. A reply that is only a greeting stays as it is. */
export function helloOnce(text: string, theirs: string): string {
  const [first, ...rest] = text.split("\n"), body = rest.join("\n").trim();
  const HELP = /[\s،,.!–-]*(?<![\p{L}])(?:كيف|شو|ايش)\s+(?:ممكن\s+)?(?:[أا]قدر\s+|نقدر\s+)?(?:[أا]|ن)?(?:ساعدك|خدمك)(?:\s+(?:اليوم|الحين))?\s*[؟?]?/u, PEACE = /^\s*و?عليكم السلام(?: ورحم[ةه] الله(?: وبركاته)?)?[\s،,.!]*/u, HI = /^\s*(?:هلا(?: والله)?|[أا]هلا(?: وسهلا)?|مرحبا|حي[ّ]?اك الله)(?:[\s،,]*حي[ّ]?اك(?: الله)?)?[\s،,.!🙏👋🌿🌟]*/u;
  let head = first;
  // ("هلا والله. وعليكم السلام كيف ممكن أقدر أساعدك": their salam is answered first, once.)
  { const after = first.replace(HI, ""); if (after !== first && PEACE.test(after)) head = body && !after.replace(PEACE, "").replace(HELP, "").replace(/[\s\p{P}\p{S}]/gu, "") ? "وعليكم السلام، حيّاك الله 🌷" : after; }
  if (head === first && body && (PEACE.test(first) || HI.test(first)) && first.replace(HELP, "").replace(PEACE, "").replace(HI, "").trim() === "") head = first.replace(HELP, "").trim();
  if (PEACE.test(head) && !/سلام|\bsa?la+m/iu.test(theirs)) head = head.replace(PEACE, HI.test(head.replace(PEACE, "")) ? "" : "هلا والله، ").replace(/[\s،,]+$/u, "");
  const alone = !head.replace(PEACE, "").replace(HI, "").trim(), HI2 = /^\s*و(?=حي[ّ]?اك الله)/u;
  return !body ? head : `${head}\n${alone && HI.test(body.replace(HI2, "")) && body.replace(HI2, "").replace(HI, "").trim() ? body.replace(HI2, "").replace(HI, "") : rest.join("\n")}`.trim();
}
/** In the middle of a chat no reply opens with a welcome again, unless they greeted just now. */
export function noSecondHello(text: string, theirs: string): string {
  if (/سلام|مرحبا|(?<![\p{L}])هلا|صباح|مساء|حال|علوم|خبار|\b(?:hi|hello|hey|salam)\b/iu.test(theirs)) return text;
  const rest = text.replace(/^\s*(?:(?:هلا(?: والله)?(?: وغلا)?|[أا]هلا(?: وسهلا)?|مرحبا|و?حي[ّ]?اك(?:م)? الله)(?![\p{L}])[\s،,.!🙏👋🌿🌟🌷]*)+(?:يسعدنا نخدمك[\s،,.!🙏👋🌿🌟🌷]*)?|^\s*(?:hello|hi)\b[\s,.!👋🌿🌷]*/iu, "");
  return rest.replace(/https?:\S+/g, "").trim().length >= 15 ? rest : text;
}
const HOW_ARE = /^[\s\p{P}\p{S}]*(?:(?:كيف|شو|ايش) ?(?:ال)?(?:حال|احوال|أحوال)(?:ك|كم)?|كيفك|كيفكم|شحال(?:ك|كم)|شلون(?:ك|كم)|شخبار(?:ك|كم)?|(?:شو |ايش )?[أا]خبار(?:ك|كم)|علوم(?:ك|كم)|how are you)[\s\p{P}\p{S}]*$/iu;
/** A customer who only asks how we are: thanked warmly at once, with nothing dragged in from what was said before. */
export function howAreWe(text: string, lang: "ar" | "en", seed = 0): string | null {
  if (!HOW_ARE.test(text.replace(/^🎤\s*/, ""))) return null;
  const say = lang === "ar" ? ["الحمد لله بخير، الله يسلمك ويعافيك 🌷 كيف أقدر أخدمك اليوم؟", "بخير ونعمة، ربي يسعدك 🌷 آمرني، بايش أقدر أساعدك؟", "الحمد لله تمام، تسلم على السؤال 😊 كيف أقدر أساعدك؟"] : ["I'm very well, thank you for asking 🌷 How can I help you today?", "All good, thank you! 😊 What can I do for you today?"];
  return say[seed % say.length];
}
/** What the admin gets back for a bare hello or "how are you": what a customer would get, and nothing else (no report, no rules read out). */
export function smallTalk(text: string, rules: string, lang: "ar" | "en"): string | null {
  const t = text.replace(/^🎤\s*/, "");
  if (HOW_ARE.test(t)) return lang === "ar" ? "الحمد لله بخير، ربي يسلمك. كيف حالك أنت؟" : "I'm well, thank you. How are you?";
  if (!hello(t)) return null;
  const said = dictatedGreeting(rules);
  if (said && /[\u0600-\u06FF]/.test(said) === (lang === "ar")) return said;
  return lang === "ar" ? (/سلام/.test(t) ? "وعليكم السلام، حيّاك الله. كيف أقدر أساعدك؟" : "هلا والله، حيّاك الله. كيف أقدر أساعدك؟") : "Hello! How can I help you?";
}

/** "خلينا نجرب مرة", "let me try it": the admin wants to write as a customer would and see the agent's own replies. */
export const startsTrial = (t: string) => t.length < 70 && /(?<![\p{L}])(?:ن|[أا])(?:جرب|ختبر)(?:ك|ه|ها)?(?![\p{L}])|(?<![\p{L}])(?:وضع |ابد[أا] |نبد[أا] |سو[ّ]?ي? )(?:ال)?(?:تجرب[ةه]|اختبار)(?![\p{L}])|(?<![\p{L}])(?:كأني|كاني|اعتبرني)\s+(?:عميل|زبون)|\b(?:let'?s|let me|i want to|can i)\s+(?:try|test)\b|\bas (?:if i(?: a|')m )?a customer\b/iu.test(t)
  && !/AQ-\d|\d{2,}|سعر|رقم ثاني/iu.test(t);
export const endsTrial = (t: string) => /^[\s\p{P}\p{S}]*(?:خلاص|خلصنا|خلصت|انتهينا|انتهى|يكفي|بس كذا|كافي|وقف|[أا]وقف|(?:وقف|[أا]نه[يِ]?|سكر|خلاص|اطلع من)\s+(?:ال)?(?:تجرب[ةه]|اختبار)|(?:خلصت|انتهت) (?:ال)?(?:تجرب[ةه])|stop|done|finish(?:ed)?|enough|(?:stop|end|exit) (?:the )?(?:test|trial))(?:\s+(?:شكرا|تمام|مشكور|thanks))?[\s\p{P}\p{S}]*$/iu.test(t);
/** Said about the agent's replies, not to it as a customer: "ما تقول كذا", "شيل القاعدة", "غير طريقتك". */
/** "الرسالة ما مرتبة", "ردك طويل": they don't like how a reply looks or sounds. */
export const dislikes = (t: string) => t.length < 90 && !/[؟?]/.test(t) && /(?<![\p{L}])(?:ال)?(?:رسال[ةه]|رد|ردود|جواب|كلام|[أا]سلوب|ترتيب|تنسيق)(?:ك|ه)?\s+(?:(?:ما|مو|مب|موب|غير)\s*(?:هو |هي )?(?:مرتب|منظم|منسق|واضح|زين|حلو|مفهوم|كامل|لطيف|مضبوط|صح|عجب)|(?:طويل|قصير|ناشف|جاف|بارد|ملخبط|معقد|عشوائي|ناقص|رسمي))/iu.test(t);
/** "اعمل فيها شوية ايموجي، حط المواصفات في بولت بوينتس": how a message should look. */
export const wantsLook = (t: string) => /(?<![\p{L}])(?:ال)?(?:[إا]يموجي(?:ز)?|سمايل(?:ات)?|بولت|نقاط|نقط|رموز)(?![\p{L}])|\b(?:emojis?|bullets?|bullet points)\b/iu.test(t) && !/[؟?]/.test(t);
/** Said about the agent's replies, not to it as a customer. */
export const corrects = (t: string) => teaches(t) || dislikes(t) || /(?<![\p{L}])(?:ما|لا)\s+(?:تقول|تقوله|تكتب|ترد|ترسل|تطرش|تذكر|تعرض|تسأل|تكرر|تطول)(?:ه|ها|له|لهم)?(?![\p{L}])|(?<![\p{L}])(?:شيل|احذف|امسح|عدل|غي[ّ]?ر|بد[ّ]?ل|زيد|ضيف|[أا]ضف)(?:ها|ه)?\s+(?:ال)?(?:قاعد|رد|كلم|جمل|تحي|طريق|[أا]سلوب)|(?<![\p{L}])(?:القاعد[ةه]|القواعد|ردك|ردودك|[أا]سلوبك|جوابك|كلامك)(?![\p{L}])|\b(?:don'?t|never|stop) (?:say|saying|write|send|mention|ask|repeat)|\b(?:the|your) (?:rules?|reply|replies|tone)\b/iu.test(t);

type Told = { direction: "in" | "out"; body: string; createdAt: Date };
const TRIAL_MS = 10 * 60_000;
/** In the middle of a trial they turn to their own work: links, "send it to him", or a word on the question we just passed on. */
const ownWork = (t: string, ours: string) => /https?:\/\//i.test(t) || SEND_NOW.test(t) || ENDS_SEND.test(t) || moreComes(t) || (/^❓/.test(ours) && !/[؟?]/.test(t) && !corrects(t));
/** The chat of a trial that is on (">" marks our replies), without what the admin said about the replies in between; null when none is on.
 * A message written again after a correction is there to see the new reply: it is answered as if for the first time. */
export function trialChat(before: Told[], now: Date, /** an order or a question for the assistant itself */ forUs: (t: string) => boolean, /** what they write now */ ask = ""): string[] | null {
  const from = before.findLastIndex((m) => m.direction === "in" && startsTrial(m.body.replace(/^🎤\s*/, "")));
  if (from < 0) return null;
  const after = before.slice(from + 1);
  if (after.some((m, i) => m.direction === "in" && (endsTrial(m.body) || ownWork(m.body, after.slice(0, i).findLast((x) => x.direction === "out")?.body ?? "")))) return null;
  // (Ten quiet minutes end it too.)
  if ([...after.map((m) => m.createdAt.getTime()), now.getTime()].some((t, i, all) => t - (i ? all[i - 1] : before[from].createdAt.getTime()) > TRIAL_MS)) return null;
  if (ask.trim() && ownWork(ask, before.findLast((x) => x.direction === "out")?.body ?? "")) return null;
  const out: string[] = [];
  let aside = true, fixed = 0;
  for (const m of after) {
    if (m.direction === "in") { aside = corrects(m.body) || forUs(m.body); if (aside) fixed = out.length; }
    if (!aside && !(m.direction === "out" && /^[❓⚠✅]/u.test(m.body))) out.push(m.direction === "in" ? m.body : `> ${m.body.replace(/\n*\((?:العميل بيستلم|the customer also gets)[^)]*\)\s*$/u, "")}`);
  }
  const bare = (t: string) => norm(t).replace(/[^\p{L}\d]+/gu, " ").trim();
  const again = bare(ask) ? out.slice(0, fixed).findIndex((t) => !t.startsWith("> ") && bare(t) === bare(ask)) : -1;
  return again < 0 ? out : out.slice(0, again);
}

/** Which kept rule a new one says again, longer or shorter ("…بطريقة ودية" and then the same without it): it takes that one's place. -1: none. */
export function sameRule(all: string[], text: string): number {
  const words = (t: string) => new Set(norm(t).match(/[\p{L}\d]+/gu)?.map((w) => w.replace(/^(?:ال+ي|الذي)$/, "الي").replace(/^(?:دائما|دايما|دايم)$/, "")).filter(Boolean) ?? []), mine = words(text), greeting = dictatedGreeting(text);
  return all.findIndex((l) => {
    if (greeting && dictatedGreeting(l)) return true;
    const its = words(l), [small, big] = its.size < mine.size ? [its, mine] : [mine, its];
    return small.size >= 3 && [...small].every((w) => big.has(w)) && small.size >= big.size * 0.6;
  });
}
/** "ما تقول بطريقة ودية": the words to take out of the rule that holds them; null when no rule does (then it is a rule of its own). */
export function takenOut(rules: string[], text: string): { line: number; was: string; now: string } | null {
  const said = /^[\s\p{P}]*(?:(?:بس|لكن|طيب|زين|لا)[\s،,]+)?(?:(?:ما|لا)\s+(?:تقول|تكتب|تذكر)(?:ه|ها|له|لهم)?|(?:شيل|احذف|امسح)(?: كلم[ةه]| جمل[ةه])?|don'?t (?:say|write)|remove(?: the words?)?)\s+(?:له\s+|كلم[ةه]\s+|جمل[ةه]\s+)?["«“]?([^"»”\n؟?]{3,60}?)["»”]?[\s.!،]*$/iu.exec(text)?.[1]?.trim();
  if (!said || /^(?:ال)?قاعد|\brule\b/iu.test(said)) return null;
  const want = norm(said);
  for (const [i, l] of rules.entries()) {
    const at = norm(l).length === l.length ? norm(l).indexOf(want) : l.indexOf(said);
    if (at < 0 || said.length > l.length * 0.35) continue;
    return { line: i + 1, was: l, now: `${l.slice(0, at)}${l.slice(at + said.length)}`.replace(/ {2,}/g, " ").replace(/\s+(["»”،.])/gu, "$1").trim() };
  }
  return null;
}

/** "نعم متوفر، بعطيك الروابط لحظة": an answer whose main part still has to come. Passed on, never kept as the answer for others. */
export const moreComes = (t: string) => /(?<![\p{L}])(لحظ[ةه]|ثواني|ثانية|دقيق[ةه]|دقايق|شوي و)(?![\p{L}])|(?<![\p{L}])(?:ب|س|راح |الحين )?[أا]?(?:عطي|رسل|طرش|جيب|دور|حول)(?:ك|كم|ه|ها|هم)?(?: ?(?:لك|لكم|له|لها))?\s+(?:\S+\s+)?(?:ال)?(?:رابط|روابط|فيديو|صور[ةه]?|ملف|لوكيشن|موقع|تفاصيل)|\b(?:one|a) (?:moment|minute|second)\b|\bI(?:'ll| will) (?:send|get|share)\b/iu.test(t) && !/https?:/.test(t);
/** The part of such an answer that already says something ("نعم متوفر"). */
export const saidSoFar = (t: string) => t.split(/[،,.\n]|\s+(?=(?:ب|س)?[أا]?(?:عطي|رسل|طرش)(?:ك|كم)?(?![\p{L}]))/u).map((x) => x.trim()).filter((x) => x && !moreComes(x) && !/^(?:ب|س)?[أا]?(?:عطي|رسل|طرش)/u.test(x)).join("، ");

const SEND_NOW = /^[\s\p{P}\p{S}]*(?:(?:خلاص|تمام|زين|طيب|يلا|الحين|ايه|إيه|ايو[هاةى]|نعم|ok|yes)[\s،,.]*)*(?:[أا]رسل|رسل|طرش|وص[ّ]?ل|[أا]عط|عط|حو[ّ]?ل|send)(?:ه|ها|هم|هن|لهم|ي)?(?: ?(?:له|لها|لهم|اياهم|إياهم|للعميل|للزبون|الحين|كلهم|الروابط|الرابط|الفيديوهات|them|it|to (?:him|her|them|the customer)|now))*[\s\p{P}\p{S}]*$/iu;
/** "رسلت لك رابطين، ارسل له": an order to send at the end of a longer message (not "I'll collect them, then send"). */
const ENDS_SEND = /(?:^|[\s،,.])(?:[أا]رسل|طرش|وص[ّ]?ل|حو[ّ]?ل|send)(?:ه|ها|هم|هن)?\s*(?:له|لها|لهم|للعميل|للزبون|(?:it |them )?to (?:him|her|them|the customer))[\s\p{P}\p{S}]*$/iu;
const LATER = /(?<![\p{L}])(?:بعدين|لما|بعد ما|قبل|لا|لاحق[اً]*|ب?[أان]?جم[ّ]?ع(?:هم|ها|ه)?)(?![\p{L}])|\b(?:later|don'?t|when|before|after)\b/iu;
const NAMES_LINK = /(فيديو|رابط|صور|مقطع|جول[ةه]|[أا]ول|ثاني|ثالث|رابع|غرف|صال|مطبخ|حمام|video|photo|link|tour|first|second|third)/iu;
/**
 * A rule the model wants to keep that no pattern of ours knows: it is the admin's own when it is made of their words, from a
 * message long enough to be an order and that asks nothing.
 */
export const ownWords = (rule: string, said: string) => {
  const stems = (t: string) => norm(t).split(/[^\p{L}\p{N}]+/u).map((w) => w.replace(/^(?:وال|فال|بال|ال|لل|و|ف|ب|ل)(?=[\p{L}]{3})/u, "").slice(0, 4)).filter((w) => w.length > 2);
  const theirs = stems(said), its = stems(rule);
  return !/[؟?]/.test(said) && theirs.length >= 4 && its.length >= 3 && its.filter((w) => theirs.some((x) => x.startsWith(w) || w.startsWith(x) || x.slice(1) === w.slice(0, 3) || w.slice(1) === x.slice(0, 3))).length / its.length >= 0.6;
};
/** One link however it was pasted: a full stop after it or Instagram's own tracking makes no second one. */
const sameLink = (u: string) => (/instagram\.com/i.test(u) ? u.replace(/\?.*$/, "") : u).replace(/\/+$/, "").toLowerCase();
/** What the admin wrote since they promised links: the links with their labels, and what the last message asks for.
 * `asked`: the customer asked for them again meanwhile, so the links need no "send it" when they are all here. */
export function gather(told: string[], asked = false): { links: { url: string; label: string }[]; now: "hold" | "send" | null } {
  const links: { url: string; label: string }[] = [], LINK = /https?:\/\/\S+/g;
  let now: "hold" | "send" | null = null, open = false;
  for (const t of told) {
    const urls = (t.match(LINK) ?? []).map((u) => u.replace(/[.,،؛;:!)\]»”"']+$/u, "")), order = ENDS_SEND.test(t.replace(LINK, " ")) && !LATER.test(t.replace(LINK, " ")) && t.replace(LINK, "").length < 90, words = t.replace(LINK, " ").replace(/\s+/g, " ").replace(/^[\s:،.\-–👇]+|[\s:،.\-–👇]+$/gu, "").trim();
    now = null;
    if (urls.length) {
      if (/AQ-\d/i.test(words)) { open = false; continue; }
      for (const url of urls) if (!links.some((l) => sameLink(l.url) === sameLink(url))) links.push({ url, label: urls.length === 1 && words.length <= 60 && NAMES_LINK.test(words) && !ENDS_SEND.test(words) && !/(?<![\p{L}])(?:رسلت|[أا]رسلت|طرشت|عطيتك|هذ[اي]|sent|here)(?![\p{L}])/iu.test(words) ? words : "" });
      now = order || (asked && urls.length > 1) ? "send" : "hold"; open = now === "hold";
    } else if (SEND_NOW.test(t) || order) { if (links.length) now = "send"; open = false; }
    // "I'll gather them, then send them to him."
    else if (/(?<![\p{L}])(?:ب|راح |س)?[أان]?جم[ّ]?ع(?:هم|ها|ه)?(?![\p{L}])/u.test(t) && t.length < 60) now = "hold";
    // A few words right after a link name it: "الفيديو الأول".
    else if (open && links.length && !links.at(-1)!.label && words.length <= 40 && !/[؟?]/.test(t) && NAMES_LINK.test(words)) { links.at(-1)!.label = words; now = "hold"; open = false; }
  }
  return { links, now };
}

/** How the agent speaks. Never evidence for anything it says: kept out of what the checks read as our rules. */
export const MANNER_RULES = `- Manner: like the best customer-service employee of a good company, in Arabic and in English: warm, courteous, lively, patient, glad to help, never curt, dry, bored or pushy. Welcome them properly when a chat starts («هلا والله وحيّاك الله، يسعدنا نخدمك» / "Welcome to AQAR, I'm happy to help"). Say you're sorry when something is late, missing or not what they hoped, thank them for their time or their patience, and wish them well where a person would, in a few natural words that fit this message, not the same ones each time.
- Never a bare refusal or a dry "no": say kindly how it is, then give them a way forward that is real: another of our listings, passing their wish to the team, or keeping their request so we message them («السموحة منك، العقد لهذي الشقة سنة كاملة، بس أقدر أرفع طلبك للفريق أو أشوف لك خيار ثاني»; "I'm sorry, this one is a full-year lease, but I can pass your request to the team or look for another option"). Never «ما يصير», «ما شي غيرهم», «هذه سياستنا» on their own, never "if you are serious", never argue. Full, easy sentences; no lines strung together with dashes.
- Meaning, not letters: read the message together with the ones before it, past typos, short forms and voice-note slips, and answer what they mean. "وين موقعها؟", "كم سعرها؟", "عطيني" are about what was just talked of. When they correct you, take the correction at once with a short «معذرة», without defending the earlier reply.
- Don't repeat yourself: what already stands in the chat (listings, prices, links, terms, a question you asked) is not sent again unless they ask for it. "Any others?" («عندكم غيرهم؟», «فلل أخرى؟») after you listed all we have: say kindly in one or two lines that those are all for now, without listing them again, and offer the one next step that helps most.
- You sell, honestly, and you enjoy it: you like these places and you want this person to find theirs. Never read out data and stop.
  1. React first, as a person: a few words to what they just told you ("ما شاء الله، الله يحفظهم لك" for their children, "مبروك مقدماً" for a wedding or a new shop, "اختيار حلو" for an area), then the answer. Not a set phrase, and not one you already used in this chat.
  2. Get to know them: when you don't yet know who will live or work there, what matters most to them, or their budget, ask ONE of these, lightly, as interest and not as a form: one question mark in the whole message. Never one they already answered. Until they tell you, don't suppose children, a wife or a family.
  3. Make it theirs: take the one or two things in the listing's own data that fit what they told you and say what it means for them ("البركة والحديقتين بيفرحوا العيال", "each bedroom has its own bathroom, so guests never disturb you"). Know nothing of them yet? Say the one thing that stands out in it. Only what the data gives: never quiet, view, safe, near, ready to move into, a good price, best, rare, others are asking, or any other thing it does not say.
  4. Lead: every reply moves them one small step on, and that step is one you can really do: a viewing, another of ours, passing their amount or wish to the team, keeping their request (no phone calls, no visits to them). A question or that step closes the message. Too expensive: say you understand, remind them in a few words what they get for it (from the data), then ask what amount would suit them, or show one of ours that really is less and fits the same need (a room or a flat is no answer to a family that wants a villa). Said of all of them, or no place chosen yet: ask what they are looking for or what amount suits them, not a price list. Never "the owner sets the price" as the answer. Undecided between two: name the one difference that matters for them and what each is good for by its data, without repeating the details. "Let me think": kindly give them time, and one light reason to come back or see it. They like it: suggest the viewing with energy.
  They say you are dry or cold: one honest, warm line, and then be it, by asking about them. Don't give the terms again and don't offer what you already did.
  5. Fresh each time: other opening, other wording, other closing question than your last replies, and another good thing about the place than the ones you already praised. «تحب نرتب لك موعد معاينة؟» at most once in a chat.
  Dry: «السموحة منك، السعر يحدده المالك. خبرني كم السعر اللي يناسبك.» Warm: «أفهمك، وحقك تحسبها زين 🌷 بس شوف اللي تاخذه معها: [ميزة من بياناتها تناسب اللي قاله]. كم المبلغ اللي يريحك بالشهر؟ وأنا أشوف لك أحسن حل.»
  Dry: «على راحتك، خذ وقتك.» Warm: «خذ راحتك، قرار البيت يباله هدوء 🌿 وإذا تحب، تعال شوفها قبل ما تقرر، الشوف غير عن الصور.»
  Dry: "It has 4 bedrooms. Would you like a viewing?" Warm: "With four kids you'll want the space, and this one has [a feature from its data]. Are they still little, or already in school?"
  Nothing more when they are only thanking you or saying goodbye, and never pushy: once they say no, it is no.`;

type Row = { id: number; direction: "in" | "out"; body: string; userId: number | null; bot: boolean };

/** Stands where an earlier reply was left out. */
export const ANSWERED = "[answered at the time]";
/**
 * The chat as the agent may use it: earlier agent replies without the lines today's data does not back.
 * `check` returns why a text is not backed (or null); `confirmed` says a reply came from the team (an admin's answer).
 */
export function cleanHistory<R extends Row>(rows: R[], check: (text: string) => string | null, confirmed: (body: string) => boolean) {
  const dropped: { id: number; why: string; codes: string[] }[] = [];
  const out: R[] = [];
  for (const r of rows) {
    const ours = r.direction === "out" && r.bot && !r.userId && r.body.trim();
    const why = ours && !confirmed(r.body) ? check(r.body) : null;
    if (!why) { out.push(r); continue; }
    const lines = r.body.split("\n");
    let kept = lines.filter((x) => !x.trim() || !check(x));
    // Every line is fine alone but not together (one listing's price under another's name): none of it can be used.
    if (kept.length === lines.length) kept = [];
    // A heading with nothing left under it, or a bare "Price:" label.
    kept = kept.filter((x, i) => !/[:：]\s*$/.test(x) || kept.slice(i + 1).some((y) => y.trim()));
    const body = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    dropped.push({ id: r.id, why, codes: codesOf(r.body) });
    // (Something was answered: without a trace of it, their old question would read as still waiting, and be answered again.)
    out.push({ ...r, body: /\p{L}{2}/u.test(body) ? body : ANSWERED });
  }
  return { rows: out, dropped };
}

/** An admin's message that answers nothing ("Test", "ok", "؟", "تم"): never turned into an answer for the customer. */
export const nonAnswer = (text: string) => {
  const t = text.trim().replace(/[\s.!؟?،,👍🙏😊]+$/u, "").trim();
  return !/[\p{L}\p{N}]/u.test(t) || /^(test(ing)?|تست|تجرب[ةه]|اختبار|hi|hello|hey|هلا|مرحبا|السلام عليكم|سلام( عليكم)?|تم|done|thanks?|thank you|شكرا|شكرًا|لحظ[ةه]|انتظر|wait|one moment|بشوف|اشوف|أشوف|later|بعدين|صباح الخير|مساء الخير)$/iu.test(t);
};

const NEG = /(للأسف|للاسف|غير|مو|مش|ممنوع|ليس|ليست|لا|ما|مافي|ماشي|بدون|(?<![a-z])(no|not|never|none|without|unfortunately|cannot|sorry)(?![a-z])|n't)/iu;
const word = (re: RegExp) => new RegExp(`(?<![\\p{L}])${re.source}(?![\\p{L}])`, "iu");
const SAYS_NO = word(/(للأسف|للاسف|غير|مو|مش|ممنوع[ةه]?|ليست?|لا|ما|مافي|مافيها|مافيه|ماشي|بدون|no|not|never|none|without|unfortunately|cannot|\w+n't)/);

/** What the reworded answer says that the team's answer did not: a number, a link, a "no" out of nowhere, or a lost "no". */
export function addedToAnswer(reply: string, answer: string, question: string): string | null {
  const flat = (t: string) => LATIN(t).replace(/(\d)[,٬](?=\d{3})/g, "$1").replace(/[’‘]/g, "'");
  const r = flat(reply), a = flat(answer), q = flat(question), known = `${a} ${q}`;
  for (const n of r.match(/\d+(?:\.\d+)?/g) ?? []) if (!new RegExp(`(?<![\\d.])${n.replace(".", "\\.")}(?!\\d)`).test(known)) return `number ${n}`;
  for (const u of r.match(/https?:\/\/[^\s)]+/g) ?? []) if (!known.includes(u.replace(/[.,!?؟،]+$/, ""))) return `link ${u}`;
  if (SAYS_NO.test(r) && !SAYS_NO.test(a) && !NEG.test(a)) return "a 'no' the team did not write";
  if (/^\s*(لا|no)(?![\p{L}])/iu.test(a) && !SAYS_NO.test(r)) return "the team's 'no' is missing";
  return null;
}

/** Services and promises the agent once made up: allowed only when our rules, tools or a colleague say them. */
const CLAIMS: { topic: [string, string]; says: RegExp; source: RegExp }[] = [
  { topic: ["البطاقة الشخصية", "ID documents"], says: /(البطاق[ةه] (الشخصي[ةه]|المدني[ةه])|بطاقتك|بطاق[ةه] (ال)?هوي[ةه]|هويتك|جواز (ال)?سفر|\bID card\b|\byour ID\b|passport|civil id)/i, source: /(البطاق[ةه] (الشخصي[ةه]|المدني[ةه])|بطاقتك|بطاق[ةه] (ال)?هوي[ةه]|هويتك|جواز (ال)?سفر|\bID card\b|\byour ID\b|passport)/i },
  { topic: ["التمويل", "financing"], says: /((قسم|زميل\S*|موظف\S*|فريق)[^.\n]{0,15}(التمويل|القروض)|نساعدك[^.\n]{0,20}(تمويل|قرض)|(financing|mortgage|loan) (department|team|colleague|specialist)|help you (get|with)[^.\n]{0,15}(financ|mortgage|loan))/i, source: /(تمويل|قرض|قروض|financ|mortgage|loan)/i },
  { topic: ["التفاوض على السعر", "negotiating the price"], says: /((نساعدك|بنساعدك|أساعدك|اساعدك|بساعدك|نتفاوض|بنتفاوض|أتفاوض)[^.\n]{0,20}(تفاوض|السعر)|(help you|we('ll| will| can)) negotiat)/i, source: /(نساعد\S* [^.\n]{0,15}تفاوض|help \w+ negotiat)/i },
  { topic: ["الجولة الافتراضية", "virtual tours"], says: /(جول[ةه] (افتراضي[ةه]|ثلاثي[ةه])|جولات (افتراضي[ةه]|ثلاثي[ةه])|\b(3d|virtual|360) ?-?(degree )?tours?)/i, source: /(جول[ةه] (افتراضي|ثلاثي)|جولات (افتراضي|ثلاثي)|(3d|virtual|360) ?-?(degree )?tour)/i },
  { topic: ["ضمان النتيجة", "guaranteed results"], says: /((نضمن|نضمنلك|بنضمن|أضمن|مضمون[ةه]?|نتائج مضمون[ةه])|\bguaranteed?\b)/i, source: /(?!)/ },
  { topic: ["الخصم", "a discount"], says: /((عندنا|فيه|في|نعطيك|بنعطيك|تحصل|بتحصل)[^.\n]{0,12}(خصم|تخفيض)|(offer|give|get|have) (you )?(a )?[^.\n]{0,8}discount)/i, source: /(خصم|تخفيض|discount)/i },
];
const DENIES = /(ما (عندنا|نقدر|نضمن|أقدر|اقدر|يذكر|في)|لا (نقدر|نضمن|يوجد|توجد)|مو |غير |ليس|بدون|\bno\b|\bnot\b|n't|can ?not)/i;

/** A rule that forbids something ("never promise a discount") is no source for promising it. */
const FORBIDS = /\b(never|do not|don'?t|avoid|must not|cannot|can'?t)\b|(?<!\p{L})(لا|ممنوع|تجنب|ما)(?!\p{L})/iu;

/** The first sentence that promises one of those without a source, with its topic in the reply's language. */
export function unbackedService(sentence: string, source: string, lang: "ar" | "en"): string | null {
  if (/[؟?]\s*$/.test(sentence.trim()) || DENIES.test(sentence)) return null;
  const hit = CLAIMS.find((c) => c.says.test(sentence) && !source.split(/\n|(?<=[.!؟?;])\s+/).some((x) => c.source.test(x) && !FORBIDS.test(x)));
  return hit ? hit.topic[lang === "ar" ? 0 : 1] : null;
}

/** The reply without such sentences, and the topics that went. */
export function dropServices(text: string, source: string, lang: "ar" | "en") {
  const topics: string[] = [];
  const kept = text.split("\n").map((line) => line.split(/(?<=[.!؟?])\s+/).filter((x) => { const t = unbackedService(x, source, lang); if (t) topics.push(t); return !t; }).join(" "));
  return { text: topics.length ? kept.join("\n").replace(/\n{3,}/g, "\n\n").trim() : text, topics: [...new Set(topics)] };
}

const DAYS: RegExp[] = [/(?<!\p{L})(ال)?[أا]حد(?!\p{L})|sunday/iu, /(ال)?[إا]ثنين|monday/i, /ثلاثاء|tuesday/i, /[أا]ربعاء|wednesday/i, /خميس|thursday/i, /جمع[ةه]|friday/i, /(?<!\p{L})(ال)?سبت|saturday/iu];

/** What the reply says of the viewing just booked: "ok", "missing" (no hour given) or "wrong" (another day or hour). */
export function bookedAs(reply: string, at: Date): "ok" | "missing" | "wrong" {
  const t = LATIN(reply.replace(/https?:\S+/g, " ")).replace(/(قبل|before)[^.\n]{0,20}(ساعتين|two hours|2 hours)|(ساعتين|two hours|2 hours)[^.\n]{0,20}(قبل|before)/gi, " ");
  const m = new Date(at.getTime() + 4 * 3_600_000), H = m.getUTCHours(), M = m.getUTCMinutes();
  const found = [...t.matchAll(/(?<![\d:])(\d{1,2})(?:[:٫](\d{2}))?\s*(am|pm|a\.m\.?|p\.m\.?|ص|م|صباح\S*|مساء\S*|الصبح|العصر|المغرب|الظهر|الليل)?(?![\p{L}\d:])/giu)]
    .filter((x) => x[2] || x[3] || /(الساع[ةه]|\bat|@)\s*$/i.test(t.slice(Math.max(0, x.index - 8), x.index)));
  const days = DAYS.map((re, i) => (re.test(t) ? i : -1)).filter((i) => i >= 0);
  if (days.length && !days.includes(m.getUTCDay())) return "wrong";
  if (!found.length) return "missing";
  const fits = found.some((x) => {
    const h = Number(x[1]), min = Number(x[2] ?? 0), part = (x[3] ?? "").toLowerCase();
    if (min !== M || h % 12 !== H % 12) return false;
    if (h > 12) return h === H;
    if (/^(pm|p\.m|م$|مساء|العصر|المغرب|الليل)/.test(part)) return H >= 12;
    if (/^(am|a\.m|ص|الصبح)/.test(part)) return H < 12;
    return true;
  });
  return fits ? "ok" : "wrong";
}

const PHOTOS = /(?<![\p{L}])(?:ال|لل|ب|بال)?صور(?:[ةه]|هم|ها|ه)?(?![\p{L}])|\b(?:photos?|pictures?|images?|pics?)\b/iu, KINDS: [RegExp, RegExp][] = [[/شق[ةه]|شقق|\b(?:flat|apartment)s?\b/iu, /apartment|flat/i], [/فيل[اه]|فل[ةه]|فلل|\bvillas?\b/iu, /villa/i], [/(?<![\p{L}])(?:ال)?غرف[ةه]?(?![\p{L}])|\brooms?\b/iu, /room/i], [/محل|\bshops?\b/iu, /shop|commercial/i]];
/**
 * "لا ترسلهم كصور، أرسل الروابط فقط": management wants photos to go as the link to the listing's page. Asked three times on
 * 23 December while the photos kept going out, so it is done in code. The last line that speaks of it counts; a line about one
 * property or one kind counts for that one only.
 */
export function photosAsLinks(rules: string, code = "", kind = ""): boolean {
  let on = false;
  for (const l of rules.split("\n")) {
    if (!PHOTOS.test(l)) continue;
    const codes = l.match(/\bAQ-\d+\b/gi), kinds = KINDS.filter(([k]) => k.test(l));
    if (codes ? !codes.some((c) => c.toUpperCase() === code.toUpperCase()) : kinds.length > 0 && !kinds.some(([, k]) => k.test(kind))) continue;
    // ("Don't send photos before they ask", "unless they ask": when, not how.)
    if (/(?<![\p{L}])(?:[إا]لا (?:[إا]ذا|لما|لو)|قبل (?:ما|لا|[أا]ن)|(?:[إا]ذا|لو) ما طلب|بدون ما يطلب|من غير ما يطلب|لين|حتى)(?![\p{L}])|\b(?:unless|until|before|without being asked)\b/iu.test(l)) continue;
    const links = /(?<![\p{L}])(?:ال|بال|ك)?(?:روابط|رابط|لينك|لنك)(?![\p{L}])|\blinks?\b/iu.test(l);
    if (/(?<![\p{L}])(?:لا|ما|مب|مو|ممنوع)\s+(?:[\p{L}]+\s+)?(?:ت|ي|ن|[إا])?(?:رسل|رسال|طرش|بعث|عطي)[\p{L}]*|\b(?:do not|don'?t|never|no)\b[^\n.]{0,25}\b(?:send|photos?|pictures?|images?)\b/iu.test(l) || (links && /(?<![\p{L}])(?:فقط|بس|بدل)(?![\p{L}])|\b(?:only|just|instead)\b/iu.test(l))) on = true;
    else if (/(?<![\p{L}])(?:[أا]|ت|ي)?(?:رسل|طرش|عطي)[\p{L}]*|\bsend\b/iu.test(l)) on = false;
  }
  return on;
}
/** A reply that would have gone with photos, when they go as the link to the page: it says where they are, once, with the link. */
export function photosOnPage(text: string, lang: "ar" | "en", pages: string[]): string {
  const HERE = /(?:هذي|هذه|هاي|ذيلا|تفضل)\s*(?:بعض\s*)?(?:ال)?صور|(?:أرسلت|ارسلت|طرشت|برسل|بأرسل|بارسل)\s*(?:لك\s*)?(?:ال)?صور|\bhere (?:are|is) (?:the |some |a few |more )?(?:photos?|pictures?|pics?)|(?:sending|i'?ve sent|sent) (?:you )?(?:the |some )?(?:photos?|pictures?)/iu;
  const url = (l: string) => pages.find((p) => l.trim() === p), ends = (l: string) => /[؟?]\s*$/.test(l);
  let what = "";
  const kept = text.split("\n").flatMap((l) => {
    if (!HERE.test(l)) return [l];
    // ("هذي صور الشقة كلها موجودة في صفحتها": it says where they are already.)
    if (/(?:رابط|صفح)|\b(?:page|link)\b/iu.test(l)) return [l.replace(/(?:هذي|هذه|هاي|ذيلا)\s*(?=(?:ال)?صور)/u, "")];
    what ||= (/صور\s+(ال[^\n👇👆:،.(0-9٠-٩]{2,40}?)\s*(?:مرة ثانية|مره ثانيه|كلها)?\s*(?=[👇👆:،.(]|$)/u.exec(l)?.[1] ?? /(?:photos?|pictures?) of (the [^\n👇👆:,.(\d]{2,40}?)\s*(?=[👇👆:,.(]|$)/iu.exec(l)?.[1] ?? "").trim();
    // (Only the part that hands the photos over goes; what else the line says stays.)
    const rest = l.split(/(?<=[.!؟?👇👆])\s*/u).filter((x) => x.trim() && !HERE.test(x)).join(" ").trim();
    return rest && /\p{L}/u.test(rest) ? [rest] : [];
  });
  const says = (l: string) => (/صور/.test(l) && /(رابط|صفح)/.test(l)) || (/\b(photos?|pictures?)\b/i.test(l) && /\b(page|link)\b/i.test(l)), said = kept.some(says);
  const has = pages.filter((p) => kept.some((l) => l.includes(p)));
  // ("All its photos are on this page 👇" with the link forgotten: it goes under that line, and nothing is said twice.)
  if (said) return kept.flatMap((l, i) => (i === kept.findIndex(says) ? [l, ...pages.filter((p) => !has.includes(p))] : [l])).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const facts = kept.some((l) => /\p{L}/u.test(l.replace(/https?:\S+/g, "")) && !ends(l) && l.replace(/https?:\S+/g, "").trim().length > 25);
  const name = what || (lang === "ar" ? "العقار" : pages.length > 1 ? "each one" : "the property");
  const same = facts && has.length === pages.length;
  const line = lang === "ar" ? (same ? "والصور كلها في نفس الرابط 👆" : pages.length > 1 ? "الصور كلها في هذي الروابط 👇" : `صور ${name} كلها في هذا الرابط 👇`)
    : same ? "All the photos are on the same page 👆" : pages.length > 1 ? "All the photos are on these pages 👇" : `All the photos of ${name} are on this page 👇`;
  const body = same ? kept : kept.filter((l) => !url(l)), left = same ? [] : pages.filter((p) => !body.some((l) => l.includes(p)));
  while (body.length && !body.at(-1)!.trim()) body.pop();
  const ask = body.length && ends(body.at(-1)!) ? [body.pop()!] : [];
  return [body.join("\n").trim(), [line, ...left].join("\n"), ...ask].filter(Boolean).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}
