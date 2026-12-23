// Replies whose every fact has a source (lib/wa-sourced.ts), with a pretend AI and no database:
// npx tsx scripts/test-wa-sourced.mts
import { COUNTS, whichVisit, sameAgain, asMessage, askedBefore, tidy, lineFault, type Line, listingSources, numbersIn, readLines, type Source, sourcedReply, sum, toolSources, fixLines, filled } from "@/lib/wa-sourced";
import type { ChatRequest, ChatResponse } from "@/lib/wa-agent";

let failed = 0;
const check = (name: string, ok: boolean, extra: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${typeof extra === "string" ? extra : JSON.stringify(extra)}`}`); if (!ok) failed++; };
const flat = { code: "AQ-1", type: "Apartment", purpose: "rent (OMR per month)", priceOMR: 200, bedrooms: 2, bathrooms: 2, sizeSqm: 90, furnished: "Unfurnished", area: "الموالح", areaNames: ["الموالح", "Al Mawaleh"], photos: "yes (send_photos)", exactLocation: "not shared (area only)", link: "https://aqar.test/ar/properties/AQ-1" };
const villa = { ...flat, code: "AQ-2", type: "Villa", purpose: "sale (OMR)", priceOMR: 220000, bedrooms: 5, bathrooms: 6, area: "بوشر", areaNames: ["بوشر", "Bawshar"], link: "https://aqar.test/ar/properties/AQ-2" };
const texts = { "AQ-1": "شقة للعوائل فقط\nالماء والكهرباء على المستأجر", "AQ-2": "الفيلا مؤجرة بدخل 1450 ريال شهريا\nمساحة الأرض 600 متر" };
const src = [...listingSources(flat, texts["AQ-1"], "ar"), ...listingSources(villa, texts["AQ-2"], "ar"), { id: "R1", text: "11 rent cheques and cheque 12 against damage" }, ...toolSources("viewing_times", { code: "AQ-1", times: [{ say: "الأحد ٢٧ ديسمبر، ٤:٠٠ م" }] }, 1, "ar", () => true)];
const by = new Map<string, Source>(src.map((s) => [s.id, s]));
const L = (t: string, s: string[] = [], k: Line["k"] = "fact", more: Partial<Line> = {}): Line => ({ t, s, k, ...more });
const fault = (l: Line, ok: string[] = [], customer = "") => lineFault(l, by, new Set(ok), customer);

check("a price written by its id is fine and is filled in", !fault(L("الإيجار {AQ-1.price}")) && asMessage([L("الإيجار {AQ-1.price}")], by, [], "كم").startsWith("الإيجار 200 ريال بالشهر"));
check("a number that its own source has is fine, one of another listing is not", !fault(L("فيها غرفتين و 2 حمام", ["AQ-1.rooms"])) && !!fault(L("فيها 5 غرف", ["AQ-1.rooms"])), fault(L("فيها 5 غرف", ["AQ-1.rooms"])));
check("Arabic digits are read too", !!fault(L("الإيجار ٢٥٠ ريال", ["AQ-1.price"])) && !fault(L("المساحة ٩٠ متر", ["AQ-1.size"])));
check("a fact without a source, an id we don't have and a hand-typed link are refused", !!fault(L("الشقة قريبة من المسجد")) && !!fault(L("x", ["AQ-9.price"])) && !!fault(L("{AQ-9.price}")) && !!fault(L("https://evil.test/x", ["AQ-1.link"])) && !!fault(L("{AQ-1.rooms}")));
check("'booked' needs the tool that booked it", !!fault(L("تم، حجزت لك المعاينة", ["V1.1"], "done")) && !!fault(L("تم حجز المعاينة", ["AQ-1.what"])) && !fault(L("تم، حجزت لك", ["V1.1"], "done"), ["V1.1"]));
check("the budget the customer wrote may be repeated", !fault(L("بحدود 300 ريال ما عندنا", ["AQ-1.what"]), [], "ميزانيتي 300"));
check("a sum is worked out here", sum("220000/(1450*12)") > 12.6 && sum("220000/(1450*12)") < 12.7 && Number.isNaN(sum("process.exit()")) && Number.isNaN(sum("2*(3")));
check("a sum from the sources is fine, a wrong result or a made-up number in it is not", !fault(L("ترجع قيمتها في حوالي 12.6 سنة", ["AQ-2.price", "AQ-2.t1"], "fact", { calc: "220000/(1450*12)" }))
  && !!fault(L("ترجع في 9 سنوات", ["AQ-2.price", "AQ-2.t1"], "fact", { calc: "220000/(1450*12)" })) && !!fault(L("ترجع في 11 سنة", ["AQ-2.price", "AQ-2.t1"], "fact", { calc: "220000/(1600*12)" })));
check("an unknown needs its topic", !!fault(L("مو مذكور", ["AQ-1.what"], "unknown")) && !fault(L("مو مذكور، سألت الفريق", ["AQ-1.what"], "unknown", { topic: "القطط" })));
check("list numbers and listing codes are not figures", !fault(L("1. شقة AQ-1 في الموالح", ["AQ-1.what"])));
{ const U = "https://www.google.com/maps?q=23.5,58.2", at = new Map([...by, ...listingSources({ ...flat, exactLocation: U }, texts["AQ-1"], "ar").map((x) => [x.id, x] as const)]), place = L("وهذا موقعها على الخريطة", ["AQ-1.map"]);
  check("a line about its place brings the map link when the writer forgot it, once; no link when the place is not shared", asMessage([place], at, [], "وين موقعها ؟").endsWith(U) && asMessage([L("وهذا موقعها: {AQ-1.map}")], at, [], "وين موقعها ؟").match(/maps/g)?.length === 1 && !asMessage([place], by, [], "وين موقعها ؟").includes("maps"), asMessage([place], at, [], "وين موقعها ؟"));
  check("a shared exact spot is not called approximate", /exact spot/.test(lineFault(L("وهذا موقعها التقريبي على الخريطة", ["AQ-1.map"]), at, new Set(), "") ?? "") && !lineFault(place, at, new Set(), "") && !/exact spot is shared/.test(fault(L("هذا موقعها التقريبي", ["AQ-1.map"])) ?? "")); }
check("who may rent it brings the page too; 'about about 8%' is said once", asMessage([L("للأسف للعوائل فقط", ["AQ-1.who"])], by, [], "").includes("https://aqar.test/ar/properties/AQ-1") && asMessage([L("العائد حوالي حوالي 8%", ["R1"])], by, [], "") === "العائد حوالي 8%");
check("a count or 'the only one' is read against everything we have", ["Right now we have one villa, and it's for sale", "هذي الفيلا الوحيدة للإيجار", "عندنا فيلا وحدة للبيع", "هذي كل الشقق"].every((t) => COUNTS.test(t)) && !["عندنا فيلا للبيع", "We have a villa in Bawshar", "تبا وحدة منهم؟", "كل غرفة مع دورة مياه"].some((t) => COUNTS.test(t)));
check("a numbered list with a line under each item counts on, and one that lost its first item starts at 1", asMessage([L("1) غرفة", ["R1"]), L("إيجارها كذا", ["R1"]), L("2) محل", ["R1"]), L("إيجاره كذا", ["R1"])], by, [], "").includes("2) محل") && asMessage([L("2) محل", ["R1"]), L("3) شقة", ["R1"])], by, [], "").startsWith("1) محل"));
check("a listing named by its code only (viewing times, a booking) brings its page too", asMessage([L("مواعيد الشقة (AQ-1):", ["R1"]), L("السبت ١٠ ص", ["R1"])], by, [], "").includes("/properties/AQ-1"));
check("a line for the team about the same listing does not swallow its page", asMessage([L("الإيجار {AQ-1.price}"), L("بوصل عرضك للفريق", ["AQ-1.price"], "team")], by, [], "").includes("/properties/AQ-1"));
{ const m = new Map([...by, ["V1.1", { id: "V1.1", code: "AQ-1", text: "free", value: "السبت 9:00" }]] as [string, Source][]), x = asMessage([L("هذي أوقات شقة الموالح:", ["V1.1"]), L("{V1.1}"), L("أي وقت يناسبك؟", [], "talk")], m, [], "");
  check("viewing times bring the property's page, under the line that names it", /^هذي أوقات شقة الموالح:\nhttps:\/\/aqar\.test\/ar\/properties\/AQ-1\nالسبت/.test(x) && !/https/.test(asMessage([L("هذي أوقات شقة الموالح:", ["V1.1"])], m, ["https://aqar.test/ar/properties/AQ-1"], "")), x);
  check("a feature that is nowhere in the property's data can't be said of it", !!lineFault(L("it is a shared room", ["AQ-1.price"]), m, new Set(), "") && !!lineFault(L("a flat with a gym", ["AQ-1.what"]), m, new Set(), "") && !!lineFault(L("وفيها مسبح", ["AQ-1.what"], "talk"), m, new Set(), "") && !lineFault(L("تبا شقة فيها مسبح؟", ["AQ-1.what"], "talk"), m, new Set(), "")); }
{ const m = new Map(listingSources({ code: "AQ-8", type: "villa", purpose: "sale", priceOMR: 220000, area: "MSQ", sizeSqm: 300 }, "أرض المشروع كاملة: 1,978 م² (10 فلل)\nأرض الفيلا: 150 م²\nمساحة البناء المسجلة: 300 م²\nالعائد حوالي 8%", "ar").map((x) => [x.id, x])), f = (t: string, s: string[]) => lineFault({ t, s, k: "fact" }, m, new Set(), "");
  check("a size keeps the name its source gives it", !!f("الـ 300 متر هذي مساحة الأرض", ["AQ-8.t3"]) && !!f("the villa plot is 300 m²", ["AQ-8.size"]) && !f("مساحة البناء 300 م² وأرض الفيلا 150 م²", ["AQ-8.t2", "AQ-8.t3"]) && !f("أرض الفيلا 150 م²، ومساحة البناء 300 م²", ["AQ-8.t2", "AQ-8.t3"]) && !f("مساحتها 300 م²", ["AQ-8.size"]), [f("مساحة البناء 300 م² وأرض الفيلا 150 م²", ["AQ-8.t2", "AQ-8.t3"]), f("the villa plot is 300 m²", ["AQ-8.size"]), f("الـ 300 متر هذي مساحة الأرض", ["AQ-8.t3"])]);
  check("an ID card nobody asked for is not spoken of as useful", !!f("أنا بس أقصد إن بطاقة الهوية تفيد وقت المعاينة", []) && !!lineFault({ t: "بطاقة الهوية تفيد وقت المعاينة", s: [], k: "talk" }, m, new Set(), "") && !lineFault({ t: "ما عندي معلومة عن بطاقة الهوية", s: [], k: "unknown", topic: "البطاقة" } as Line, m, new Set(), ""));
  check("how we do things inside is not told to a customer", [["الصور ما تنرسل كصور، أرسل لك روابط الصفحات", 1], ["ما نرسل الصور كصور", 1], ["Photos can't be sent as images here", 1], ["صور الشقة كلها في هذي الصفحة 👇", 0], ["ما عندي صور ثانية", 0]].every(([t, bad]) => !!lineFault({ t: String(t), s: [], k: "talk" }, m, new Set(), "") === !!bad));
  check("a figure is not said twice in a row", filled({ t: "العائد حوالي 8% حوالي 8%", s: [], k: "fact" }, m) === "العائد حوالي 8%" && filled({ t: "شقة 2 غرف و 2 حمام", s: [], k: "fact" }, m) === "شقة 2 غرف و 2 حمام"); }
{ const A = "https://aqar.test/ar/properties/AQ-1", none = new Set<string>();
  check("what somebody else may have meant is a guess", !!lineFault(L("الـ 300 متر ما هي مساحة هذي الشقة، يمكن يقصدون أرض أو عقار ثاني", ["AQ-1.size"]), by, none, "") && !!lineFault(L("They might mean another flat", [], "talk"), by, none, "") && !lineFault(L("ما عندنا عقار بهذا الكود، يمكن يكون الكود غلط", [], "talk"), by, none, "") && !lineFault(L("يمكن تكون الشقة مناسبة لك؟", [], "talk"), by, none, ""));
  check("a label whose link is only named as its source gets the link, once", tidy([L("شقة الموالح:", ["AQ-1.link"])], by)[0].t === "شقة الموالح: {AQ-1.link}" && tidy([L("هذي صفحتها 👇", ["AQ-1.link"]), L("{AQ-1.link}")], by)[0].t === "هذي صفحتها 👇");
  check("available is not 'empty and ready tonight'", !!lineFault(L("عندنا خيارات إيجار متاحة الحين، وكلها فاضية وجاهزة", [], "talk"), by, none, "") && !!lineFault(L("The flat is move-in ready", ["AQ-1.what"]), by, none, "") && !lineFault(L("عندنا أوقات فاضية يوم الأحد", ["V1.1"]), by, none, "") && !lineFault(L("أنا جاهز أساعدك", [], "talk"), by, none, ""));
  check("they chat, not we: 'تفضل سولف'", filled(L("حياك الله، تفضل اسولف براحتك", [], "talk"), by) === "حياك الله، تفضل سولف براحتك");
  const act = "ايش النشاط اللي تبا تفتحه؟ عشان أرشح لك الأنسب", two = [{ role: "assistant", content: `عندنا محلين\n${act}` }, { role: "user", content: "تأجير" }, { role: "assistant", content: `زين، الاثنين إيجار\n${act}` }];
  check("a question left unanswered twice is not asked a third time", askedBefore(`تمام، الاثنين في الخوض\n${act}`, two, "الخوض").length === 1 && !askedBefore(act, two.slice(2), "الخوض").length && !askedBefore("تبا نرتب لك معاينة؟", two, "الخوض").length);
  check("'the card is no condition of ours' needs a source too", !!lineFault(L("البطاقة ما هي شرط من عندنا", [], "talk"), by, none, ""));
  const top = asMessage([L("هلا والله", [], "talk"), L("{AQ-1.link}"), L("عندنا شقة في الموالح", ["AQ-1.what"]), L("تبا معاينة؟", [], "talk")], by, [], "");
  check("a link that came before its property goes under the line that names it", top === `هلا والله\nعندنا شقة في الموالح\n${A}\nتبا معاينة؟`, top);
}
{ const room = { ...flat, code: "AQ-3", type: "Room", priceOMR: 175, sizeSqm: null }, m = new Map([...by, ...listingSources(room as never, "غرفة للطالبات فقط", "ar").map((x) => [x.id, x] as const)]), f = (t: string, s: string[]) => lineFault(L(t, s), m, new Set(), "");
  check("'the cheapest we have' beside a cheaper one is refused; the cheapest flat, or for families, is right", [["أرخص شي عندنا للإيجار الحين شقة في الموالح", "AQ-1.price"], ["it's the cheapest home we have right now", "AQ-1.price"]].every(([t, s]) => /costs less/.test(f(t, [s]) ?? "")) && [["أرخص غرفة عندنا للإيجار", "AQ-3.price"], ["أرخص شي عندنا هذي الغرفة", "AQ-3.price"], ["هذي أرخص شقة عندنا", "AQ-1.price"], ["the cheapest flat we have", "AQ-1.price"], ["أرخص شي للعوائل هذي الشقة", "AQ-1.price"], ["the cheapest villa we have", "AQ-2.price"], ["ما عندنا أرخص من كذا", "AQ-1.price"]].every(([t, s]) => !f(t, [s])),
    [f("أرخص شي عندنا للإيجار الحين شقة في الموالح", ["AQ-1.price"]), f("it's the cheapest home we have right now", ["AQ-1.price"]), f("هذي أرخص شقة عندنا", ["AQ-1.price"]), f("the cheapest flat we have", ["AQ-1.price"]), f("the cheapest villa we have", ["AQ-2.price"]), f("أرخص غرفة عندنا للإيجار", ["AQ-3.price"])]);
  check("bigger or cheaper per metre needs the size of both", !!f("the flat is bigger and cheaper per m²", ["AQ-1.size", "AQ-3.what"]) && !!f("الشقة أكبر من الغرفة", ["AQ-1.size", "AQ-3.what"]) && !f("الفيلا أكبر من الشقة", ["AQ-1.size", "AQ-2.size"]) && !f("الشقة أكبر بغرفة", ["AQ-1.rooms"])); }
check("an advert on another site is never called ours", !!fault(L("Yes, that's our apartment in Al Mawaleh", ["AQ-1.what"]), [], "I saw your ad on opensooq for a 2 bed flat") && !!fault(L("أيوه هذي شقتنا", ["AQ-1.what"]), [], "شفت شقة في السوق المفتوح") && !fault(L("We have a flat in Al Mawaleh, is that the one?", ["AQ-1.what"]), [], "I saw your ad on opensooq") && !fault(L("هذي شقتنا في الموالح", ["AQ-1.what"]), [], "وين شقتكم"));
check("a distance is said in km from 1000 m up; a land size stays in metres", filled(L("المستشفى يبعد عن الغرفة حوالي 1789 متر"), by).endsWith("1.8 كم") && filled(L("The hospital is about 1789 m away"), by) === "The hospital is about 1.8 km away" && filled(L("يبعد 460 متر"), by) === "يبعد 460 متر" && filled(L("أرض المشروع 1978 متر"), by).endsWith("1978 متر") && filled(L("الأرض 1978 متر مربع، تبعد كثير"), by).includes("1978 متر مربع"));
check("a distance is not repeated in brackets", filled(L("تبعد حوالي 1.8 كم (تقريبًا 1.8 كم)، والمسافة مستقيمة"), by) === "تبعد حوالي 1.8 كم، بخط مستقيم", filled(L("تبعد حوالي 1.8 كم (تقريبًا 1.8 كم)، والمسافة مستقيمة"), by));
check("the page goes with a listing the first time, once, and not again in the next reply", asMessage([L("الإيجار {AQ-1.price}"), L("فيها 2 غرف", ["AQ-1.rooms"])], by, [], "كم").match(/AQ-1/g)?.length === 1
  && !asMessage([L("فيها 2 غرف", ["AQ-1.rooms"])], by, ["https://aqar.test/ar/properties/AQ-1"], "كم غرفة").includes("http")
  && !asMessage([L("فيها 2 غرف", ["AQ-1.rooms"]), L("{AQ-1.link}")], by, ["https://aqar.test/ar/properties/AQ-1"], "كم غرفة").includes("http")
  && asMessage([L("{AQ-1.link}")], by, ["https://aqar.test/ar/properties/AQ-1"], "ارسل الرابط").includes("http"));
check("lines are read out of the model's JSON, whatever stands around it", readLines('```json\n{"lines":[{"t":"هلا","k":"talk"},{"t":"{AQ-1.price}","s":"[AQ-1.price]"}]}\n```')?.[1].s[0] === "AQ-1.price" && readLines("هلا والله") === null && readLines('{"purpose":"rent"}') === null);
check("numbers with thousands commas", numbersIn("220,000 و ١٬٤٥٠").join() === "220000,1450", numbersIn("220,000 و ١٬٤٥٠"));

{ const X = listingSources({ code: "AQ-9", type: "commercial", purpose: "rent", priceOMR: 2000, sizeSqm: 800, area: "Khoudh" }, "• 16 دورة مياه (8 للرجال و8 للنساء)\nالشهر الثالث عشر حسب الاتفاق", "ar"), m = new Map(X.map((x) => [x.id, x]));
  check("bathrooms for men and women say nothing about who may rent", !m.has("AQ-9.who"), X);
  check("a number written in words counts, another does not", !lineFault({ t: "يحتسب لشهر 13", s: ["AQ-9.t2"], k: "fact" }, m, new Set(), "") && !!lineFault({ t: "يحتسب لشهر 14", s: ["AQ-9.t2"], k: "fact" }, m, new Set(), ""));
  check("the size can be filled in", filled({ t: "مساحته {AQ-9.size}", s: [], k: "fact" }, m) === "مساحته 800 م²"); }
{ let w = 0, seen = "", held = 0; const say = async (taught: string[]) => { w = 0; held = 0; return sourcedReply({ lang: "ar", rules: "x1", guide: "", listings: [flat], complete: true, texts, nearby: "", viewings: [], team: [], turns: [{ role: "user", content: "عندكم شقة؟" }], latest: "عندكم شقة؟", taught }, { model: "m", tools: [], callInText: () => null, extra: () => [], run: async () => ({ ok: true }),
    ask: async (b) => { const sys = String(b.messages[0].content); if (sys.startsWith("You check")) return { choices: [{ message: { content: '{"ok":[1],"bad":[],"missed":[]}' } }] };
      if (sys.startsWith("A real-estate company's management")) { seen = String(b.messages[1].content); return { choices: [{ message: { content: held++ ? '{"broken":[]}' : '{"broken":[{"rule":1,"do":"add the rooms"}]}' } }] }; }
      return { choices: [{ message: { content: JSON.stringify({ lines: [{ t: w++ ? "شقة للعوائل بـ {AQ-1.price}، فيها 2 غرف" : "شقة للعوائل بـ {AQ-1.price}", k: "fact", s: ["AQ-1.price", "AQ-1.who", ...(w > 1 ? ["AQ-1.rooms"] : [])] }] }) } }] }; } }); };
  const a = await say(["إذا سأل العميل عن عقار أرسل له كل التفاصيل في رسالة واحدة"]), first = held, b = await say(["خليك لطيف في ردك", "إذا طلب العميل الفيديو أو الصور، لا ترسلهم كصور، أرسل الروابط فقط."]);
  check("a taught rule that is not followed sends the reply back; rules on tone cost no second look", /2 غرف/.test(a?.text ?? "") && first === 2 && /AQ-1: /.test(seen) && !!b && held === 0, { a, first, held }); }
{ const base: Line[] = [{ t: "أ", s: [], k: "talk" }, { t: "ب", s: [], k: "talk" }, { t: "ج", s: [], k: "talk" }], f = (x: unknown) => fixLines(JSON.stringify({ fix: x }), base);
  check("a repair changes only its own lines", f([{ n: 2, t: "بب", k: "talk" }])?.lines.map((l) => l.t).join() === "أ,بب,ج" && [...f([{ n: 2, t: "بب" }])!.changed].join() === "1");
  check("a repair can take a line away and add one", f([{ n: 2, t: "" }, { n: 3.5, t: "د" }])?.lines.map((l) => l.t).join() === "أ,ج,د" && f([{ n: 3, t: "ج1" }, { n: 3, t: "ج2" }])?.lines.map((l) => l.t).join() === "أ,ب,ج1,ج2");
  check("a repair that is none is not taken for one", fixLines('{"lines":[]}', base) === null && f([{ n: 1, t: "" }, { n: 2, t: "" }, { n: 3, t: "" }]) === null); }
// ---- Whole replies: the writer and the reader are scripted ----
type Script = { write: (string | { tool: string; input: Record<string, unknown> })[]; read?: (Record<string, unknown> | null)[] };
async function reply(latest: string, script: Script, tools: Record<string, unknown> = {}, turns: { role: "user" | "assistant"; content: string }[] = []) {
  let w = 0, r = 0;
  const asked: Record<string, unknown>[] = [], ran: [string, unknown][] = [], told: string[] = [];
  const ask = async (body: ChatRequest): Promise<ChatResponse> => {
    if (String(body.messages[0].content).startsWith("You check a WhatsApp message")) {
      const v = script.read?.[Math.min(r++, (script.read?.length ?? 1) - 1)];
      return { choices: [{ message: { content: v === null ? "?" : JSON.stringify(v ?? { lines: [], missed: [], wrong_subject: false }) } }] };
    }
    told.push(String(body.messages.at(-1)?.content ?? ""));
    const x = script.write[Math.min(w++, script.write.length - 1)];
    return { choices: [{ message: typeof x === "string" ? { content: x } : { content: null, tool_calls: [{ id: `c${w}`, type: "function", function: { name: x.tool, arguments: JSON.stringify(x.input) } }] } }] };
  };
  const out = await sourcedReply({ lang: "ar", rules: "Be kind.\n11 rent cheques.", guide: "Viewings by appointment.", listings: [flat, villa], complete: true, texts, nearby: "", viewings: [], team: [], turns: [...turns, { role: "user", content: latest }], latest },
    { ask, model: "m", tools: [], callInText: () => null, extra: () => [], run: async (name, input) => { ran.push([name, input]); if (name === "ask_team") asked.push(input); return tools[name] ?? { ok: true }; } });
  return { out, asked, told, ran };
}
const J = (...lines: Partial<Line>[]) => JSON.stringify({ lines });
{ const got: unknown[] = []; let w = 0; const steps = [{ name: "viewing_times", arguments: '{"code":"AQ-1"}' }, { name: "book_viewing", arguments: '{"code":"AQ-1","time":"V1.1","customer_agreed":true}' }]; const shown: string[] = [];
  const out = await sourcedReply({ lang: "ar", rules: "x1", guide: "", listings: [flat], complete: true, texts, nearby: "", viewings: [], team: [], turns: [{ role: "user", content: "احجز الأحد" }], latest: "احجز الأحد" }, { model: "m", tools: [], callInText: () => null, extra: () => [],
    ask: async (b) => { if (String(b.messages[0].content).startsWith("You check")) return { choices: [{ message: { content: '{"lines":[],"missed":[]}' } }] }; shown.push(String(b.messages.at(-1)?.content ?? "")); const c = steps[w++];
      return { choices: [{ message: c ? { content: null, tool_calls: [{ id: `c${w}`, type: "function", function: c }] } : { content: J({ t: "تم، حجزت لك {BOOKED}", k: "done", s: ["BOOKED"] }) } }] }; },
    run: async (n, i) => { got.push(i.time); return n === "viewing_times" ? { code: "AQ-1", times: [{ time: "2026-12-27T06:00:00.000Z", say: "الأحد 10:00" }] } : { ok: true, code: "AQ-1", booked_time: "الأحد 10:00" }; } });
  check("a free time can be booked: by its id or by the time shown with it", got[1] === "2026-12-27T06:00:00.000Z" && shown[1].includes("2026-12-27T06:00:00.000Z") && /الأحد 10:00/.test(out?.text ?? ""), { got, out }); }
{ const a = await reply("ايش عندكم؟", { write: [J({ t: "شقة بـ OMR {AQ-1.price} بالشهر.", k: "fact", s: ["AQ-1", "AQ-1.price"] })] });
  check("offered for the first time: for whom it is, and no currency or month twice", /^شقة بـ[^\n]*200[^\n]*\(للعوائل فقط\)\.\n/.test(a.out?.text ?? "") && a.told.length === 1 && !/بالشهر بالشهر|OMR OMR/.test(a.out.text), a.out); }
{ const X = toolSources("save_request", { ok: true, request_number: "REQ-7", note: "saved" }, 2, "ar", () => true, { bedrooms: 3, budget_max: 400 }), m = new Map(X.map((x) => [x.id, x]));
  check("what a tool was asked with counts as said; its fields can be named", !lineFault({ t: "سجلت لك 3 غرف بحدود 400، رقم الطلب {X2.request_number}", s: ["X2"], k: "done" }, m, new Set(["X2"]), ""), X); }
{ const a = await reply("كم ايجار الشقة في الموالح؟", { write: [J({ t: "إيجارها {AQ-1.price}", k: "fact", s: ["AQ-1.price"] })] });
  check("a right reply goes out as written, with the real price", a.out?.text === "إيجارها 200 ريال بالشهر\nhttps://aqar.test/ar/properties/AQ-1" && !a.asked.length, a.out); }
{ const a = await reply("كم ايجار الشقة؟", { write: [J({ t: "إيجارها 250 ريال", k: "fact", s: ["AQ-1.price"] }), J({ t: "إيجارها {AQ-1.price}", k: "fact", s: ["AQ-1.price"] })] });
  check("a wrong price is sent back and written again", !!a.out?.text.startsWith("إيجارها 200") && a.told.some((t) => /250/.test(t)) && !a.asked.length, a.out); }
{ const a = await reply("كم ايجار الشقة في الموالح؟", { write: [J({ t: "إيجارها {AQ-1.price}", k: "fact", s: ["AQ-1.price"] }, { t: "والحي هادي", k: "fact", s: ["AQ-1.what"] })],
    read: [...Array(6).fill({ lines: [{ n: 2, ok: false, why: "nobody says quiet" }], missed: [] }), { lines: [], missed: [] }] });
  check("a loose remark nobody asked for just goes: no 'we asked the team'", !!a.out && /200/.test(a.out.text) && !/هادي|الفريق/.test(a.out.text) && !a.asked.length, a.out); }
{ const a = await reply("كم ايجار الشقة في الموالح؟", { write: [J({ t: "إيجارها {AQ-1.price}", k: "fact", s: ["AQ-1.price"] }, { t: "suits a single woman", k: "fact", s: ["AQ-1.what"] })] });
  check("'for a single woman' is nobody's wording here", !!a.out && !/single woman/.test(a.out.text), a.out); }
{ const a = await reply("كم ايجار الشقة وقريبة من مدرسة؟", { write: [J({ t: "إيجارها {AQ-1.price}", k: "fact", s: ["AQ-1.price"] }, { t: "وقريبة من مدرسة", k: "fact", s: ["AQ-1.what"], topic: "المدارس القريبة" })],
    read: [...Array(6).fill({ lines: [{ n: 1, ok: true }, { n: 2, ok: false, why: "no school in its sources" }], missed: [], wrong_subject: false }), { lines: [], missed: ["schools near it"] }] });
  check("a claim that never finds a source is left out, the customer is told and the team asked", !!a.out && !/قريبة من مدرسة/.test(a.out.text) && /200/.test(a.out.text) && /سألت الفريق/.test(a.out.text) && a.asked.length === 1 && a.asked[0].property_code === "AQ-1", [a.out, a.asked]); }
{ const a = await reply("كم ايجارها شقة الموالح؟", { write: [J({ t: "إيجارها {AQ-1.price}", k: "fact", s: ["AQ-1.price"] })], read: [{ lines: [{ n: 1, ok: false, why: "?" }], missed: [] }, { lines: [{ n: 1, ok: true }], missed: [] }] });
  check("one mistaken refusal by the reader does not touch a right line", !!a.out?.text.startsWith("إيجارها 200") && !a.asked.length && a.told.length === 1, a.out); }
{ const a = await reply("تسمحون بالقطط؟", { write: [J({ t: "القطط مو مذكورة في الإعلان، سألت الفريق وبرد عليك هني.", k: "unknown", topic: "القطط", s: ["AQ-1.what"] })] });
  check("'not mentioned' always reaches the team, even if the agent forgot to ask", a.asked.length === 1 && /القطط/.test(String(a.asked[0].summary)) && !/https/.test(a.out?.text ?? ""), [a.out, a.asked]); }
{ const a = await reply("تمام احجز", { write: [J({ t: "تم، حجزت لك المعاينة", k: "done", s: ["AQ-1.what"] }), { tool: "book_viewing", input: { code: "AQ-1" } }, J({ t: "تم، معاينتك {BOOKED}", k: "done", s: ["BOOKED"] })] }, { book_viewing: { ok: true, booked_time: "الأحد ٢٧ ديسمبر، ٤:٠٠ م" } });
  check("'booked' without booking is sent back; the second time it is really booked", /تم، معاينتك الأحد ٢٧ ديسمبر/.test(a.out?.text ?? "") && a.told.some((t) => /no tool did it/.test(t)), a.out); }
{ const a = await reply("هلا", { write: ["هلا والله، كيف أقدر أساعدك؟", J({ t: "هلا والله، كيف أقدر أساعدك؟", k: "talk" })] });
  check("a plain text answer is asked for again as lines", a.out?.text === "هلا والله، كيف أقدر أساعدك؟", a.out); }
{ const a = await reply("هلا", { write: ["هلا"] });
  check("never handed over as lines: nothing, so the agent answers the way it did before", a.out === null); }
{ const a = await reply("كم ايجارها وكم غرفة؟", { write: [J({ t: "إيجارها {AQ-1.price}", k: "fact", s: ["AQ-1.price"] }), J({ t: "إيجارها {AQ-1.price}، وفيها 2 غرف", k: "fact", s: ["AQ-1.price", "AQ-1.rooms"] })],
    read: [{ lines: [{ n: 1, ok: true }], missed: ["how many rooms"] }, { lines: [{ n: 1, ok: true }], missed: [] }] });
  check("a question left out is dealt with before it goes", /2 غرف/.test(a.out?.text ?? ""), a.out); }
{ const a = await reply("كم ايجارها؟", { write: [J({ t: "إيجارها 999 ريال", k: "fact", s: ["AQ-1.price"] })], read: [null] });
  check("the AI insists on a wrong price and the reader is down: the price still does not go out", !!a.out && !/999/.test(a.out.text) && a.asked.length === 1, a.out); }
{ const reads: string[] = [], a = await reply("كم ايجارها وكم مساحتها؟", { write: [J({ t: "إيجارها {AQ-1.price}", k: "fact", s: ["AQ-1.price"] }, { t: "ومساحتها 999 م²", k: "fact", s: ["AQ-1.size"] }), '{"fix":[{"n":2,"t":"ومساحتها {AQ-1.size}","k":"fact","s":["AQ-1.size"]}]}'] });
  check("only the wrong line is written again, the right one stays", /^إيجارها 200/.test(a.out?.text ?? "") && /ومساحتها \d+ م²/.test(a.out?.text ?? "") && !/999/.test(a.out?.text ?? ""), [a.out, reads]); }
{ const a = await reply("ابا شقة للايجار بحدود 250", { write: ['{"lines":[{"t":"عندنا شقة للعوائل بـ {AQ-1.price}","k":"fact","s":["AQ-1.what","AQ-1.price","AQ-1.who"]}],"save":{"purpose":"rent","budget_max":250}}'] });
  check("what they look for is kept without another round", a.ran.some((x) => x[0] === "save_preferences" && (x[1] as { budget_max: number }).budget_max === 250) && a.told.length === 1, a.ran); }
{ const a = await reply("تنزلوها 180؟", { write: [J({ t: "بوصل عرضك للفريق وبرد عليك هني", k: "team", topic: "يعرض 180 على شقة الموالح", s: ["AQ-1.price"] })] });
  check("an offer really reaches the team", a.asked.length === 1 && /180/.test(String(a.asked[0].summary)) && a.asked[0].property_code === "AQ-1", a.asked); }
{ const a = await reply("شقة ثلاث غرف بحدود أربعمية ريال", { write: [J({ t: "ما عندنا شقة 3 غرف بحدود 400، عندنا شقة للعوائل بـ {AQ-1.price}", k: "fact", s: ["ALL", "AQ-1.price", "AQ-1.who"] })] });
  check("numbers the customer said in words may be repeated", /3 غرف بحدود 400/.test(a.out?.text ?? "") && a.told.length === 1, a.out); }
{ const a = await reply("كم المساحة؟", { write: [J({ t: "شقة الموالح 90 م²، وإيجارها {AQ-1.price} للعوائل", k: "fact", s: ["AQ-1.price", "AQ-1.who"] })] });
  check("a figure of the same listing gets its source, no second round", a.told.length === 1 && !!a.out?.lines[0].s.includes("AQ-1.size"), a.out); }
{ const a = await reply("هلا", { write: [J({ t: "هلا والله، آمرني", k: "talk" })], read: [null] });
  check("a greeting back needs no reading", a.out?.text === "هلا والله، آمرني" && !a.out.guard.some((g) => /did not run/.test(g)), a.out); }
{ const X = listingSources({ code: "AQ-8", type: "villa", purpose: "sale", priceOMR: 220000, area: "MSQ" }, "الدخل الشهري من الإيجار: 1,450 ر.ع\nيمكن تركيب مصعد", "ar"), m = new Map(X.map((x) => [x.id, x]));
  check("a short line of the listing's text can be filled in", filled({ t: "دخلها {AQ-8.t1}", s: [], k: "fact" }, m) === "دخلها 1,450 ر.ع" && !lineFault({ t: "دخلها {AQ-8.t1}", s: [], k: "fact" }, m, new Set(), ""));
  check("'220 thousand' is 220,000; 'has no lift' is not 'a lift can be installed'", !lineFault({ t: "سعرها 220 ألف", s: ["AQ-8.price"], k: "fact" }, m, new Set(), "") && !!lineFault({ t: "سعرها 230 ألف", s: ["AQ-8.price"], k: "fact" }, m, new Set(), "") && !!lineFault({ t: "الفيلا ما فيها مصعد", s: ["AQ-8.t2"], k: "fact" }, m, new Set(), "")); 
  check("list numbers on every line are not figures", !lineFault({ t: "1. {AQ-8.price}\n2. {AQ-8.price}", s: ["AQ-8.price"], k: "fact" }, m, new Set(), "")); }
{ const a = await reply("فيها مسبح؟", { write: [J({ t: "الإعلان ما يذكر مسبح، تبا أسأل الفريق؟", k: "fact", s: ["AQ-1.t1"] }, { t: "المسبح ما مذكور في الإعلان", k: "fact", s: ["AQ-1.t1"] }), J({ t: "المسبح ما مذكور في الإعلان، سألت الفريق وبرد عليك هني", k: "unknown", topic: "هل فيها مسبح؟", s: ["AQ-1.t1"] })] });
  check("'not mentioned' as a passing remark is asked for real", a.asked.length === 1 && /سألت الفريق/.test(a.out?.text ?? ""), [a.out, a.asked]); }
{ const a = await reply("فيها تكييف مركزي؟", { write: [J({ t: "إعلانها ما يذكر تكييف مركزي", k: "fact", s: ["AQ-1.t1"] })] });
  check("...and stays, as the answer, when the writer never hands it over as unknown", /ما يذكر تكييف مركزي[^\n]*\nسألت الفريق/.test(a.out?.text ?? "") && a.asked.length === 1, [a.out, a.asked]); }
{ const a = await reply("ايش عندكم؟", { write: [{ tool: "search_properties", input: { purpose: "rent" } }, J({ t: "شقة للعوائل بـ {AQ-1.price}", k: "fact", s: ["AQ-1.price", "AQ-1.who"] })] });
  check("all listings are known: searching again is not done", !a.ran.length && /200/.test(a.out?.text ?? ""), a.ran); }
{ const X = listingSources({ code: "AQ-9", type: "villa", purpose: "sale", priceOMR: 220000, area: "MSQ", exactLocation: "not shared" }, "", "ar"), map = X.find((x) => x.id === "AQ-9.map");
  check("no exact spot: the pin on the page is said to be the area only", !!map && /NOT the property/.test(map.text) && !map.value); }
{ const a = await reply("كم سعرها؟", { write: [J({ t: "شقة في الموالح بـ {AQ-1.price}", k: "fact", s: ["AQ-1.area", "AQ-1.who"] })] });
  check("a wrong field name of a listing rests on what it is: no second round", /200/.test(a.out?.text ?? "") && a.out?.guard.every((g) => !/does not exist/.test(g)), a.out); }
{ const m = new Map(listingSources({ code: "AQ-8", type: "villa", purpose: "rent", priceOMR: 1500, area: "Bawshar", bedrooms: 4 }, "", "ar").map((x) => [x.id, x])), f = (t: string, k: "talk" | "fact" = "talk") => lineFault({ t, s: k === "fact" ? ["AQ-8.what"] : [], k }, m, new Set(), "");
  check("offering to ask the team, 'wait a moment', denying our own words: refused", !!f("أقدر أسأل الفريق عن المسافة إذا تبا") && !!f("Shall I ask our team?") && !!f("أعطني لحظة أشوف المواعيد المتاحة") && !!f("ما ذكرت لك فيلا فيها قبل", "fact"));
  check("...a normal offer or question is not", !f("تبا أشوف لك المواعيد؟") && !f("تامر على شي ثاني؟") && !f("تبا أسجل طلبك؟") && !f("سألت الفريق وبرد عليك هني")); }
{ const X = listingSources({ code: "AQ-7", type: "villa", purpose: "sale", priceOMR: 220000, area: "MSQ" }, "الدخل الشهري من الإيجار: 1,450 ر.ع\nالسعر غير قابل للتفاوض\nالماء غير مشمول", "ar"), m = new Map(X.map((x) => [x.id, x])), f = (t: string, s: string[], calc?: string) => lineFault({ t, s, k: "fact", ...(calc ? { calc } : {}) }, m, new Set(), "");
  check("'no pool' needs a source about the pool, not any 'not' in the text", !!f("ما فيها بركة سباحة", ["AQ-7.t2", "AQ-7.t3"]) && !f("الإيجار ما فيه ماء", ["AQ-7.t3"]));
  const msg = asMessage([{ t: "وهذا موقعها على الخريطة:", s: [], k: "talk" }, { t: "قريبة من المسجد", s: [], k: "talk" }, { t: "2. السبت 10:00", s: [], k: "talk" }, { t: "3. الأحد 9:00", s: [], k: "talk" }], m, [], "وين");
  check("a promise of a map with no link goes; a list that lost its first line starts at 1", !/الخريطة/.test(msg) && /^1\. السبت/m.test(msg) && /^2\. الأحد/m.test(msg), msg); }
{ const a = await reply("بكم سنة ترجع الفلوس؟", { write: [J({ t: "ترجع في حوالي 1.5 سنة", k: "fact", s: ["AQ-1.what"], calc: "200*90/(1000*12)" }), J({ t: "x", k: "talk" })] }), b = a; check("a sum with a figure nobody gave is still refused", !/1\.5/.test(b.out?.text ?? ""), b.out); }
{ const room = { ...flat, code: "AQ-3", type: "Room", priceOMR: 175, area: "الخوض", areaNames: ["الخوض", "Al Khoudh"], link: "https://aqar.test/ar/properties/AQ-3" }, t2 = { ...texts, "AQ-3": "غرفة مفروشة (للطالبات والموظفات فقط)\nالماء والكهرباء على المستأجرة" };
  const say = async (latest: string, lines: Partial<Line>[], turns: { role: "user" | "assistant"; content: string }[] = []) => { const seen: string[] = []; const out = await sourcedReply({ lang: "ar", rules: "Be kind.", guide: "", listings: [flat, villa, room], complete: true, texts: t2, nearby: "", viewings: [], team: [], turns: [...turns, { role: "user", content: latest }], latest },
    { model: "m", tools: [], callInText: () => null, extra: () => [], run: async () => ({ ok: true }), ask: async (b) => { seen.push(String(b.messages[0].content)); return { choices: [{ message: { content: String(b.messages[0].content).startsWith("You check") ? '{"ok":[1],"bad":[],"missed":[]}' : JSON.stringify({ lines }) } }] }; } }); return { text: out?.text ?? "", seen }; };
  const all = await say("ما عندكم شي", [{ t: "عندنا غرفة بـ {AQ-3.price}، وشقة بـ {AQ-1.price}، وفيلا بـ {AQ-2.price}", k: "fact", s: [] }]);
  check("several in one line: who each is for is told under it", /غرفة الخوض للطالبات والموظفات فقط، وشقة الموالح للعوائل فقط|شقة الموالح للعوائل فقط، وغرفة الخوض للطالبات والموظفات فقط/.test(all.text), all.text);
  const water = await say("غرفة الخوض الماء داخل في الايجار؟", [{ t: "لا، الماء غير مشمول ويكون على المستأجرة", k: "fact", s: ["AQ-3.t2"] }]);
  check("the women's room says so also when only the water is asked", /للطالبات والموظفات فقط/.test(water.text), water.text);
  const code = await say("كم سعر AQ-2050؟", [{ t: "ما عندنا عقار بهذا الرقم", k: "fact", s: ["NONE1"] }]);
  check("a code that is none of ours is a known thing", /ما عندنا عقار بهذا الرقم/.test(code.text) && /no property with the code AQ-2050/.test(code.seen[0]) && !/\[NONE/.test(water.seen[0]), code.text);
  const twice = await say("في العذيبة", [{ t: "هلا والله، حيّاك الله", k: "talk" }, { t: "كم غرفة تبا؟", k: "talk" }], [{ role: "assistant", content: "هلا والله، حيّاك الله\nايش تبا؟" }]);
  check("greeted once, not in every reply", twice.text === "كم غرفة تبا؟", twice.text); }
{ const m = new Map([...by, ["ALL", { id: "ALL", text: "all" }]] as [string, Source][]), none = new Map([["ALL", { id: "ALL", text: "all" }]] as [string, Source][]), f = (t: string, k: Line["k"] = "talk", x = none, s: string[] = []) => lineFault({ t, s, k }, x, new Set(), "");
  check("a day for a viewing nobody looked up, a question it answers itself, one link twice", !!f("أشوف لك موعد معاينة باكر إن شاء الله") && !f("تبا أشوف لك المواعيد؟") && !f("تبا معاينة باكر؟", "talk", m) && !!f("فيها حديقة؟ لا، ما مذكورة", "fact", m, ["AQ-1.what"]) && !!f("تواصل معنا {AQ-1.link} أو زور {AQ-1.link}", "fact", m) && !f("تبا إيجار ولا شراء؟ وكم الميزانية؟")); 
  const msg = asMessage([{ t: "الفيلا هذي:", s: [], k: "talk" }, { t: "1. السبت 10:00", s: [], k: "talk" }, { t: "اختار اللي يناسبك:", s: [], k: "talk" }, { t: "1. السبت 10:00", s: [], k: "talk" }, { t: "2. الأحد 9:00", s: [], k: "talk" }], m, [], "متى");
  check("a list line standing alone before its own list goes", msg.match(/السبت/g)?.length === 1 && /^1\. السبت/m.test(msg) && /^2\. الأحد/m.test(msg), msg); }
{ const a = await reply("can i open a restaurant?", { write: [J({ t: "What kind of restaurant? I'll check with the team about it.", k: "talk" }, { t: "بتأكد من الفريق وأرد عليك", k: "talk" }), J({ t: "بتأكد من الفريق وأرد عليك", k: "unknown", topic: "restaurant licence", s: ["AQ-1.what"] })] });
  check("'I'll check with the team' really asks them", a.asked.length === 1 && a.told.some((t) => /nothing goes to them/.test(t)), [a.out, a.asked]); }
{ const m = new Map([["R1", { id: "R1", text: "Viewings are by appointment, Saturday to Thursday." }], ["R2", { id: "R2", text: "الكفيل غير مطلوب" }], ["V1", { id: "V1", text: "Monday 2:00 PM", value: "الاثنين ٢:٠٠ م" }]] as [string, Source][]), f = (t: string, s: string[], k: Line["k"] = "fact") => lineFault({ t, s, k }, m, new Set(), "");
  check("what is usual or happens sometimes is a guess unless a source says it", !!f("فريق المالك أحيانًا يطلب البطاقة", ["R1"]) && !!f("They usually ask for an ID", ["R1"]) && !f("متى تكون فاضي عادة؟", [], "talk"));
  check("'no instalments' and 'yes' to a lift that can only be added need a source that says so", !!f("ما شي عندنا خيارات تقسيط أو تمويل من طرفنا", ["R1"]) && !!f("We don't offer instalments", ["R1"]) && !!f("الشراء يحتاج ميزانية، وما شي عندنا تقسيط", ["R1"]) && !!f("أيوه، الفيلا تذكر إنه يمكن تركيب مصعد", ["R1"]) && !!f("The villa in Bawshar, and yes, its listing says a lift can be added", ["R1"]) && !f("تبا بدون تقسيط؟", [], "talk") && !f("ما فيها مصعد الحين", [], "talk"));
  { const by2 = new Map(["AQ-7", "AQ-8"].flatMap((c) => [[`${c}.price`, { id: `${c}.price`, code: c, text: "price", value: "10" }]] as [string, Source][])), two = [{ t: "{AQ-7.price}", s: [], k: "fact" as const }, { t: "{AQ-8.price}", s: [], k: "fact" as const }], had = [{ role: "assistant", content: "x https://a.om/ar/properties/AQ-7\ny https://a.om/ar/properties/AQ-8" }];
    check("the same listings are not sent again after a short answer, but are when asked for", sameAgain(two, by2, had, "تأجير").length === 1 && !sameAgain(two, by2, had, "كل الشقق").length && !sameAgain(two, by2, had, "عندكم شي؟").length && !sameAgain(two.slice(0, 1), by2, had, "تأجير").length); }
  check("slips of the pen: 'shall you arrange', 'I mean', the day twice", filled({ t: "تبا ترتب لك معاينة؟", s: [], k: "talk" }, new Map()) === "تبا نرتب لك معاينة؟" && filled({ t: "معذرة، أقصد الشقة", s: [], k: "talk" }, new Map()) === "معذرة، تقصد الشقة" && filled({ t: "نقلتها للثلاثاء، الثلاثاء، ٢٩ ديسمبر", s: [], k: "talk" }, new Map()) === "نقلتها إلى الثلاثاء، ٢٩ ديسمبر");
  check("'no ID needed' with nothing about it in the sources is a guess", !!f("لا عادي، ما شي شرط بطاقة للدخول", ["R1"]) && !!f("عادي، البطاقة مو لازمة", [], "talk") && !!f("An ID is not required", ["R1"]) && !f("الكفيل مو مطلوب", ["R2"]) && !f("تبا مواعيد؟ مو لازم اليوم", [], "talk"));
  const turns = [{ content: "شقة https://x.om/ar/properties/AQ-1001" }, { content: "فيلا https://x.om/ar/properties/AQ-1005" }], w = (t: string, x = turns) => whichVisit([{ t, s: ["V1"], k: "fact" }], m, x).length;
  check("times are told with the property they are for when two are spoken of", w("فاضي {V1}، يناسبك؟") === 1 && w("نفس اليوم الساعة ١٢ أو ٢ فاضي") === 1 && !w("فيلا بوشر فاضية {V1}، تناسبك؟") && !w("فاضي {V1}، يناسبك؟", turns.slice(1))); }
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
