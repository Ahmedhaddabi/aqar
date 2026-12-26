// Staff type plain text; the website receives safe HTML paragraphs (nothing typed can inject markup).
const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
/** Every number is shown as 0-9, in Arabic too (the client's wish of 26 December): "٥٠٠" and the Persian "۵۰۰" become "500". */
export const latinDigits = (t: string) => t.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/(?<=\d)٫(?=\d)/g, ".").replace(/(?<=\d)٬(?=\d{3})/g, ",");

export function textToHtml(text: string) {
  return latinDigits(text).trim().split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`).join("");
}

export function htmlToText(html: string) {
  return latinDigits(html).replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>\s*<p>/gi, "\n\n").replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
}

export const slugify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** (lat, lng) from a pasted Google Maps link, or null. */
export function coordsFromLink(url: string): [number, number] | null {
  // (The place's own pin first; "@…" is only where the view is centred.)
  const patterns = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /\/(?:search|place)\/(-?\d+\.\d+)(?:,|%2C)[+\s]*(-?\d+\.\d+)/,
    /[?&](?:q|query|ll|destination|daddr)=(-?\d+\.\d+)(?:,|%2C)[+\s]*(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/];
  for (const pattern of patterns) {
    const m = pattern.exec(url);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return [lat, lng];
    }
  }
  return null;
}

const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const MONTHS_EN = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** A weekday written next to a date always matches that date ("الجمعة ٢٤ ديسمبر" → "الخميس ٢٤ ديسمبر"): models often pair them wrongly. */
export function fixWeekdays(text: string, now = new Date()) {
  const plain = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
  const weekday = (day: number, month: number, year?: number) => {
    let at = Date.UTC(year ?? now.getUTCFullYear(), month, day);
    // No year written: the nearest one to today (in December, "3 January" is next year's).
    if (year == null) { if (at < now.getTime() - 183 * 86_400_000) at = Date.UTC(now.getUTCFullYear() + 1, month, day); else if (at > now.getTime() + 183 * 86_400_000) at = Date.UTC(now.getUTCFullYear() - 1, month, day); }
    const d = new Date(at);
    return day >= 1 && d.getUTCDate() === day && d.getUTCMonth() === month ? d.getUTCDay() : -1;
  };
  const arMonths = MONTHS_AR.map(plain), any = "[أإآا]";
  const arDay = "(ال(?:[أا]حد|[إا]ثنين|ثلاثاء|[أا]ربعاء|خميس|جمع[ةه]|سبت))";
  const enDay = "(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)";
  const months = MONTHS_AR.map((m) => m.replace(/[أإآا]/g, any)).join("|");
  // "باكر الأربعاء" said on a Wednesday: tomorrow's own name. ("Not tomorrow, Saturday is free" has a comma: another day.)
  const today = new Date(now.getTime() + 4 * 3_600_000).getUTCDay();
  return text
    .replace(new RegExp(`(باكر|بكر[ةه])(\\s+(?:يوم\\s+)?\\(?)${arDay}`, "g"), (_a, w, gap) => `${w}${gap}${DAYS_AR[(today + 1) % 7]}`)
    .replace(new RegExp(`\\b(tomorrow|today)(\\s+\\(?)${enDay}\\b`, "gi"), (_a, w: string, gap) => `${w}${gap}${DAYS_EN[(today + (/^tom/i.test(w) ? 1 : 0)) % 7]}`)
    .replace(new RegExp(`${enDay}(\\s+\\()(tomorrow|today)\\b`, "gi"), (_a, _d, gap, w: string) => `${DAYS_EN[(today + (/^tom/i.test(w) ? 1 : 0)) % 7]}${gap}${w}`)
    .replace(new RegExp(`${arDay}([،,]?\\s*\\(?(?:يوم\\s+)?)([\\d٠-٩]{1,2})(\\s+)(${months})`, "g"), (all, _d, gap, n, sp, m) => {
      const w = weekday(Number(plain(n)), arMonths.indexOf(plain(m)));
      return w < 0 ? all : `${DAYS_AR[w]}${gap}${n}${sp}${m}`;
    })
    .replace(new RegExp(`${enDay}(,?\\s+(?:the\\s+)?)(\\d{1,2})((?:st|nd|rd|th)?\\s+(?:of\\s+)?)(${MONTHS_EN.join("|")})\\b`, "gi"), (all, _d, gap, n, sp, m) => {
      const w = weekday(Number(n), MONTHS_EN.indexOf(m.toLowerCase()));
      return w < 0 ? all : `${DAYS_EN[w]}${gap}${n}${sp}${m}`;
    })
    .replace(new RegExp(`${enDay}(,?\\s+)(${MONTHS_EN.join("|")})(\\s+)(\\d{1,2})(?!\\d)`, "gi"), (all, _d, gap, m, sp, n) => {
      const w = weekday(Number(n), MONTHS_EN.indexOf(m.toLowerCase()));
      return w < 0 ? all : `${DAYS_EN[w]}${gap}${m}${sp}${n}`;
    })
    .replace(new RegExp(`(?:${arDay}|${enDay})([،,]?\\s*\\(?)(\\d{4})-(\\d{2})-(\\d{2})`, "gi"), (all, ar, _en, gap, y, m, d) => {
      const w = weekday(Number(d), Number(m) - 1, Number(y));
      return w < 0 ? all : `${(ar ? DAYS_AR : DAYS_EN)[w]}${gap}${y}-${m}-${d}`;
    });
}

/** Egyptian forms a model slips into, said the Omani way ("ما نضمنش" → "ما نضمن", "ما فيش" → "ما في"). */
/** Feminine forms the model slips into, said to a customer who did not say she is a woman: "ارسلي النموذج" → "ارسل النموذج". */
export function masculine(text: string) {
  const verb = (from: string, to: string) => { text = text.replace(new RegExp(`(?<![\\p{L}])([وف]?)${from}(?=(ه|ها|هم|لي|لنا|نا)?(?![\\p{L}]))`, "gu"), `$1${to}`); };
  text = text.replace(/قوليلي|قولي لي/g, "قول لي").replace(/(?<![\p{L}])قولي(?![\p{L}])/gu, "قول لي").replace(/(?<![\p{L}])(تبين|تبغين)(?![\p{L}])/gu, "تبا");
  for (const v of ["ارسل", "أرسل", "اكتب", "اختار", "شوف", "جرب", "احجز", "اضغط", "افتح", "ادخل", "حدد", "تواصل", "اتصل"]) verb(`${v}ي`, v);
  for (const [f, m] of [["عطيني", "عطني"], ["خبريني", "خبرني"], ["تقدرين", "تقدر"], ["تحبين", "تحب"], ["تريدين", "تريد"], ["تفضلين", "تفضل"], ["تشوفين", "تشوف"], ["تعبين", "تعبي"], ["ترسلين", "ترسل"], ["تقصدين", "تقصد"]]) verb(f, m);
  return text;
}
/** "I've checked with our team and will reply once I hear back": asked, not checked. */
/** "your viewing of the Commercial in Al Khoudh": the kind of property as people say it. */
export const kindInWords = (t: string) => t.replace(/\b(the) (Apartment|Villa|Shop|Room|Land|Office|Building|House|Townhouse|Studio|Warehouse|Farm|Commercial)(?= (?:in|for|at|is)\b)/gi, (_m, the: string, kind: string) => `${the} ${/commercial/i.test(kind) ? "commercial space" : kind.toLowerCase()}`);
/** "المستأجر عادة ما يدفع عمولة" reads as "usually pays" too: say it plainly. */
export const plainNegation = (t: string) => t.replace(/عاد[ةه]ً?\s+ما\s+يدفع(?![\p{L}])/gu, "في العادة ما عليه");
/** No "حبيبي" to a customer. */
export const noPetNames = (text: string) => text.replace(/[ ،,]*(?<![\p{L}"«])(?:يا\s+)?(?:حبيبي|حبيبتي)(?![\p{L}"»])/gu, "").replace(/^[ ،,]+/gm, "");
export const askedNotChecked = (t: string) => t.replace(/\bI(?:'|’)?(?: ha)?ve checked (?:(?:that|this|it) )?with (our|the)( AQAR)? team( on)?(?=[^.!?\n]*\b(?:will|once|hear)\b)/gi, (_a, w: string, q?: string, on?: string) => `I've asked ${w}${q ?? ""} team${on ? " about" : ""}`);
export function omaniWords(text: string) {
  const end = "(?=[\\s،,.؟?!:؛)]|$)", start = "(?<=^|[\\s(،])";
  const swap: [string, string][] = [["(?:ما ?فيش|مفيش)", "ما في"], ["ما عنا", "ما عندنا"], ["بيردوا", "بيردون"], ["بيتواصلوا", "بيتواصلون"], ["بيرتبوا", "بيرتبون"], ["([نيتأا])جوف", "$2شوف"], ["دلوقتي", "الحين"], ["بردوا? (علي\\S{1,3}|لكم?)", "بيردون $2"], ["بسأ(?:تأ|تا)كد", "بتأكد"], ["بسأ(?!ل)(?=[\\u0621-\\u064A]{2})(\\S+)", "ب$2"], ["(?:هذا )?من راسي", ""], ["(ال)?مأجور([ةه])?", "$2مؤجر$3"], ["جيكت", "شيكت"], ["(?:نسو[ّ]?ق|بنسو[ّ]?ق) لك مباشرة مع", "ننسق لك مباشرة مع"], ["تبا أشوف(ها|ه|هم)", "تبا تشوف$2"], ["علشان", "عشان"], ["(?:إزاي|ازاي)", "كيف"], ["(?:عايز|عاوز|تبغي|تبغى|تبي)", "تبا"], ["(?:يبغي|يبغى|يبي)", "يبا"], ["(?:كده|كدا)", "كذا"], ["مؤثر[ةه]", "مؤثثة"], ["حنا", "احنا"], ["(?:شنو|وش|شنهو)", "ايش"], ["(?:أبشر|ابشر)", "حاضر"], ["(?:إيه|ايه)(?=[،,!. ])", "نعم"], ["كتير", "واجد"], ["(?:هلق|هلأ)", "الحين"], ["(?:بدك)", "تبا"], ["تبا (?:أشوف|اشوف)(?=\\s+(?:ال)?صور)", "تبا تشوف"], ["المحل تجاري", "المحل التجاري"], ["سأتأكد", "بتأكد"], ["سأسأل", "بسأل"], ["بتعتمد", "تعتمد"], ["بيعتمد", "يعتمد"]];
  let t = text.replace(/(^|\s)لـ(?=[\u0621-\u063A\u0641-\u064A])/gm, "$1ل"); // "لـمطعم" → "لمطعم"
  for (const [from, to] of swap) t = t.replace(new RegExp(`${start}([وف]?)${from}${end}`, "gm"), `$1${to}`);
  t = t.replace(/(\S) {2,}(?=\S)/g, "$1 ").replace(/ +(?=[.،؟!\n]|$)/g, "");
  // (Real verbs that end in ش stay: يعيش، يناقش، يفتش…)
  return t.replace(new RegExp(`${start}(و?ما )([بنيتأ]\\S{2,7})ش${end}`, "gm"), (all, ma, v) => (/(عي|ناق|فت|هم|غ|نق|رش|دش|كم|طن)$/.test(v) ? all : `${ma}${v}`));
}

/** Stiff written Arabic said the way people text in Muscat ("هل ترغب في معاينة؟" → "تبا معاينة؟"). Words only: the meaning, numbers and links stay. */
export function chattyAr(text: string) {
  const swap: [string, string][] = [["هل (?:تود|ترغب|تريد|تفضل|تحب) (?:في |أن |ان |ب(?=\\S))?", "تبا "], ["(?:تود|ترغب) (?:في |أن |ان )", "تبا "], ["تريد(?![\\p{L}])", "تبا"], ["يمكنني(?![\\p{L}])", "أقدر"], ["يمكنك(?![\\p{L}])", "تقدر"], ["(?:إذا|اذا) كان لديك(?![\\p{L}])", "إذا عندك"], ["هل لديك(?![\\p{L}])", "عندك"],
    ["لدينا(?![\\p{L}])", "عندنا"], ["لديك(?![\\p{L}])", "عندك"], ["سيتم(?![\\p{L}])", "بيتم"], ["أخبرني(?![\\p{L}])", "خبرني"], ["لا (?:يوجد|توجد)(?![\\p{L}])", "ما شي"], ["غرفتا نوم(?![\\p{L}])", "غرفتين نوم"], ["دورتا مياه(?![\\p{L}])", "دورتين مياه"]];
  return swap.reduce((t, [from, to]) => t.replace(new RegExp(`(?<![\\p{L}])([وف]?)${from}`, "gu"), `$1${to}`), text);
}
