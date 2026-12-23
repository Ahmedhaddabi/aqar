// What counts as true in a WhatsApp chat. Learned from the real chats of Nov-Dec 2026: a listing the agent invented once
// stayed in the chat, and every later reply could "prove" itself by it. Here an earlier reply of the agent is no proof:
// each line must still agree with today's listings, or have been written or confirmed by a person of the team.
// No database and no AI in this file, so all of it is tested on its own (scripts/test-wa-facts.mts).

const LATIN = (t: string) => t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
export const codesOf = (t: string) => [...new Set([...t.matchAll(/\b[A-Z]{2,6}-[A-Z]?\d[\w-]*/gi)].map((m) => m[0].toUpperCase()).filter((c) => !/^(REQ|INV|QUO)-/.test(c)))];

type Row = { id: number; direction: "in" | "out"; body: string; userId: number | null; bot: boolean };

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
    if (/\p{L}{2}/u.test(body)) out.push({ ...r, body });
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
  { topic: ["البطاقة الشخصية", "ID documents"], says: /(البطاق[ةه] (الشخصي[ةه]|المدني[ةه])|بطاقتك|جواز (ال)?سفر|\bID card\b|\byour ID\b|passport|civil id)/i, source: /(البطاق[ةه] (الشخصي[ةه]|المدني[ةه])|بطاقتك|جواز (ال)?سفر|\bID card\b|\byour ID\b|passport)/i },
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
