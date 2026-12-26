// Fact checks of the WhatsApp agent's replies (no database or AI): run with npx tsx scripts/test-wa-facts.mts
import { kindInWords, noPetNames, plainNegation, askedNotChecked, fixWeekdays, masculine, omaniWords } from "@/lib/text";
import { CLOCK_RULE, ONE_LISTING, listingDescription } from "@/lib/wa-admin";
import { ASKED_TEAM, declinesMarketing, greets, linkOnce } from "@/lib/wa-agent-plans";
import { gather, moreComes, saidSoFar, corrects, dictatedGreeting, endsTrial, hello, helloOnce, sameRule, smallTalk, startsTrial, takenOut, trialChat, ANSWERED, asksWhyAgent, GIVES_REASON, ignoreThat, noManner, photosAsLinks, photosOnPage, replyFrom, spokenRule, talkStart, teaches, ownWords, wantsToTrain, codesOf, addedToAnswer, bookedAs, cleanHistory, dropServices, nonAnswer, unbackedService } from "@/lib/wa-agent-truth";
import { languageOf, strayLetters, WANTS_HUMAN, saidMissing, OFFERS_REGISTER, dayLines, forAWoman, hourPicked, meantOf, asksIfBot, cancelsViewing, KEEPS_TALKING, rightHeading, beforeQuestion, noLinks, audienceOf, excludes, viewingWish, CLAIMS_BOOKING, openRouterChat, typeIs, madeUpFact, staysArabizi, areasNamed, crossCheck, landmarksNamed, salamBack, rightLinks, wishes, SELLER, dropsIt, languageAsked, withoutHours, inOneLanguage, spokenBefore, readVerdict, withoutFault, shopForHome, timesIn, toolCallInText, factCheck, sentencesOf, plainlyInSources, dropStrayLinks, greetingFirst, betterReply, sameReply } from "../src/lib/wa-agent";
let failed = 0;
const check = (name: string, ok: boolean, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${extra}`}`); if (!ok) failed++; };
const src = { tools: '{"code":"AQ-1003","type":"Room","priceOMR":175,"area":"الخوض"}', said: "", customer: "كم الإيجار وهل يشمل الكهرباء؟", rules: "" };
const a = madeUpFact("الإيجار 175 ريال بالشهر. الكهرباء ما تشمل في الإيجار، تحتسب لحالها.", src);
check("invented 'electricity not included' is caught", !!a?.startsWith("amenity"), String(a));
const b = madeUpFact("الإيجار 175 ريال بالشهر. الكهرباء مو مذكورة في الإعلان، سألت الفريق.", src);
check("'not in the listing, asked the team' is fine", b === null, String(b));
const c = madeUpFact("The asking price is fixed.", { ...src, customer: "can I get it for 100?" });
check("invented 'price is fixed' is caught", c === "price policy", String(c));
const d = madeUpFact("ما عندنا فلل في الموالح الحين", { ...src, customer: "villas in Al Mouj", placeNames: [["الموالح", "Al Mawaleh"], ["الموج", "Al Mouj"]] });
check("'nothing in Mawaleh' for an Al Mouj question is caught", !!d?.startsWith("nothing-in"), String(d));
const e = madeUpFact("ما عندنا فلل في الموج الحين", { ...src, customer: "villas in Al Mouj", placeNames: [["الموالح", "Al Mawaleh"], ["الموج", "Al Mouj"]] });
check("'nothing in Al Mouj' for an Al Mouj question is fine", e === null, String(e));
const L = [{ code: "AQ-1005", area: "بوشر (البيضاء)", areaNames: ["بوشر (البيضاء)", "Bawshar (Al Bayda)"], priceOMR: 1500, bedrooms: 4, bathrooms: 6, sizeSqm: 550, about: "Villa for rent" },
  { code: "AQ-1006", area: "Madinat Al Sultan Qaboos", areaNames: ["Madinat Al Sultan Qaboos"], priceOMR: 220000, bedrooms: 5, bathrooms: 6, sizeSqm: 300, about: "Price: OMR 220,000 (strictly non-negotiable)." }];
const f = madeUpFact("The villa in Bawshar (Al Bayda) is OMR 1,500 per month, and the price is non-negotiable.", { tools: "1500 220000 1000", said: "", customer: "Bawshar villa for 1000?", rules: "", listings: L });
check("one listing's 'non-negotiable' moved to another is caught", f === "price policy", String(f));
const g = madeUpFact("The villa in Madinat Al Sultan Qaboos is OMR 220,000 and the price is non-negotiable.", { tools: "1500 220000", said: "", customer: "MSQ villa cheaper?", rules: "", listings: L });
check("'non-negotiable' for the listing that says so is fine", g === null, String(g));
// 2026-12-22: chats as a real customer and admin.
const PN = [["الخوض", "Al Khoudh"], ["الموالح", "Al Mawaleh"]];
const k1 = madeUpFact("ما عندنا شقق في الخوض الحين، والأقرب شقة في الموالح.", { ...src, tools: "الموالح", customer: "وش أقرب شي للخوض؟", placeNames: PN });
check("'للخوض' counts as asking about الخوض", k1 === null, String(k1));
const FL = [{ code: "AQ-1001", type: "Apartment", purpose: "rent (OMR per month)", area: "الموالح", priceOMR: 200, bedrooms: 2, furnished: "Unfurnished" }, { code: "AQ-1003", type: "Room", purpose: "rent", area: "الخوض", priceOMR: 175, furnished: "Furnished" }];
const none = (t: string) => madeUpFact(t, { tools: "200 175", said: "", customer: "furnished 2 bed flat?", rules: "", listings: FL as never });
check("a true 'no furnished 2-bedroom apartments' is fine", none("Currently, there are no furnished 2-bedroom apartments available for rent.") === null, String(none("Currently, there are no furnished 2-bedroom apartments available for rent.")));
for (const t of ["ما شي غرفة للرجال عندنا حاليًا، لا في الخوض ولا في مناطق ثانية.", "ما شي حاليًا شقة بثلاث غرف نوم للإيجار في الموالح", "We have no flats with a sea view."]) check(`a qualified 'none' is left to the fact check: ${t}`, !madeUpFact(t, { tools: "200 175", said: "", customer: "الخوض الموالح", rules: "", listings: FL as never, placeNames: [["الموالح", "Al Mawaleh"], ["الخوض", "Al Khoudh"]] }), String(none(t)));
{ const one = [{ code: "AQ-1001", type: "Apartment", purpose: "rent", priceOMR: 200, bedrooms: 2, bathrooms: 2, area: "Al Mawaleh", areaNames: ["الموالح"], about: "" }], say3 = (t: string) => madeUpFact(t, { tools: "200 AQ-1001 https://x/properties/AQ-1001", said: "", customer: "شقة 3 غرف نوم في الموالح", rules: "", listings: one as never, placeNames: [["الموالح", "Al Mawaleh"]] });
  const no3 = "في الموالح ما شي حالياً شقة 3 غرف نوم للإيجار. اللي عندنا شقة غرفتين نوم بـ 200 ر.ع:\nhttps://x/properties/AQ-1001", has3 = "عندنا شقة 3 غرف نوم في الموالح بـ 200 ر.ع:\nhttps://x/properties/AQ-1001";
  check("'no 3-bedroom flat' claims no rooms; 'a 3-bedroom flat' does", !say3(no3) && /rooms 3/.test(String(say3(has3))), JSON.stringify([say3(no3), say3(has3)])); }
check("13 cheques is a wrong sum, 12 is right", /^cheques 13/.test(String(none("المجموع 13 شيك"))) && !none("المجموع 12 شيك: 11 شيك إيجار وشيك رقم 12"), String(none("المجموع 13 شيك")));
check("'nothing but this one flat' says what we have", !none("حاليًا ما شي غير شقة وحدة للإيجار عندنا، وهي في الموالح") && !none("We have no apartments other than this one."), String(none("حاليًا ما شي غير شقة وحدة للإيجار عندنا، وهي في الموالح")));
check("a false 'no unfurnished apartments' is caught", none("We have no unfurnished apartments right now.") === "nothing-type apartment", String(none("We have no unfurnished apartments right now.")));
check("a true 'no 3-bedroom apartments' is fine", none("We have no 3-bedroom apartments right now.") === null);
check("a false 'no 2-bedroom apartments' is caught", none("We have no 2-bedroom apartments right now.") === "nothing-type apartment");
const OFFICE = "مساحة تجارية للإيجار. • 16 دورة مياه (8 للرجال و8 للنساء) • مواقف", ROOM = "غرف للإيجار (للطالبات والموظفات فقط). غرفة مؤثثة", FLAT = "شقة للإيجار في الموالح (للعوائل فقط). غير مؤثثة.";
check("'8 bathrooms for women' does not make a shop women-only", audienceOf(OFFICE, "Commercial") === null && audienceOf(OFFICE) === null && excludes("أنا رجل وعندي عائلة", OFFICE) === null);
{ const wed = new Date("2026-12-23T16:00:00Z"), fw = (t: string) => fixWeekdays(t, wed);
  check("'tomorrow Wednesday' said on a Wednesday is Thursday; 'not tomorrow, Saturday is' stays", fw("ما شي مواعيد فاضية باكر الأربعاء العصر") === "ما شي مواعيد فاضية باكر الخميس العصر" && fw("nothing is free tomorrow (Friday)") === "nothing is free tomorrow (Thursday)"
    && fw("مو باكر، السبت فاضي") === "مو باكر، السبت فاضي" && fw("not tomorrow, Saturday is free") === "not tomorrow, Saturday is free" && fw("باكر الخميس") === "باكر الخميس", [fw("ما شي مواعيد فاضية باكر الأربعاء العصر"), fw("nothing is free tomorrow (Friday)")]); }
check("a room for his working wife is not a family's room, a home for both of them is", forAWoman("ابا غرفة لزوجتي موظفة") && excludes("ابا غرفة لزوجتي موظفة", ROOM, "Room") === null && excludes("a room for my wife, she works nearby", ROOM, "Room") === null
  && excludes("ابا غرفة لي ولزوجتي", ROOM, "Room") === "women only" && excludes("الغرفة تنفع لي انا وزوجتي", ROOM, "Room") === "women only" && excludes("a room for my wife and me", ROOM, "Room") === "women only" && excludes("انا رجال وابا الغرفة", ROOM, "Room") === "women only");
const THREE = "أقرب الأوقات العصر:\n1. السبت ٢٦ ديسمبر، ٤:٠٠ م\n2. الأحد ٢٧ ديسمبر، ٤:٠٠ م\n3. الاثنين ٢٨ ديسمبر، ٣:٠٠ م";
check("'4' after three times is the hour, '2' is the second line", hourPicked(THREE, 4)?.length === 2 && hourPicked(THREE, 2) === null && hourPicked(THREE, 3) === null && hourPicked(THREE, 9) === null && hourPicked("1. السبت ٢٦ ديسمبر، ٩:٠٠ ص\n2. الأحد ٢٧ ديسمبر، ٤:٠٠ م", 4)?.[0].idx === 1, [hourPicked(THREE, 4), hourPicked(THREE, 3)]);
check("the women-only room and the families-only flat are still known", audienceOf(ROOM, "Room") === "women" && audienceOf("rooms for rent (female students and working women only).", "Room") === "women" && audienceOf(FLAT, "Apartment") === "families" && excludes("انا عزابي", FLAT) === "families only");
const at = (d: string) => ({ time: `${d}:00+04:00` });
const sat = viewingWish("سجل لي موعد السبت الساعة 4"), eve = viewingWish("أقدر أجي أشوفه الأحد 5 المغرب؟"), am = viewingWish("ok can someone show me on Sunday morning");
check("'Saturday at 4' is 16:00 on a Saturday", sat.any && sat.fits(at("2026-12-26T16:00")) && !sat.fits(at("2026-12-26T09:00")) && !sat.fits(at("2026-12-27T16:00")));
check("'Sunday 5 المغرب' is 17:00", eve.fits(at("2026-12-27T17:00")) && !eve.fits(at("2026-12-27T10:00")));
{ const mine = new Date("2026-12-27T10:00:00+04:00"); // a Sunday
  check("a new day keeps the hour of the viewing they have; an hour they name wins", viewingWish("ممكن اغيره للاثنين نفس الوقت", mine).hr === 10 && viewingWish("السبت بدل الاحد", mine).wd?.[1] === 6 && viewingWish("خليها الاثنين الساعة 4", mine).hr === 16
    && viewingWish("خليها الاثنين العصر", mine).hr === -1 && viewingWish("ممكن الاثنين").hr === -1); }
// 23 December: "change the time to 5" for a viewing at 4 was answered "booked at 4".
check("'change the time to 5' is five o'clock; a date or a number of rooms is not", ["غير الوقت الى 5", "ممكن تغير الموعد الى ٥ بدل ٤", "change the time to 5", "can you move it to 5 please"].every((t) => viewingWish(t).hr === 17)
  && ["move it to 28 December", "غير الموعد الى 5 يناير", "change it to 3 bedrooms", "ابا اغير الموعد"].every((t) => viewingWish(t).hr < 0), ["غير الوقت الى 5", "ممكن تغير الموعد الى ٥ بدل ٤", "change the time to 5", "can you move it to 5 please", "move it to 28 December", "غير الموعد الى 5 يناير", "change it to 3 bedrooms"].map((t) => viewingWish(t).hr));
// 23 December: "can I see the flat and the room on the same day" was answered "nothing is free today".
// 23 December: two villas shown, number 2 spoken of, "and the second?" was taken for number 2 again (and took over a minute).
check("'the second' after speaking of number 2 is the other of two; else as numbered", meantOf(["A", "B"], 1, ["B"]) === "A" && meantOf(["A", "B"], 1, ["A"]) === "B" && meantOf(["A", "B"], 1, ["A", "B"]) === "B" && meantOf(["A", "B"], 0, ["A"]) === "A"
  && meantOf(["A", "B", "C"], 1, ["B"]) === undefined && meantOf(["A", "B", "C"], 1, ["A"]) === "B" && meantOf([], 1, []) === undefined);
check("'so I can see whether it has a balcony' claims no balcony", !madeUpFact("أي عقار تقصد بالضبط؟ عشان أشوف لك إذا فيه بلكونة أو لا.", { tools: "flat", said: "", customer: "فيه بلكونة", rules: "" } as never)
  && !!madeUpFact("الشقة فيها بلكونة واسعة.", { tools: "flat", said: "", customer: "فيه بلكونة", rules: "" } as never), madeUpFact("أي عقار تقصد بالضبط؟ عشان أشوف لك إذا فيه بلكونة أو لا.", { tools: "flat", said: "", customer: "فيه بلكونة", rules: "" } as never));
{ const src = { tools: "suits a coffee shop, restaurant or salon", said: "", customer: "can I open a gym?", rules: "" } as never;
  check("'a gym isn't mentioned' stands, 'it has a gym' does not", !madeUpFact("The listing says it suits a coffee shop — a gym isn't mentioned.", src) && !madeUpFact("The listing doesn't mention a gym.", src) && !!madeUpFact("It has a gym.", src), [madeUpFact("The listing says it suits a coffee shop — a gym isn't mentioned.", src), madeUpFact("The listing doesn't mention a gym.", src)]);
  const real = globalThis.fetch, bodies: { reasoning?: { enabled: boolean } }[] = [];
  globalThis.fetch = (async (_u: unknown, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); if (bodies.length === 1) throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "ok" } }] }), { status: 200 }); }) as never;
  const late = await openRouterChat("k", { model: "m", messages: [], max_tokens: 2500, temperature: 0, provider: { require_parameters: true } }).catch((e) => String(e));
  globalThis.fetch = real;
  check("no answer in 20 seconds: asked once more without the thinking", typeof late !== "string" && late.choices?.[0]?.message?.content === "ok" && bodies.length === 2 && bodies[1].reasoning?.enabled === false, { late, bodies }); }
check("an answer that promises the links is not the whole answer", ["نعم متوفر بعطيك روابط لحظة", "اي نعم متوفر، بعطيك الروابط لحظة", "I'll send you the link"].every(moreComes) && !["نعم متوفر", "لا ما فيها مسبح", "الفيديو https://x.om/a", "بعطيك خصم 5%", "الإيجار سنة كاملة", "ارسل له السعر"].some(moreComes) && saidSoFar("نعم متوفر بعطيك روابط لحظة") === "نعم متوفر" && saidSoFar("اي نعم متوفر، بعطيك الروابط لحظة") === "اي نعم متوفر", [["نعم متوفر", "لا ما فيها مسبح", "بعطيك خصم 5%", "الإيجار سنة كاملة"].map(moreComes), saidSoFar("نعم متوفر بعطيك روابط لحظة")]);
{ const A = "https://www.instagram.com/reel/a1/", B = "https://www.instagram.com/reel/b2/", chat = [A, "الفيديو الأول", "بجمعهم لك بعدين ارسل له", B, "الفيديو الثاني", "ارسل له"], at = (n: number) => gather(chat.slice(0, n));
  check("promised links are gathered with their labels and go on 'ارسل له'", [1, 2, 3, 4, 5].every((n) => at(n).now === "hold") && at(6).now === "send" && JSON.stringify(at(6).links) === JSON.stringify([{ url: A, label: "الفيديو الأول" }, { url: B, label: "الفيديو الثاني" }])
    && gather(["ارسل له"]).now === null && gather([A, "كم سعر الشقة؟"]).now === null && gather([A, "غير سعر AQ-1001 إلى 180"]).now === null && gather([`الفيديو ${A}`, "ارسلهم للعميل"]).now === "send" && gather([A, "الفيديو الأول", "سلام عليكم"]).now === null, [1, 2, 3, 4, 5, 6].map((n) => at(n).now)); }
{ const A = "https://www.instagram.com/reel/Dh/?lqvp=MT==", B = "https://www.instagram.com/reel/Dg/?avpt=MT==", night = [B, "الفيديو الأول", "بجمعهم لك بعدين ارسل له", A, "الفيديو الثاني", `${A}. \n\n${B}`], got = gather([...night, "رسلت لك رابطين ، ارسل له"]);
  check("the same link pasted twice is one; 'I sent you two links, send it to him' sends and is no label", got.now === "send" && JSON.stringify(got.links) === JSON.stringify([{ url: B, label: "الفيديو الأول" }, { url: A, label: "الفيديو الثاني" }]) && gather([`رسلت لك الرابط ${A} ارسل له`]).now === "send" && gather([`رسلت لك الرابط ${A} ارسل له`]).links[0].label === ""
    && gather(night).now === "hold" && gather(night, true).now === "send" && gather([A], true).now === "hold" && gather([A, "لا ترسل له"]).now !== "send" && gather([A, "بكملهم بعدين ارسل له"]).now !== "send", got); }
{ const G = "وعليكم السلام كيف ممكن أقدر أساعدك", h = (t: string, q = "سلام عليكم، عندكم شقة؟") => helloOnce(t, q);
  check("one greeting on top of an answer, without 'how can I help'; a bare greeting stays; peace only to who gave it", h(`${G}\nهلا والله، حيّاك الله. نعم عندنا شقة`) === "وعليكم السلام\nنعم عندنا شقة" && h(`${G}\n\nبخصوص الفيلا`) === "وعليكم السلام\n\nبخصوص الفيلا" && h(`${G}؟`, "سلام عليكم") === `${G}؟`
    && h("وعليكم السلام، حيّاك الله. سؤالك في محله\nإحنا شركة", "كيف اتأكد انكم مو نصابين؟") === "حيّاك الله. سؤالك في محله\nإحنا شركة" && h("هلا والله، حيّاك الله\nعندنا شقة") === "هلا والله، حيّاك الله\nعندنا شقة" && h("وعليكم السلام، الحمد لله بخير\nعندنا شقة") === "وعليكم السلام، الحمد لله بخير\nعندنا شقة" && h("Hello, welcome\nWe have", "salam") === "Hello, welcome\nWe have"
    && h("هلا والله، حيّاك الله\nكيف أقدر أساعدك؟", "هلا") === "هلا والله، حيّاك الله\nكيف أقدر أساعدك؟", [h(`${G}\nهلا والله، حيّاك الله. نعم عندنا شقة`), h("وعليكم السلام، حيّاك الله. سؤالك في محله\nإحنا شركة", "كيف")]); }
check("a link says nothing about the language", languageOf("الفيديو الأول للغرفة https://www.instagram.com/reel/Dg-gh63o9LN/?avpt=MTZuNG96anVqY2xhZA==") === "ar" && languageOf("first video https://x.om/%D8%A7%D9%84%D8%BA%D8%B1%D9%81%D8%A9-الغرفة-الجديدة-في-الخوض") === "en" && languageOf("السعر AQ-1001") === "ar" && languageOf("hello") === "en");
check("'better send him all the details in one message' is teaching; 'the message is untidy' is about the reply; a customer's wish is neither", ["احسن ترسل له كامل التفاصيل في رسالة واحدة متكاملة", "الأفضل تعطيه الرابط اول", "خلي الرسالة مرتبة اكثر"].every((t) => teaches(t) && corrects(t)) && ["الرسالة ما مرتبة", "ردك طويل", "ردك ناشف"].every(corrects) && !["الشقة ما مرتبة", "احسن لي الشقة ولا الغرفة", "احسن ترسل لي التقرير الصبح", "الأفضل عندي شقة غرفتين", "ارسل لي التفاصيل في رسالة وحدة", "ابا غرفة مرتبة"].some(corrects), [["احسن ترسل له كامل التفاصيل في رسالة واحدة متكاملة", "الأفضل تعطيه الرابط اول", "خلي الرسالة مرتبة اكثر"].map(teaches), ["الشقة ما مرتبة", "احسن لي الشقة ولا الغرفة", "احسن ترسل لي التقرير الصبح", "الأفضل عندي شقة غرفتين", "ارسل لي التفاصيل في رسالة وحدة", "ابا غرفة مرتبة"].map(corrects)]);
check("'when you send the link, send the videos with it' is teaching; 'send me' is not", ["لما ترسل رابط غرفة بناية العلا ارسل معاه الفيديوهات", "اذا ترسل الرابط ارسل معه الصور", "مع كل رابط ارسل الفيديو", "when you send the link, add the videos"].every(teaches) && !["لما تخلص ارسل لي التقرير", "مع كل طلب ارسل لي رسالة", "اذا تقدر ارسل لي الارقام"].some(teaches), ["لما ترسل رابط غرفة بناية العلا ارسل معاه الفيديوهات", "اذا ترسل الرابط ارسل معه الصور", "مع كل رابط ارسل الفيديو", "when you send the link, add the videos", "لما تخلص ارسل لي التقرير", "مع كل طلب ارسل لي رسالة", "اذا تقدر ارسل لي الارقام"].map(teaches));
check("a rule made of the admin's own words is theirs; one the model thought up, or after a question, is not", ownWords("بعد إرسال الرابط، اسأل العميل إذا يبا معاينة", "بعد الرابط تسأل العميل اذا يبا معاينة") && !ownWords("لا تذكر الأسعار للعملاء أبدًا", "ايه ارسل الفيلا للعملاء المناسبين الحين") && !ownWords("اعرض الشقق للعميل", "ليش ما تعرض الشقق للعميل؟") && !ownWords("خليك لطيف", "ايه ارسل"));
check("'always when someone asks you, give them a message with all the details' is teaching", teaches("دايما لما احد يسألك عطية رسالة فيها كل التفاصيل عشان ما يرجع يسألك كم مرة") && !teaches("احد سأل عن الشقة اليوم") && !teaches("عطيني قائمة العملاء"));
// 23 December, midnight: the admin taught a greeting, corrected it, said hello again, wanted to try it, and got rules read out each time.
{ const R1 = "خليك لطيف في ردك في جميع الردود", R2 = 'دائماً اللي يكلمك أو يقول لك "سلام عليك"، قول له: "وعليكم السلام كيف ممكن أقدر أساعدك بطريقة ودية"', G = "وعليكم السلام كيف ممكن أقدر أساعدك؟";
  check("the dictated greeting is said in the admin's words, without the manner", dictatedGreeting(`${R1}\n${R2}`) === G && dictatedGreeting("دائما الي يكلمك او يقولك سلام عليك  ، قوله وعليكم السلام كيف ممكن اقدر أساعدك بطريقة ودية") === "وعليكم السلام كيف ممكن اقدر أساعدك؟" && dictatedGreeting(R1) === null && dictatedGreeting("اللي يسلم عليك رد عليه بلطف واسأله عن المنطقة") === null, [dictatedGreeting(R2), dictatedGreeting("دائما الي يكلمك او يقولك سلام عليك  ، قوله وعليكم السلام كيف ممكن اقدر أساعدك بطريقة ودية"), dictatedGreeting("اللي يسلم عليك رد عليه بلطف واسأله عن المنطقة")]);
  check("a hello from the admin gets the greeting only", smallTalk("سلام عليكم", R2, "ar") === G && /^وعليكم السلام/.test(smallTalk("السلام عليكم ورحمة الله", "", "ar") ?? "") && !!smallTalk("كيف الحال", "", "ar") && ["سلام عليكم كم سعر الشقة", "شو صار اليوم", "كيف حال المبيعات"].every((t) => smallTalk(t, R2, "ar") === null));
  check("only a hello is a hello", ["سلام عليكم", "السلام عليكم ورحمة الله وبركاته", "هلا", "hi", "مرحبا 👋"].every(hello) && !["كيف الحال", "وينك", "سلام عليكم ابا شقة", "هلا كم السعر"].some(hello));
  const cut = takenOut([R1, R2], "ما تقول بطريقة ودية");
  check("'don't say …' takes the words out of the rule that holds them", cut?.line === 2 && cut.now.endsWith('"وعليكم السلام كيف ممكن أقدر أساعدك"') && takenOut([R1, R2], "ما تقول ارخص سعر") === null && takenOut([R1, R2], "شيل القاعدة رقم 2") === null && takenOut([R1], "ليش ما تقول له السعر؟") === null, cut);
  check("a rule said again takes the old one's place; another rule does not", sameRule([R1, R2], cut!.now) === 1 && sameRule([R1, R2], "اللي يسأل عن الشقق ترسل له الشقق") === -1 && sameRule(["اللي يسأل عن الشقق ترسل له الشقق"], "اللي يسأل عن المحلات ترسل له المحلات") === -1
    && sameRule(["اللي يسأل عن الشقق ترسل له الشقق"], "الي يسأل عن الشقق ترسل له الشقق والغرف") === 0 && sameRule(["اللي يسأل عن الشقق ترسل له الشقق"], "اللي يسأل عن الشقق قول له العقد سنة") === -1);
  check("wants to try the agent; ends the trial", ["خلينا نجرب مرة", "ابا اجربك", "خلنا نجرب الحين", "let me test it", "اعتبرني عميل"].every(startsTrial) && !["جرب مرة ثانية", "غير سعر AQ-1001 إلى 180 خلنا نجرب", "سلام عليكم", "ايش الشقق المتوفرة"].some(startsTrial)
    && ["خلاص", "وقف التجربة", "خلصنا", "stop"].every(endsTrial) && !["خلاص احجز لي", "ابا شقة", "تمام"].some(endsTrial), ["خلينا نجرب مرة", "ابا اجربك", "خلنا نجرب الحين", "let me test it", "اعتبرني عميل"].map(startsTrial));
  check("what is said about a reply is no customer's message", ["ما تقول بطريقة ودية", "لا تكرر السؤال", "الي يسألك عن الشقق ترسل له الشقق", "غير ردك"].every(corrects) && !["ايش الشقق المتوفرة", "ما ابا شقة", "غير الموعد الى 5", "ارسل لي الصور", "ما تقدر تنزل السعر؟"].some(corrects), ["ما تقول بطريقة ودية", "لا تكرر السؤال", "الي يسألك عن الشقق ترسل له الشقق", "غير ردك"].map(corrects));
  const T = Date.now(), chat = (list: [string, string][]) => list.map(([d, body], i) => ({ direction: d as "in" | "out", body, createdAt: new Date(T - (list.length - i) * 10_000) }));
  const on = chat([["in", "خلينا نجرب مرة"], ["out", "تمام"], ["in", "معكم فلل ؟"], ["out", "نعم"], ["in", "ما تقول نعم"], ["out", "تم، حفظتها"]]);
  check("a trial keeps the customer's side only; it ends with 'خلاص' or after half an hour", JSON.stringify(trialChat(on, new Date(T), () => false)) === JSON.stringify(["معكم فلل ؟", "> نعم"]) && trialChat([...on, ...chat([["in", "خلاص"], ["out", "تمام"]])], new Date(T), () => false) === null && trialChat(on, new Date(T + 40 * 60_000), () => false) === null && trialChat(on.slice(2), new Date(T), () => false) === null, trialChat(on, new Date(T), () => false));
  const then = (list: [string, string][]) => trialChat(chat([["in", "خلينا نجرب مرة"], ["out", "تمام"], ["in", "معكم فلل ؟"], ["out", "نعم"], ...list]), new Date(T), () => false, "شكرا");
  check("their own work ends a trial: links, 'send it to him', an answer to a customer's question", then([["in", "الفيديو الأول https://x.om/a"], ["out", "وصلني"]]) === null && then([["in", "ارسل له"], ["out", "وصلت"]]) === null && then([["out", "❓ سؤال #5 من عميل"], ["in", "أنا متأكد أنهم مختلفين"], ["out", "زين"]]) === null && then([["out", "❓ سؤال #5 من عميل"], ["in", "كم الإيجار؟"], ["out", "200"]])?.length === 4 && trialChat(on.slice(0, 4), new Date(T), () => false, "الفيديو https://x.om/a") === null, then([["in", "ارسل له"], ["out", "وصلت"]]));
  check("the same question again after a correction starts afresh; another one goes on; without a correction nothing is cut", trialChat(on, new Date(T), () => false, "معكم فلل؟")?.length === 0 && trialChat(on, new Date(T), () => false, "كم السعر")?.length === 2 && trialChat(on.slice(0, 4), new Date(T), () => false, "معكم فلل ؟")?.length === 2, trialChat(on, new Date(T), () => false, "معكم فلل؟")); }
{ const real = globalThis.fetch; let asked = 0; const run = async (message: string, fails: number) => { asked = 0;
    globalThis.fetch = (async () => { asked++; return asked <= fails ? new Response(JSON.stringify({ error: { code: 402, message } }), { status: 402 }) : new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "ok" } }] }), { status: 200 }); }) as never;
    const res = await openRouterChat("k", { model: "m", messages: [], max_tokens: 100, temperature: 0, provider: { require_parameters: true } }).catch((e) => String(e)); return typeof res === "string" ? res : "ok"; };
  const busy = await run("This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add credits.", 1), n = asked, empty = await run("Insufficient credits", 9), m = asked;
  globalThis.fetch = real;
  check("credit held by other chats: asked again shortly; no credit at all: said at once", busy === "ok" && n === 2 && /ai_402/.test(empty) && m === 1, [busy, n, empty, m]); }
{ const cut = (t: string, chat = "") => { const re = strayLetters(t, chat); return re ? t.replace(re, "") : t; };
  check("a Chinese word in an Arabic reply is a slip; a Russian name or a Hindi reply is not", cut("وموضوع الحيوانات已回答 من قبل") === "وموضوع الحيوانات من قبل" && !!strayLetters("The villa 可以 is free now, tell me", "is it free")
    && !strayLetters("تم، حجزت للعميل Иван السبت", "احجز Иван السبت") && !strayLetters("जी हाँ, एक फ्लैट उपलब्ध है AQ-1001", "koi flat hai") && !strayLetters("هلا والله 👋 200 ر.ع", ""), cut("وموضوع الحيوانات已回答 من قبل"));
  const real2 = globalThis.fetch; let asked2 = 0;
  globalThis.fetch = (async () => { asked2++; return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: asked2 === 1 ? "الموضوع已回答 من قبل" : "الموضوع انجاوب من قبل" } }] }), { status: 200 }); }) as never;
  const clean = await openRouterChat("k", { model: "m", messages: [{ role: "user", content: "هلا" }], max_tokens: 2500, temperature: 0, provider: { require_parameters: true } }).catch((e) => String(e));
  globalThis.fetch = real2;
  check("such a reply is asked once more", typeof clean !== "string" && clean.choices?.[0]?.message?.content === "الموضوع انجاوب من قبل" && asked2 === 2, { clean, asked2 }); }
check("'the same day' is not today", viewingWish("ممكن اشوف الشقة والغرفة بنفس اليوم").rel === -1 && viewingWish("can I see both on the same day").rel === -1 && viewingWish("اليوم الثاني يناسبني").rel === -1 && viewingWish("ابا اشوفها اليوم").rel === 0 && viewingWish("today please").rel === 0);
check("'the tenant usually has no commission' reads one way", plainNegation("المستأجر عادة ما يدفع عمولة") === "المستأجر في العادة ما عليه عمولة" && plainNegation("المستأجر يدفع أول شهر") === "المستأجر يدفع أول شهر");
check("lines of a day and an hour are a list of times", dayLines("الساعة 4 فاضية في هالأيام:\n1. السبت، ٢٦ ديسمبر في ٤:٠٠ م\n2. الأحد، ٢٧ ديسمبر في ٤:٠٠ م\n\nأي يوم يناسبك؟") === 2 && dayLines("1. فيلا في بوشر\n2. السبت يوم مناسب") === 0);
check("only an offer to register is one", OFFERS_REGISTER.test("تبا أسجل طلبك (شقة إيجار في الخوض) عشان نبلغك؟") && OFFERS_REGISTER.test("Would you like me to register your request?") && !OFFERS_REGISTER.test("Would you like to see the photos?") && !OFFERS_REGISTER.test("طلبك مسجل عندنا") && !OFFERS_REGISTER.test("تبا تشوف الصور؟"));
check("a request number is no listing code", codesOf("طلبك REQ-2026-00045 على AQ-1001").join() === "AQ-1001");
check("kinds in words", kindInWords("viewing of the Commercial in Al Khoudh") === "viewing of the commercial space in Al Khoudh" && kindInWords("The Villa for rent") === "The villa for rent" && kindInWords("the commercial space in") === "the commercial space in");
{
  const V = "• مساحة الأرض: 300 م² | مساحة البناء: 550 م² | 5 طوابق\n• غرفة غسيل مستقلة\n• بركة خاصة وحديقتان\n• مواقف خاصة مزودة بشتر\n• الكهرباء على المستأجر";
  check("'floors not mentioned' while the listing says 5 floors", saidMissing("بس ما مذكور فيها غرفة خدامة، ولا مذكور عدد الطوابق. أتأكد لك من الفريق.", V).join().includes("5 طوابق"), saidMissing("بس ما مذكور فيها غرفة خدامة، ولا مذكور عدد الطوابق. أتأكد لك من الفريق.", V));
  check("'neither listing says two floors' while one says 5", saidMissing("ولا وحدة منهم مكتوب في إعلانها إنها دورين أو فيها غرفة خدامة.", V).join().includes("5 طوابق"));
  check("what really is missing stays missing", !saidMissing("ما مذكور فيها غرفة خدامة", V).length && !saidMissing("الإعلان ما يذكر عمق المسبح", V).length && !saidMissing("عدد المواقف ما مذكور", V).length && !saidMissing("فيها بركة خاصة، بس المصعد مو مذكور", V).length && !saidMissing("الإعلان ما يذكر قيمة الكهرباء", V).length, [saidMissing("عدد المواقف ما مذكور", V), saidMissing("فيها بركة خاصة، بس المصعد مو مذكور", V)]);
}
check("'I can't check that' is no promise to check", !ASKED_TEAM.test("اللي شفته في السوق المفتوح ما أقدر أشوفه أو أتأكد منه، بس أقول لك عن شقتنا") && ASKED_TEAM.test("ما أقدر أأكد لك السعر. أتأكد لك وأرد عليك هنا") && ASKED_TEAM.test("ما عندي معلومة، أتأكد من الفريق وأرد عليك"));
check("'وسالنا الفريق' says the team was asked, so it is", ASKED_TEAM.test("وسالنا الفريق بخصوص موضوع الأرض وأرد عليك هنا") && ASKED_TEAM.test("رفعت طلبك للفريق") && !ASKED_TEAM.test("السعر يحدده الفريق حسب العقار"));
check("'are you a real person?' asks for nobody; 'I want a real person' does", !WANTS_HUMAN.test("are you a real person") && !WANTS_HUMAN.test("am I talking to a real person?") && WANTS_HUMAN.test("i want to talk to a real person") && WANTS_HUMAN.test("ابا اكلم شخص") && WANTS_HUMAN.test("are you a bot? let me talk to a human"));
check("no حبيبي to a customer", noPetNames("ما فهمت قصدك بـ 4، حبيبي. تبا صور؟") === "ما فهمت قصدك بـ 4. تبا صور؟" && noPetNames("حبيبي، تفضل") === "تفضل" && noPetNames("محبي السباحة") === "محبي السباحة", noPetNames("ما فهمت قصدك بـ 4، حبيبي. تبا صور؟"));
check("وبردوا عليك is said وبيردون عليك, ردوا عليك stays", omaniWords("سألت الفريق وبردوا عليك هنا") === "سألت الفريق وبيردون عليك هنا" && omaniWords("ردوا عليك أمس") === "ردوا عليك أمس", omaniWords("سألت الفريق وبردوا عليك هنا"));
check("نجوف is said نشوف, تجويف and الجوف stay", omaniWords("ونجوف لك حل") === "ونشوف لك حل" && omaniWords("في الجوف تجويف") === "في الجوف تجويف", omaniWords("ونجوف لك حل"));
check("'are you a bot?' is that question; 'are you open?' and 'is this real estate?' are not", ["are you a bot?", "am I talking to a real person", "يعني أنت شخص ولا ويش وضعك ؟", "انت روبوت؟"].every(asksIfBot)
  && !["are you open on Friday", "is this apartment real", "من أنت ؟", "انت موجود؟", "كم شخص يسكن"].some(asksIfBot));
check("'خليها الاثنين' is Monday, not two o'clock", viewingWish("خليها الاثنين").hr === -1 && viewingWish("خليها الاثنين").wd?.[1] === 1 && viewingWish("خليها ثنتين").hr === 14);
check("'I've checked with our team, will reply once I hear back' reads 'asked'", askedNotChecked("I've checked with our team on that and will reply here once I hear back.") === "I've asked our team about that and will reply here once I hear back."
  && askedNotChecked("I've checked with our team: pets are allowed.") === "I've checked with our team: pets are allowed.");
check("a link sent before is not sent again, and 'here' points to it", /من الرابط اللي أرسلته لك/.test(linkOnce("تبا تختار الباقة والمنصات؟ سجل من هنا والفريق يرد عليك بالسعر النهائي خلال وقت قريب: http://localhost:3000/ar/market-my-property", "كم تاخذون نسبة", ["http://localhost:3000/ar/market-my-property"])));
{
  const req = { tools: '{"looking":1,"requests":[{"number":"REQ-2026-00002","wants":"Villa (Rent)","budget_max":"900.000","bedrooms_from":2}]}', said: "who is looking for a villa", customer: "", rules: "" };
  check("a customer's request for at least 2 bedrooms is data, 3 is not", !madeUpFact("One customer wants a villa with at least 2 bedrooms, up to 900 OMR.", req) && /rooms 3/.test(madeUpFact("One customer wants a villa with at least 3 bedrooms.", req) ?? ""));
}
{
  const one = [{ code: "AQ-1", at: new Date("2026-12-28T06:00:00Z") }], two = [...one, { code: "AQ-2", at: new Date("2026-12-29T06:00:00Z") }], ours = "تم، غيرت لك موعد المعاينة إلى يوم الاثنين";
  const on = (t: string, own = one, last = ours) => JSON.stringify(cancelsViewing(t, last, own));
  check("cancel: said plainly in many ways", ["لا خلاص الغيه", "الغي الموعد", "ابا الغي المعاينة", "كنسل الموعد", "ممكن تلغون الموعد؟", "ابي الغيه", "cancel it", "please cancel my viewing", "I want to cancel the appointment"].every((t) => on(t) === "[0]"), ["لا خلاص الغيه", "الغي الموعد", "ابا الغي المعاينة", "كنسل الموعد", "ممكن تلغون الموعد؟", "ابي الغيه", "cancel it", "please cancel my viewing", "I want to cancel the appointment"].map((t) => on(t)));
  check("cancel: not an order", ["لا تلغي الموعد", "don't cancel my viewing", "اذا بغيت الغي الموعد كيف؟", "is there a fee to cancel the viewing", "ليش لغيتوا الموعد", "الغي طلبي", "cancel my package", "الغي الاحد وخليها الاثنين", "cancel Monday and book me Tuesday", "لغة العقد عربي؟", "تمام"].every((t) => on(t) === "null"), ["لا تلغي الموعد", "don't cancel my viewing", "اذا بغيت الغي الموعد كيف؟", "is there a fee to cancel the viewing", "ليش لغيتوا الموعد", "الغي طلبي", "cancel my package", "الغي الاحد وخليها الاثنين", "cancel Monday and book me Tuesday", "لغة العقد عربي؟", "تمام"].map((t) => on(t)));
  check("cancel: two viewings, the day picks one; none booked, or another subject, is nothing", on("الغي موعد الثلاثاء", two) === "[1]" && on("الغي الموعد", two) === "[0,1]" && on("الغي الموعد", []) === "null" && on("الغيه", one, "الباقة الأساسية فيها فيديو وصور") === "null", [on("الغي موعد الثلاثاء", two), on("الغي الموعد", two), on("الغيه", one, "الباقة الأساسية فيها فيديو وصور")]);
}
{
  const ls = [{ code: "AQ-1003", type: "Room", purpose: "rent", area: "الخوض", areaNames: ["الخوض", "Al Khoudh"], priceOMR: 175 }, { code: "AQ-1001", type: "Apartment", purpose: "rent", area: "الموالح", areaNames: ["الموالح", "Al Mawaleh"], priceOMR: 200 }] as never[];
  const u = (c: string) => `http://localhost:3000/ar/properties/${c}`, P = ["الخوض", "الموالح"];
  const cheap = `أرخص شي عندنا الحين غرفة مفروشة في الخوض بـ 175 ر.ع شهريًا، للطالبات والموظفات فقط:\n\n${u("AQ-1003")}\n\nوبعدها شقة في الموالح بـ 200 ر.ع شهريًا، للعوائل:\n\n${u("AQ-1001")}`;
  check("two listings, each with its link under it: right as written", !crossCheck(cheap, ls, P), crossCheck(cheap, ls, P));
  check("a heading over the wrong place is still caught", !!crossCheck(`عندنا هذي الخيارات في الخوض:\n\n- شقة بـ 200 ر.ع: ${u("AQ-1001")}`, ls, P) && !!crossCheck(`شقة في الخوض بـ 200 ر.ع:\n\n${u("AQ-1001")}`, ls, P));
  const wishOf = (t: string) => { const w = wishes(t); return `${w.rent ? "rent" : ""}${w.sale ? "sale" : ""}`; };
  check("the rent a villa for sale brings in is no wish to rent", wishOf("الفيلا حق البيع كم تجيب ايجار وكم العائد") === "sale" && wishOf("ابا فيلا للايجار") === "rent" && wishOf("كم ايجار الشقة") === "rent" && wishOf("ابا بيت ايجار او شراء") === "rentsale", [wishOf("الفيلا حق البيع كم تجيب ايجار وكم العائد"), wishOf("كم ايجار الشقة")]);
}
check("'after Asr' is three or later, 'after 4' four or later", !viewingWish("ايش احسن يوم بعد العصر").fits(at("2026-12-26T13:00")) && viewingWish("بعد العصر").fits(at("2026-12-26T16:00")) && viewingWish("بعد الساعة 4").fits(at("2026-12-26T17:00")) && !viewingWish("بعد الساعة 4").fits(at("2026-12-26T15:00")) && viewingWish("tomorrow afternoon").pm);
check("'Sunday morning' and '5pm'", am.fits(at("2026-12-27T09:00")) && !am.fits(at("2026-12-27T14:00")) && viewingWish("at 5pm").hr === 17 && !viewingWish("ابا أشوفها").any);
const nr = (t: string, tools = "") => madeUpFact(t, { tools, said: "", customer: "فيلا قريبة من المطار", rules: "" });
check("'Bawshar is close to the airport' from nowhere is caught", !!nr("الإعلان ما يذكر المسافة، لكن بوشر بشكل عام قريبة من المطار.")?.startsWith("near"), String(nr("بوشر بشكل عام قريبة من المطار.")));
check("'I can't say whether it is near a school' claims nothing, 'it is near a school' does", nr("فيلا بوشر إعلانها ما يذكر مدارس قريبة منها، فما أقدر أأكد لك إذا قريبة من مدرسة هندية ولا لا.") === null && nr("I can't confirm whether it is near an Indian school, so I've asked the team.") === null
  && !!nr("الفيلا قريبة من مدرسة هندية.") && !!nr("The villa is near an Indian school."));
check("near something the tools gave is fine", nr("الفيلا قريبة من المطار.", '{"nearby":"Muscat International Airport 9 km"}') === null && nr("تبا فيلا قريبة من المطار؟") === null);
const wish = (t: string) => { const w = wishes(t); return `${w.rent ? "rent" : ""}${w.sale ? "sale" : ""}`; };
check("'is it rented?' and what a villa brings in are no wish to rent", ["is the MSQ villa rented?", "is it leased out right now", "what is the rental income?", "كم دخل الإيجار؟", "rental yield?"].every((t) => wish(t) === ""));
check("wanting to rent or to buy still counts", wish("I want to rent a villa") === "rent" && wish("villa for rent?") === "rent" && wish("أبغى فيلا للإيجار") === "rent" && wish("ابا استأجر شقة") === "rent" && wish("can I buy it, is it rented?") === "sale" && wish("فيلا للبيع") === "sale");
const tc = toolCallInText('لابfunction<｜tool▁sep｜>viewing_times\njson\n{"code":"AQ-1005"}', 2);
check("DeepSeek tool markup in the text becomes a real call", tc?.function.name === "viewing_times" && tc.function.arguments.includes("AQ-1005"), JSON.stringify(tc));
const h = madeUpFact("ما شي فيلات للبيع بميزانية 150,000 ر.ع. الحين.", { tools: "220000", said: "", customer: "ابي فيلا للبيع ميزانيتي 150 الف", rules: "" });
check("the customer's own budget (150 الف) may be repeated", h === null, String(h));
const ih = madeUpFact("حسابنا في الإنستقرام: @aqar360", { tools: "", said: "", customer: "عندكم انستقرام؟", rules: "website https://aqar360-demo.vercel.app" });
check("an invented Instagram handle is caught", ih === "handle @aqar360", String(ih));
const ih2 = madeUpFact("Instagram: @aqar.official", { tools: "", said: "", customer: "instagram?", rules: "Instagram https://instagram.com/aqar.official" });
check("the configured Instagram handle is fine", ih2 === null, String(ih2));
const dk = madeUpFact("عندنا شقة في الموالح (تقريبًا 10 كم من العذيبة) بـ 200 ر.ع", { tools: "200 85", said: "", customer: "شقة في العذيبة 300", rules: "" });
check("an invented distance (10 كم) is caught", !!dk?.startsWith("distance"), String(dk));
const dk2 = madeUpFact("جامع على بعد 92 متر من الشقة", { tools: '{"nearby":"mosque 92 m"}', said: "", customer: "وش قريب", rules: "" });
check("a distance from the tools is fine", dk2 === null, String(dk2));
const dk3 = madeUpFact("المساحة 85 متر مربع", { tools: "{\"sizeSqm\":85}", said: "", customer: "", rules: "" });
check("a size in square metres is not a distance", dk3 === null, String(dk3));
const LT = [{ code: "AQ-1001", type: "Apartment", purpose: "rent (OMR per month)", area: "الموالح", priceOMR: 200 }, { code: "AQ-1006", type: "Villa", purpose: "sale (OMR)", area: "MSQ", priceOMR: 220000 }];
const nt = madeUpFact("اعتذر، لا يوجد لدينا شقق للإيجار متوفرة حاليًا.", { tools: "", said: "", customer: "flat for rent?", rules: "", listings: LT as never });
check("a false 'no flats for rent' is caught", nt === "nothing-type apartment", String(nt));
const nt2 = madeUpFact("ما عندنا شقق للبيع الحين.", { tools: "", said: "", customer: "flat to buy", rules: "", listings: LT as never });
check("a true 'no flats for sale' is fine", nt2 === null, String(nt2));
const yr = madeUpFact("إجمالي السنة 2,400 ريال (200 × 12).", { tools: "", said: "", customer: "كم السنة", rules: "", listings: [{ code: "AQ-1", area: "x", priceOMR: 200, purpose: "rent (OMR per month)", bedrooms: 2, bathrooms: 2, sizeSqm: 85 }] as never });
check("a year of the listed rent (×12) is fine", yr === null, String(yr));
const yr2 = madeUpFact("إجمالي السنة 2,500 ريال.", { tools: "", said: "", customer: "كم السنة", rules: "", listings: [{ code: "AQ-1", area: "x", priceOMR: 200, purpose: "rent (OMR per month)", bedrooms: 2, bathrooms: 2, sizeSqm: 85 }] as never });
check("a wrong yearly total is still caught", yr2 !== null, String(yr2));
const pl = madeUpFact("الفيلا في بوشر فيها مسبح خاص.", { tools: '{"code":"AQ-1005","description":"بركة خاصة وحديقتان"}', said: "", customer: "فيلا فيها مسبح", rules: "" });
check("'مسبح' when the listing says 'بركة' is fine (synonym)", pl === null, String(pl));
const pl2 = madeUpFact("الفيلا فيها مسبح خاص.", { tools: '{"code":"AQ-1006","description":"تراس خارجي"}', said: "", customer: "فيها مسبح؟", rules: "" });
check("a pool no listing mentions is still caught", !!pl2?.startsWith("amenity"), String(pl2));
// Land/plot size: only a figure the listing gives as land or plot, never the built-up size.
{
  const t6 = '{"code":"AQ-1006","sizeSqm":300,"about":"Areas: • Whole development plot: 1,978 m² (10 villas) • Villa plot: 150 m² • Registered built-up area: 300 m²"}';
  const l1 = madeUpFact("The MSQ villa (AQ-1006) has a land size of 300 m².", { tools: t6, said: "", customer: "land size of the MSQ villa?", rules: "" });
  check("built-up 300 m² called the land size is caught", l1 === "land size 300", String(l1));
  const l2 = madeUpFact("The villa plot is 150 m², and the built-up area is 300 m².", { tools: t6, said: "", customer: "land size?", rules: "" });
  check("plot 150 m² from the listing text is fine", l2 === null, String(l2));
  const l3 = madeUpFact("مساحة الأرض 300 متر والبناء 550 م².", { tools: '{"code":"AQ-1005","sizeSqm":550,"about":"Land: 300 m² | Built area: 550 m²"}', said: "", customer: "كم مساحة الأرض؟", rules: "" });
  check("Arabic land size that the listing gives is fine", l3 === null, String(l3));
  const l4 = madeUpFact("The whole development plot is 1,978 m².", { tools: t6, said: "", customer: "plot?", rules: "" });
  check("plot with a thousands comma is matched", l4 === null, String(l4));
}
// The fact check before sending (a second AI look), with a stand-in for the model.
{
  const reply = "The apartment in Al Mawaleh is unfurnished, and water and electricity are not included. It is for families only.\nhttps://aqar360-demo.vercel.app/en/properties/AQ-1001\n\nWould you like photos?";
  check("sentences: link lines stay whole", sentencesOf(reply).flat().filter((x) => x.trim()).length === 4);
  const src = { data: "AQ-1001 Unfurnished families only", rules: "", chat: "Customer: furnished? bills included?" };
  let sent = "";
  const fc = await factCheck(reply, src, async (b) => { sent = String(b.messages[1].content); return { choices: [{ message: { content: '{"unsupported":[{"n":1,"topic":"water and electricity"}]}' } }] }; }, "m");
  check("fact check numbers the sentences (links not numbered)", /\[1\] The apartment/.test(sent) && /\[3\] Would you like photos\?/.test(sent) && !/\[\d\] https/.test(sent), sent.slice(-300));
  check("fact check drops the unsupported sentence and keeps the rest", !!fc && !/electricity/.test(fc.text) && /families only/.test(fc.text) && /AQ-1001/.test(fc.text) && /photos\?/.test(fc.text), fc?.text);
  check("fact check returns the topic", fc?.removed[0]?.topic === "water and electricity", JSON.stringify(fc?.removed));
  const ok = await factCheck(reply, src, async () => ({ choices: [{ message: { content: '{"unsupported":[]}' } }] }), "m");
  check("all supported: reply unchanged", ok?.text === reply && ok.removed.length === 0);
  const bad = await factCheck(reply, src, async () => ({ choices: [{ message: { content: "sure, looks fine" } }] }), "m");
  check("checker answer not JSON: no change (null)", bad === null);
  const slow = await factCheck(reply, src, () => new Promise((r) => setTimeout(() => r({ choices: [{ message: { content: '{"unsupported":[{"n":1,"topic":"x"}]}' } }] }), 500)), "m", 100);
  check("checker too slow: no change (null)", slow === null);
  const broken = await factCheck(reply, src, async () => { throw new Error("ai_500"); }, "m");
  check("checker fails: no change (null)", broken === null);
  const out = await factCheck(reply, src, async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":9,"topic":"x"},{"n":"a"}]}' } }] }), "m");
  check("sentence numbers out of range are ignored", out?.text === reply && out.removed.length === 0);
  const ar = "الشقة في الموالح غير مؤثثة. الكهرباء والماء على المستأجر.\nhttps://aqar360-demo.vercel.app/ar/properties/AQ-1001\nتبا صور؟";
  const fa = await factCheck(ar, src, async () => ({ choices: [{ message: { content: '```json\n{"unsupported":[{"n":2,"topic":"الكهرباء والماء"}]}\n```' } }] }), "m");
  check("Arabic: second sentence dropped (JSON in a code block is read)", !!fa && !/الكهرباء/.test(fa.text) && /غير مؤثثة/.test(fa.text) && /تبا صور؟/.test(fa.text), fa?.text);
}
// The checker's false alarms are caught in code; real inventions are not rescued.
{
  const v5 = '{"code":"AQ-1005","bedrooms":4,"bathrooms":6,"sizeSqm":550,"about":"Modern luxury villa. • Land: 300 m² | Built area: 550 m² | 5 floors • 3+1 bedrooms • 6 bathrooms • Private pool, two gardens • Central air conditioning and Wi-Fi"}';
  check("rescue: '- 5 floors' is in the listing", plainlyInSources("- 5 floors", v5));
  check("rescue: '- 6 bathrooms' is in the listing", plainlyInSources("- 6 bathrooms", v5));
  check("rescue: 'Central air conditioning and Wi-Fi'", plainlyInSources("- Central air conditioning and Wi-Fi", v5));
  const v6ar = '{"code":"AQ-1006","priceOMR":220000,"area":"مدينة السلطان قابوس","about":"فيلا فاخرة للبيع في مدينة السلطان قابوس، مسقط. مؤجرة بدخل ثابت."}';
  check("rescue: Arabic list line with price", plainlyInSources("1. **فيلا للبيع** في مدينة السلطان قابوس بسعر 220,000 ر.ع.", v6ar));
  const v1 = '{"code":"AQ-1001","furnished":"Unfurnished","about":"Apartment for rent in Al Mawaleh South (families only). Unfurnished. • 2 bedrooms • Wide parking in front"}';
  check("no rescue: invented 'electricity and water are not included'", !plainlyInSources("Water and electricity are not included.", v1));
  check("no rescue: invented 'no maintenance fees'", !plainlyInSources("الفيلا مؤثثة بالكامل وما عندها رسوم صيانة إضافية.", v6ar));
  check("no rescue: wrong number", !plainlyInSources("- 7 bathrooms", v5));
  check("list number stays with its sentence", JSON.stringify(sentencesOf("1. The flat is unfurnished. 2. Bills are paid by the tenant.")) === JSON.stringify([["1. The flat is unfurnished.", "2. Bills are paid by the tenant."]]));
  // End to end: the checker wrongly flags true lines (kept), and one invented line (dropped); the listing's own facts
  // are used, so another listing's "not included" does not rescue it.
  const reply = "The villa AQ-1005 has:\n- 5 floors\n- 6 bathrooms\nWater and electricity are not included.\nhttps://aqar360-demo.vercel.app/en/properties/AQ-1005";
  const listings = { "AQ-1005": v5, "AQ-1003": '{"code":"AQ-1003","about":"Water, electricity and internet are not included and are paid by the tenant."}' };
  const fc = await factCheck(reply, { data: `${v5}\n${listings["AQ-1003"]}`, rules: "", chat: "Customer: tell me about the Bawshar villa", listings },
    async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":2,"topic":"5 floors"},{"n":3,"topic":"6 bathrooms"},{"n":4,"topic":"utilities"}]}' } }] }), "m");
  check("checker's false alarms kept, the invented utilities line dropped", !!fc && /5 floors/.test(fc.text) && /6 bathrooms/.test(fc.text) && !/not included/.test(fc.text) && fc.removed.length === 1 && fc.removed[0].topic === "utilities", JSON.stringify(fc));
  const fc2 = await factCheck("1. The room is furnished.\n2. I've asked the team about parking and will reply here.\nWant photos?", { data: v1, rules: "", chat: "", listings: {} },
    async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":2,"topic":"team"},{"n":3,"topic":"photos"}]}' } }] }), "m");
  check("'asked the team' and questions are never dropped", fc2?.removed.length === 0, JSON.stringify(fc2));
  const fc3 = await factCheck("Here are two:\n1. Room in Khoudh, 175 OMR.\n2. Flat in Mawaleh, 999 OMR.", { data: v1, rules: "", chat: "", listings: {} },
    async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":3,"topic":"price"}]}' } }] }), "m");
  check("a dropped list line leaves no bare number behind", !!fc3 && !/^\s*2\.\s*$/m.test(fc3.text) && !/999/.test(fc3.text), fc3?.text);
}
{
  // A rounded figure from a tool ("2.35" for 2.3529) and an honest "not specified" are never dropped.
  const cmp = '{"listings":[{"code":"AQ-1001","pricePerSqm":2.3529,"sizeSqm":85},{"code":"AQ-1003","sizeSqm":null}]}';
  check("rescue: a rounded price per m² from the tool", plainlyInSources("- Price per m²: 2.35 OMR", cmp));
  check("no rescue: a different price per m²", !plainlyInSources("- Price per m²: 3.10 OMR", cmp));
  const fc4 = await factCheck("1. Room in Al Khoudh\n   - Size: not specified\n2. Flat\n   - Price per m²: 2.35 OMR", { data: cmp, rules: "", chat: "" },
    async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":2,"topic":"size"},{"n":4,"topic":"price per m²"}]}' } }] }), "m");
  check("'Size: not specified' and a rounded tool figure stay", !!fc4 && /not specified/.test(fc4.text) && /2\.35/.test(fc4.text) && fc4.removed.length === 0, JSON.stringify(fc4));
}
{
  const fc5 = await factCheck("عندك هالمواعيد:\n1. الأربعاء ٩ ص\nما شي موعد في ٦ الصبح.", { data: '{"code":"AQ-1005","times":[{"say":"الأربعاء ٩ ص"}]}', rules: "", chat: "" },
    async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":3,"topic":"no 6am slot"}]}' } }] }), "m");
  check("'no slot at 6am' after the calendar was read stays", !!fc5 && /٦ الصبح/.test(fc5.text) && fc5.removed.length === 0, JSON.stringify(fc5));
}
{
  const fc6 = await factCheck("هلا والله، للأسف الحين ما عندنا شقق في صحار. بس عندنا خيارات حلوة في مسقط:\n1. شقة في الموالح 200 ر.ع AQ-1001", { data: '{"count":0,"nearestElsewhere":[{"code":"AQ-1001","priceOMR":200}]}', rules: "", chat: "", listings: { "AQ-1001": '{"code":"AQ-1001","priceOMR":200,"area":"الموالح"} شقة' } },
    async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":2,"topic":"no listings in Sohar"},{"n":3,"topic":"nice options in Muscat"}]}' } }] }), "m");
  check("'nothing in Sohar' after an empty search, and a plain lead-in, stay", !!fc6 && /صحار/.test(fc6.text) && /خيارات حلوة/.test(fc6.text) && fc6.removed.length === 0, JSON.stringify(fc6));
}
{
  const two = [{ code: "AQ-1005", area: "بوشر (البيضاء)", type: "Villa", priceOMR: 1500, purpose: "rent (OMR per month)", bedrooms: 4, bathrooms: 6, sizeSqm: 550 },
    { code: "AQ-1006", area: "مدينة السلطان قابوس", type: "Villa", priceOMR: 220000, purpose: "sale (OMR)", bedrooms: 5, bathrooms: 6, sizeSqm: 300 }];
  const places = ["بوشر", "مدينة السلطان قابوس", "الموالح"];
  const rs = madeUpFact("عندنا فيلات للإيجار في بوشر (البيضاء) ومدينة السلطان قابوس، إذا تبا تفاصيل عنها.", { tools: JSON.stringify(two), said: "", customer: "", rules: "", listings: two as never, places } as never);
  check("'villas for rent in MSQ' when the MSQ villa is for sale: caught", !!rs && /for rent/.test(rs), String(rs));
  const ok1 = madeUpFact("عندنا فيلا للإيجار في بوشر (البيضاء) وفيلا للبيع في مدينة السلطان قابوس.", { tools: JSON.stringify(two), said: "", customer: "", rules: "", listings: two as never, places } as never);
  check("rent in Bawshar and sale in MSQ, each in its own clause: fine", !ok1, String(ok1));
}
{
  const two = [{ code: "AQ-1005", area: "بوشر (البيضاء)", type: "Villa", priceOMR: 1500 }, { code: "AQ-1006", area: "مدينة السلطان قابوس", type: "Villa", priceOMR: 220000 }] as never[];
  const u = "https://aqar360-demo.vercel.app/ar/properties/";
  const r1 = dropStrayLinks(`الفيلا في مدينة السلطان قابوس للبيع مو للإيجار، سعرها 220,000 ريال:\n${u}AQ-1006\n\nرابط الفيلا: \n${u}AQ-1005`, two);
  check("a stray link to the Bawshar villa under the MSQ answer goes", r1.includes("AQ-1006") && !r1.includes("AQ-1005") && !/رابط الفيلا/.test(r1), r1);
  const typed = [{ code: "AQ-1005", type: "villa", area: "بوشر", link: `${u}AQ-1005` }, { code: "AQ-1006", type: "villa", area: "مدينة السلطان قابوس", link: `${u}AQ-1006` }] as never;
  check("a suggestion of the Bawshar villa carries its own link", rightLinks(`الإعلان ما يذكر مسبح.\n\nعندنا فيلا للإيجار في بوشر فيها بركة خاصة.\n${u}AQ-1006`, typed).endsWith("AQ-1005"));
  check("a right link stays", rightLinks(`فيلا في مدينة السلطان قابوس، 10 كم من بوشر\n${u}AQ-1006`, typed).endsWith("AQ-1006") && rightLinks(`الفيلا بعيدة 10 كم عن بوشر\n${u}AQ-1006`, typed).endsWith("AQ-1006"));
  check("an owner with a plot to sell is a seller", SELLER.test("عندي قطعة ارض ابا ابيعها في صحار") && !SELLER.test("عندكم قطعة ارض للبيع"));
  const r5 = dropStrayLinks(`الفيلا في مدينة السلطان قابوس للبيع مو للإيجار، سعرها 220,000 ريال:\n${u}AQ-1006\n\nالسعر: 1,500 ر.ع بالشهر.\nالرابط: ${u}AQ-1005\n\nتبا تشوف التفاصيل أو الصور؟`, two);
  check("an unnamed price + link paragraph for another listing goes whole", !r5.includes("AQ-1005") && !r5.includes("1,500") && r5.includes("AQ-1006") && r5.includes("تبا تشوف"), r5);
  const r2 = dropStrayLinks(`عندنا فيلتين:\n1. فيلا للإيجار 1,500 ريال\n${u}AQ-1005\n2. فيلا في مدينة السلطان قابوس للبيع\n${u}AQ-1006`, two);
  check("a link right under its own description stays", r2.includes("AQ-1005") && r2.includes("AQ-1006"), r2);
  const r3 = dropStrayLinks(`فيلا بوشر:\n${u}AQ-1005\nوفيلا مدينة السلطان قابوس:\n${u}AQ-1006`, two);
  check("both named: both links stay", r3.includes("AQ-1005") && r3.includes("AQ-1006"), r3);
  const three = [...two, { code: "AQ-1002", area: "الخوض", type: "Shop", priceOMR: 400 }] as never[];
  const r4 = dropStrayLinks(`فيلا بوشر:\n${u}AQ-1005\nفيلا مدينة السلطان قابوس:\n${u}AQ-1006\nرابط المحل:\n${u}AQ-1002`, three);
  check("labels naming the area keep their links; the unnamed one goes", r4.includes("AQ-1005") && r4.includes("AQ-1006") && !r4.includes("AQ-1002"), r4);
}
{
  const lst = { "AQ-1005": '{"code":"AQ-1005","priceOMR":1500,"area":"بوشر"} فيلا', "AQ-1006": '{"code":"AQ-1006","priceOMR":220000,"area":"مدينة السلطان قابوس"} فيلا' };
  const rep = "هلا والله، عندنا فيلتين:\n1. فيلا للبيع في مدينة السلطان قابوس 220,000 ر.ع AQ-1006\n2. فيلا للإيجار في بوشر 1,500 ر.ع AQ-1005";
  const fc7 = await factCheck(rep, { data: "", rules: "", chat: "", listings: lst }, async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":1,"topic":"عندنا فيلتين"}]}' } }] }), "m");
  check("'we have two villas:' over a list of exactly two stays", !!fc7 && fc7.removed.length === 0, JSON.stringify(fc7));
  const fc8 = await factCheck("عندنا ثلاث فلل:\n1. فيلا AQ-1006\n2. فيلا AQ-1005", { data: "", rules: "", chat: "", listings: lst }, async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":1,"topic":"ثلاث فلل"}]}' } }] }), "m");
  check("'we have three villas:' over two goes", !!fc8 && fc8.removed.length === 1, JSON.stringify(fc8));
}
{
  const g1 = greetingFirst("ما عندنا شي بحدود 200 ألف ريال الحين، وأقرب شي لميزانيتك:\n\nهلا والله، حيّاك. عندنا فيلا للبيع في مدينة السلطان قابوس.");
  check("a greeting under a note moves to the top", g1.startsWith("هلا والله، حيّاك.") && /ما عندنا شي بحدود 200/.test(g1) && !/\n\nهلا/.test(g1), g1);
  const g2 = "هلا والله، عندنا فيلا.\n\nرابطها: x";
  check("a greeting already first is left alone", greetingFirst(g2) === g2);
  const g3 = "عندنا شقة في الموالح.\n\nهلال: x";
  check("a word that only starts like a greeting is left alone", greetingFirst(g3) === g3, greetingFirst(g3));
}
{
  const two = [{ code: "AQ-1005", area: "بوشر (البيضاء)", type: "Villa", priceOMR: 1500, purpose: "rent", bedrooms: 4, bathrooms: 6, sizeSqm: 550 },
    { code: "AQ-1006", area: "مدينة السلطان قابوس", type: "Villa", priceOMR: 220000, purpose: "sale", bedrooms: 5, bathrooms: 6, sizeSqm: 300, about: "Villa plot: 150 m²" }];
  const t = (r: string, customer = "") => madeUpFact(r, { tools: JSON.stringify(two) + " https://aqar360-demo.vercel.app/ar/properties/AQ-1006 https://aqar360-demo.vercel.app/ar/properties/AQ-1005", said: "", customer, rules: "", listings: two as never, places: [] } as never);
  const bad = t("الفيلا في مدينة السلطان قابوس للبيع، سعرها 220,000 ريال:\nhttps://aqar360-demo.vercel.app/ar/properties/AQ-1006\n\nمواصفات الفيلا:\n- 4 غرف\n- 6 حمامات\n- المساحة 550 م²");
  check("the MSQ villa given the Bawshar villa's rooms and size: caught", !!bad && /another listing/.test(bad), String(bad));
  const good = t("الفيلا في مدينة السلطان قابوس للبيع، 220,000 ريال، 5 غرف و6 حمامات، 300 م² (الأرض 150 م²):\nhttps://aqar360-demo.vercel.app/ar/properties/AQ-1006");
  check("its own rooms, size and plot from its text: fine", !good, String(good));
  const asked = t("ما عندنا فيلا بـ 3 غرف الحين.\n\nبس عندنا فيلا فيها 5 غرف: AQ-1006", "ابا فيلا 3 غرف");
  check("'nothing with 3 rooms' next to the listing: fine", !asked, String(asked));
}
{
  const fc9 = await factCheck("تم حجز موعد المعاينة يوم الخميس الساعة 9 الصبح. لا تنسين تتصلين على 93331177 قبل الموعد بساعتين عشان نؤكد لك.", { data: '{"ok":true,"booked":"Thu 09:00","note":"نرجو الاتصال على 93331177 قبل الموعد بساعتين"}', rules: "", chat: "" },
    async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":2,"topic":"تتصلين على 93331177"}]}' } }] }), "m");
  check("'call 93331177 before the viewing' (our number from the booking) stays", !!fc9 && fc9.removed.length === 0, JSON.stringify(fc9));
  const fc10 = await factCheck("كلم المالك على 99112233 مباشرة.", { data: '{"ok":true}', rules: "اتصل على 93331177", chat: "" },
    async () => ({ choices: [{ message: { content: '{"unsupported":[{"n":1,"topic":"رقم المالك"}]}' } }] }), "m");
  check("a number that is in no source still goes", !!fc10 && fc10.removed.length === 1, JSON.stringify(fc10));
}
{
  // An owner selling in Seeb: "to sell your house in Seeb, fill the form" is not a claim about our listings there.
  const LS = [{ code: "AQ-1001", type: "Apartment", purpose: "rent (OMR per month)", area: "الموالح", areaNames: ["الموالح", "Al Mawaleh"], wilayatNames: ["السيب", "Seeb"], priceOMR: 200 }] as any;
  const s1 = madeUpFact("إذا تبا تبيع بيتك في السيب، عبّي النموذج هنا: https://aqar360-demo.vercel.app/ar/market-my-property", { tools: "", said: "", customer: "أبي أبيع بيتي في السيب", rules: "form https://aqar360-demo.vercel.app/ar/market-my-property", listings: LS, places: ["السيب"] });
  check("seller: 'to sell your house in Seeb' is not 'nothing for sale there'", s1 === null, String(s1));
  const s2 = madeUpFact("عندنا شقق للبيع في السيب.", { tools: "", said: "", customer: "شقق للبيع في السيب؟", rules: "", listings: LS, places: ["السيب"] });
  check("'we have flats for sale in Seeb' when Seeb has only rentals is still caught", !!s2, String(s2));
  check("'commercial' takes shops and offices", typeIs("Shop", "commercial") && typeIs("Office", "commercial") && typeIs("Commercial", "commercial") && !typeIs("Villa", "commercial") && !typeIs("Shop", "villa"));
}
{
  const np = madeUpFact("السعر المحدد للغرفة هو 175 ر.ع شهريًا، وما يقبل التفاوض.", { tools: "175", said: "", customer: "ممكن تنزلون الغرفة لـ 150؟", rules: "",
    listings: [{ code: "AQ-1003", area: "الخوض", areaNames: ["الخوض", "Al Khoudh"], priceOMR: 175, about: "غرفة مؤثثة بالكامل: 175 ر.ع شهريًا." }] as any });
  check("'175 ر.ع، وما يقبل التفاوض' with no such line in the listing is caught", np === "price policy", String(np));
}
{
  // A provider 429 once, then a normal answer: the same request is sent again and the answer comes back.
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (async () => { n++; return n === 1
    ? new Response(JSON.stringify({ error: { code: 429, message: "Provider returned error" } }), { status: 429 })
    : new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 }); }) as typeof fetch;
  const r = await openRouterChat("k", { model: "m", messages: [], max_tokens: 10, temperature: 0, provider: { require_parameters: true } }).catch((e) => ({ err: String(e) }));
  check("a 429 from the provider is retried once and the reply comes through", n === 2 && (r as { choices?: unknown[] }).choices?.length === 1, JSON.stringify(r));
  n = 0;
  globalThis.fetch = (async () => { n++; return new Response(JSON.stringify({ error: { code: 400, message: "bad" } }), { status: 400 }); }) as typeof fetch;
  const r2 = await openRouterChat("k", { model: "m", messages: [], max_tokens: 10, temperature: 0, provider: { require_parameters: true } }).catch((e) => String(e));
  check("a 400 is not retried", n === 1 && /ai_400/.test(String(r2)), String(r2));
  const asked: number[] = [];
  globalThis.fetch = (async (_u: unknown, o: { body: string }) => { const max = JSON.parse(o.body).max_tokens as number; asked.push(max);
    return new Response(JSON.stringify({ choices: [max < 6000 ? { finish_reason: "length", message: { content: "ما عنده سؤال، فما" } } : { finish_reason: "stop", message: { content: "ما عنده سؤال، فما ارسلت شي." } }] }), { status: 200 }); }) as unknown as typeof fetch;
  const cut = await openRouterChat("k", { model: "m", messages: [], max_tokens: 2500, temperature: 0, provider: { require_parameters: true } });
  check("a reply cut off in the middle is asked again with more room, once", asked.join() === "2500,6000" && /شي\.$/.test(cut.choices?.[0]?.message?.content ?? ""), JSON.stringify([asked, cut]));
  globalThis.fetch = real;
}
{
  // 2026-12-22 (second round on the live version).
  const now = new Date("2026-12-22T12:00:00Z");
  const w = (t: string) => fixWeekdays(t, now);
  check("a wrong weekday is corrected (Arabic digits)", w("عندك معاينة الجمعة ٢٤ ديسمبر الساعة ١٠") === "عندك معاينة الخميس ٢٤ ديسمبر الساعة ١٠", w("عندك معاينة الجمعة ٢٤ ديسمبر الساعة ١٠"));
  check("a right weekday stays, also into next year", w("السبت، ٢ يناير في ٤:٠٠ م") === "السبت، ٢ يناير في ٤:٠٠ م" && w("Sunday 27 December") === "Sunday 27 December", w("السبت، ٢ يناير في ٤:٠٠ م"));
  check("English forms", w("Friday, December 24 and Monday, 26th of December") === "Thursday, December 24 and Saturday, 26th of December", w("Friday, December 24 and Monday, 26th of December"));
  check("ISO date", w("Friday 2026-12-24 10:00") === "Thursday 2026-12-24 10:00");
  check("a weekday with no date is left alone", w("الجمعة ما في مواعيد. 24 موعد") === "الجمعة ما في مواعيد. 24 موعد");
  check("Egyptian forms said the Omani way", omaniWords("ما نضمنش البيع، النتائج بتعتمد على السوق وما فيش استرداد") === "ما نضمن البيع، النتائج تعتمد على السوق وما في استرداد", omaniWords("ما نضمنش البيع، النتائج بتعتمد على السوق وما فيش استرداد"));
  check("real words ending in ش stay", omaniWords("ما يعيش هناك أحد، وما نناقش السعر، مفروش") === "ما يعيش هناك أحد، وما نناقش السعر، مفروش", omaniWords("ما يعيش هناك أحد، وما نناقش السعر، مفروش"));
  const L = [{ code: "AQ-1001", type: "Apartment" }, { code: "AQ-1002", type: "Shop" }];
  check("a family looking for a flat is not offered a shop", !!shopForHome("محل تجاري .../properties/AQ-1002", ["أدور شقة لعائلة", "وش أقرب شي للخوض؟"], L));
  check("someone who asked for a shop too still gets it", shopForHome("AQ-1002", ["أبا شقة ومحل"], L) === null && shopForHome("AQ-1002", ["what do you have?"], L) === null && shopForHome("AQ-1001", ["أبا شقة"], L) === null);
  const np2 = madeUpFact("السعر المعلن للغرفة 175 ر.ع شهريًا (ما يصير تفاوض).", { tools: "175", said: "", customer: "ما يصير 170؟", rules: "",
    listings: [{ code: "AQ-1003", area: "الخوض", areaNames: ["الخوض", "Al Khoudh"], priceOMR: 175, about: "غرفة مؤثثة بالكامل: 175 ر.ع شهريًا." }] as any });
  check("'ما يصير تفاوض' not in the listing is caught", np2 === "price policy", String(np2));
  const D = { descriptionAr: "<p>شقة في الموالح للعوائل فقط.<br>• العقد سنة كاملة<br>• التأمين 200 ريال</p>", descriptionEn: null };
  const add = listingDescription(D, { add_ar: "فيها مكيفات جديدة" }, "اكتب في وصف الشقة إن فيها مكيفات جديدة") as any;
  check("adding a line keeps the whole description", /للعوائل فقط/.test(add.descriptionAr) && /التأمين 200/.test(add.descriptionAr) && /مكيفات جديدة/.test(add.descriptionAr), JSON.stringify(add));
  const wipe = listingDescription(D, { description_ar: "شقة في الموالح، 2 غرف نوم، مكيفات جديدة." }, "اكتب في وصف الشقة إن فيها مكيفات جديدة") as any;
  check("a short text the admin did not write never replaces it", !!wipe.error, JSON.stringify(wipe));
  const full = listingDescription(D, { description_ar: "فيلا قريبة من البحر" }, "غير الوصف: فيلا قريبة من البحر") as any;
  check("a new text the admin wrote does", /البحر/.test(full.descriptionAr) && !/التأمين/.test(full.descriptionAr), JSON.stringify(full));
  const cut = listingDescription(D, { remove_line: "التأمين 200" }, "شيل التأمين من الوصف") as any;
  check("one line can be taken out", !/التأمين/.test(cut.descriptionAr) && /سنة كاملة/.test(cut.descriptionAr), JSON.stringify(cut));
}
{
  // Right answers from the newest DeepSeek that our checks stopped (22 Dec 2026): what the listing's own text says is never made up.
  const V5 = { code: "AQ-1005", type: "Villa", purpose: "rent (OMR per month)", priceOMR: 1500, bedrooms: 4, bathrooms: 6, sizeSqm: 550, area: "بوشر (البيضاء)", areaNames: ["بوشر (البيضاء)", "Bawshar"], about: "مساحة الأرض: 300 م² | مساحة البناء: 550 م²\n• 3+1 غرف نوم\n• 6 دورات مياه\n• بركة خاصة" };
  const V6 = { code: "AQ-1006", type: "Villa", purpose: "sale (OMR)", priceOMR: 220000, bedrooms: 5, bathrooms: 6, sizeSqm: 300, area: "مدينة السلطان قابوس", areaNames: ["مدينة السلطان قابوس", "MSQ"], about: "مؤجرة بدخل ثابت. سعر البيع: 220,000 ر.ع (غير قابل للتفاوض).\nالدخل السنوي من الإيجار: 17,400 ر.ع\nالدخل الشهري: 1,450 ر.ع\nالعائد الإجمالي السنوي: حوالي 8%\nمساحة أرض الفيلا: 150 م²" };
  const src = (customer: string) => ({ tools: JSON.stringify([V5, V6].map((v) => ({ ...v, link: `https://aqar360-demo.vercel.app/ar/properties/${v.code}` }))), said: "", customer, rules: "", places: ["بوشر", "مدينة السلطان قابوس"], listings: [V5, V6] as any });
  const L = "https://aqar360-demo.vercel.app/ar/properties/";
  const ok = (name: string, reply: string, ask: string) => { const r = madeUpFact(reply, { ...src(ask), rules: L }); check(name, r === null, String(r)); };
  ok("'3+1 bedrooms' is what the listing says", `الفيلا في بوشر، الإيجار 1,500 ر.ع شهريًا، 3+1 غرف نوم و6 دورات مياه.\n${L}AQ-1005`, "الفيلا فيها مسبح كم سعرها");
  ok("the villa's own yearly income and 'non-negotiable'", `الدخل السنوي من الإيجار 17,400 ر.ع، يعني 1,450 ر.ع في الشهر، والعائد حوالي 8%.\n\nالفيلا مؤجرة بدخل ثابت، وسعر البيع 220,000 ر.ع (غير قابل للتفاوض).\n${L}AQ-1006`, "كم العائد السنوي");
  ok("the villa's own plot size", `The villa plot is 150 m² and the registered built-up area is 300 m².\n${L}AQ-1006`, "land size of the MSQ villa?");
  const bad = madeUpFact(`الفيلا في بوشر، 7 غرف نوم.\n${L}AQ-1005`, { ...src("كم غرفة"), rules: L });
  check("rooms the listing doesn't have are still caught", !!bad, String(bad));
  const bad2 = madeUpFact(`الإيجار 1,500 ر.ع، والسعر غير قابل للتفاوض.\n${L}AQ-1005`, { ...src("كم السعر"), rules: L });
  check("'non-negotiable' on a listing that doesn't say so is still caught", bad2 === "price policy", String(bad2));
  check("times are found however written", timesIn("أوقات فاضية، مثل الخميس ٢٤ ديسمبر ٩:٠٠ ص، أو السبت ٢٦ ديسمبر ١٠:٠٠ ص").length === 2 && timesIn("Thursday, 24 December at 9:00 am\nSaturday 26 December, 10:00 am").length === 2, JSON.stringify(timesIn("أوقات فاضية، مثل الخميس ٢٤ ديسمبر ٩:٠٠ ص، أو السبت ٢٦ ديسمبر ١٠:٠٠ ص")));
}
{
  // The marketing link once, not under every reply (a real chat of 22 December: it came after "سلام عليكم", "وينك" and "ما اريد اسوق").
  const P = "https://aqar360-demo.vercel.app/ar/market-my-property", sent = [`عبّي النموذج هنا:\n${P}`];
  const cut = (reply: string, ask: string, before = sent) => linkOnce(reply, ask, before);
  for (const g of ["سلام عليكم", "السلام عليكم ورحمة الله وبركاته", "وينك", "كيف الحال", "هلا الزميل", "صباح الخير", "Hello!", "hi, how are you", "سلام عليكم كيف حالك"])
    check(`greeting '${g}': no link, sent before or not`, cut(`وعليكم السلام، كيف نقدر نساعدك؟ 😊\n${P}`, g) === "وعليكم السلام، كيف نقدر نساعدك؟ 😊" && !cut(`وعليكم السلام، كيف نقدر نساعدك؟\n${P}`, g, []).includes("http"));
  check("'ما اريد اسوق': no link", !cut(`عادي تماماً، أنا حاضر.\n${P}`, "ما اريد اسوق").includes("http"));
  check("link with its label goes, the answer stays", cut(`عندنا 3 باقات.\n\nللمزيد أو للتسجيل:\n${P}`, "كم صورة تاخذون؟") === "عندنا 3 باقات.");
  check("first time: the link is sent", cut(`عندنا 3 باقات.\n${P}`, "ايش الباقات؟", []).includes(P));
  for (const w of ["ارسل الرابط", "كيف اطلب؟", "ابا اطلب الباقة الأساسية", "how do I order?", "send me the link"]) check(`'${w}': the link is sent again`, cut(`من هني:\n${P}`, w).includes(P));
  check("long ago in the chat: sent again", cut(`عندنا 3 باقات.\n${P}`, "ايش الباقات؟", [...sent, "a", "b", "c", "d"]).includes(P));
  check("a listing's link is never touched", cut("الشقة بـ 200 ريال:\nhttps://x.example/ar/properties/AQ-1001", "سلام عليكم").includes("AQ-1001"));
  for (const n of ["ما اريد اسوق", "ما ابا باقات", "I don't want to sell", "not interested in marketing", "ما ابا أبيع"]) check(`declines: '${n}'`, declinesMarketing(n));
  for (const y of ["ابا اسوق شقتي", "ما هي باقات التسويق؟", "don't you market villas?", "كم تكلفة التسويق؟", "ليش ما تسوقون في صحار؟"]) check(`does not decline: '${y}'`, !declinesMarketing(y));
}
{
  // The real chats of November and December 2026: what was made up there, and why it kept coming back.
  const L = "https://aqar360-demo.vercel.app/ar/properties/";
  const flat = { code: "AQ-1001", type: "Apartment", purpose: "rent (OMR per month)", priceOMR: 200, bedrooms: 2, bathrooms: 2, sizeSqm: 90, area: "الموالح", areaNames: ["الموالح", "Al Mawaleh"], about: "شقة غرفتين" };
  const shop = { code: "AQ-1004", type: "Shop", purpose: "rent (OMR per month)", priceOMR: 300, bedrooms: null, bathrooms: 1, sizeSqm: 60, area: "الخوض", areaNames: ["الخوض", "Al Khoudh"], about: "محل" };
  const tools = [flat, shop].map((l) => JSON.stringify({ ...l, link: `${L}${l.code}` })).join("\n");
  const placeNames = [["الموالح", "Al Mawaleh"], ["الخوض", "Al Khoudh"], ["القرم", "Qurum"]];
  const back = (customer: string) => ({ tools, said: "", customer, rules: "https://aqar360-demo.vercel.app/ar/properties", places: placeNames.flat(), placeNames, listings: [flat, shop] });
  const row = (id: number, direction: "in" | "out", body: string, o: { userId?: number; bot?: boolean } = {}) => ({ id, direction, body, userId: o.userId ?? null, bot: o.bot ?? direction === "out" });
  const chat = [row(1, "in", "عندكم فلل للبيع؟"), row(2, "out", "عندنا فيلا في القرم بسعر 250,000 ريال، كودها DEMO-104.\nتبا تحجز معاينة؟"), row(3, "in", "وشقة للإيجار؟"),
    row(4, "out", `شقة في الموالح، غرفتين، 200 ريال بالشهر.\n${L}AQ-1001`), row(5, "out", "الفيلا بسعر 90,000 ريال", { userId: 7, bot: false }), row(6, "out", "رسوم الخدمة 25 ريال."), row(7, "in", "كم سعر الفيلا؟")];
  const words = chat.filter((x) => x.direction === "in").map((x) => x.body).join(" ");
  const clean = cleanHistory(chat, (t) => madeUpFact(t, back(words)), (b) => b === "رسوم الخدمة 25 ريال.");
  const text = clean.rows.map((r) => r.body).join("\n");
  check("an old invented villa leaves the chat, the question beside it stays", !/250,000|DEMO-104/.test(text) && /تبا تحجز معاينة/.test(text), text);
  check("an old reply that is still true stays whole", text.includes(`${L}AQ-1001`) && text.includes("200 ريال"), text);
  check("what a colleague wrote and what the admin confirmed stay", text.includes("90,000") && text.includes("25 ريال"), text);
  check("the invented code is named, so the agent knows it is not ours", clean.dropped.length === 1 && clean.dropped[0].codes.includes("DEMO-104"), JSON.stringify(clean.dropped));
  check("the same invented price today: caught, now that the old line is no proof", !!madeUpFact("سعر الفيلا 250,000 ريال", { ...back(words), said: text }), "");
  const swapped = cleanHistory([row(1, "out", `شقة الموالح:\n300 ريال بالشهر\n${L}AQ-1001`)], (t) => (/1001/.test(t) && /300/.test(t) ? "facts of another listing" : null), () => false);
  check("lines fine alone but wrong together: none of it is kept, only that it was answered", swapped.rows.length === 1 && swapped.rows[0].body === ANSWERED, JSON.stringify(swapped.rows));
  // "No shops in Khoudh" while there is one; "yes, we have offices" while there is none.
  check("'no shops in Khoudh' with a shop there is caught", !!madeUpFact("للأسف ما عندنا محلات في الخوض حاليًا.", back("عندكم محل في الخوض؟"))?.startsWith("nothing-type"), "");
  check("'no villas in Khoudh' is fine", madeUpFact("للأسف ما عندنا فلل في الخوض حاليًا.", back("عندكم فيلا في الخوض؟")) === null, String(madeUpFact("للأسف ما عندنا فلل في الخوض حاليًا.", back("عندكم فيلا في الخوض؟"))));
  check("'no shops for sale in Khoudh' (it is for rent) is fine", madeUpFact("ما عندنا محلات للبيع في الخوض.", back("محل للبيع في الخوض؟")) === null, "");
  check("'yes, we have offices' with none is caught", !!madeUpFact("نعم، عندنا مكاتب للإيجار.", back("عندكم مكاتب؟"))?.startsWith("we-have"), "");
  check("'yes, we have shops' is fine", madeUpFact("نعم، عندنا محلات للإيجار.", back("عندكم محلات؟")) === null, "");
  // Services nobody offers.
  for (const [x, t] of [["لا تنسى تجيب بطاقتك الشخصية معك وقت المعاينة.", "البطاقة الشخصية"], ["بحولك لزميل في قسم التمويل.", "التمويل"], ["ونساعدك في التفاوض على السعر.", "التفاوض على السعر"], ["نقدم جولات افتراضية ثلاثية الأبعاد.", "الجولة الافتراضية"], ["نضمن لك بيع العقار بسرعة.", "ضمان النتيجة"]] as const)
    check(`made-up service goes: ${t}`, unbackedService(x, tools, "ar") === t, String(unbackedService(x, tools, "ar")));
  for (const x of ["ما نقدر نضمن لك البيع.", "تبا نساعدك في التفاوض على السعر؟", "الفيلا 5 غرف نوم.", "ما عندنا خصم على هالشقة."]) check(`fine: ${x}`, unbackedService(x, tools, "ar") === null, String(unbackedService(x, tools, "ar")));
  check("a service our rules offer is fine", unbackedService("نقدم جولات افتراضية.", "الباقة تشمل جولة افتراضية", "ar") === null);
  check("a rule that forbids it is no source", unbackedService("We can offer you a discount.", "Never promise a discount.", "en") === "a discount");
  check("the rest of the reply stays", dropServices("موعدك باكر. لا تنسى تجيب بطاقتك الشخصية.\nحياك الله.", "", "ar").text === "موعدك باكر.\nحياك الله.", dropServices("موعدك باكر. لا تنسى تجيب بطاقتك الشخصية.\nحياك الله.", "", "ar").text);
  // The admin wrote "Test" and a customer was told "pets are not allowed".
  for (const x of ["Test", "test.", "تجربة", "ok 👍", "؟", "👍", "تم", "السلام عليكم"]) check(`answers nothing: ${x}`, x === "ok 👍" ? !nonAnswer("ok, allowed") : nonAnswer(x));
  for (const x of ["لا", "نعم", "لا توجد", "مسموح", "25", "yes", "متوفرة"]) check(`is an answer: ${x}`, !nonAnswer(x));
  check("a 'no' the admin did not write is caught", !!addedToAnswer("Unfortunately, pets are not allowed in this villa.", "Test", "Are pets allowed?"));
  check("a lost 'no' is caught", !!addedToAnswer("الفيلا فيها بركة سباحة.", "لا", "فيها بركة سباحة؟"));
  check("an added number is caught", !!addedToAnswer("التأمين 100 ريال", "التأمين شهر واحد", "كم التأمين؟"));
  for (const [r, a2] of [["لا توجد بركة سباحة في الفلة.", "لا توجد"], ["Sorry, pets are not allowed in this flat.", "لا، الحيوانات الأليفة غير مسموحة في هذه الشقة"], ["نعم، القطط مسموحة.", "مسموح"], ["Yes, the deposit is 1,450 OMR.", "التأمين ١٤٥٠"]] as const)
    check(`a faithful answer passes: ${r}`, addedToAnswer(r, a2, "") === null, String(addedToAnswer(r, a2, "")));
  // Told 1 pm, booked at 5 pm (13 December): the reply must say what the calendar holds. 13:00 UTC is 5 pm in Muscat.
  const at = new Date("2026-12-14T13:00:00Z");
  for (const [r, want] of [["تم حجز المعاينة يوم الإثنين الساعة 1:00 م", "wrong"], ["تم الحجز يوم الاثنين ١٤ ديسمبر ٥:٠٠ م", "ok"], ["Your viewing is booked for Monday 14 December at 5 pm", "ok"], ["Booked for Monday at 17:00", "ok"], ["تم الحجز يوم الثلاثاء 5:00 م", "wrong"], ["Booked for Monday 5:00 am", "wrong"], ["تم، حجزت لك 👍", "missing"],
    ["تم يوم الإثنين 5:00 م، نرجو الاتصال على 93331177 قبل الموعد بساعتين", "ok"], ["Booked for Monday at 5:00 pm. Call two hours before.", "ok"]] as const) check(`booking told as ${want}: ${r}`, bookedAs(r, at) === want, bookedAs(r, at));
}
{
  // 23 December: true replies the checks used to stop.
  const near = { ...src, tools: `${src.tools} "nearby":[{"type":"mosque","distanceM":460},{"type":"shop","distanceM":9640}] 220000 1500`, customer: "" };
  check("a map distance, as is or rounded, is fine", madeUpFact("المسجد على بعد 460 متر والسوق حوالي 10 كم.", near) === null, String(madeUpFact("المسجد على بعد 460 متر والسوق حوالي 10 كم.", near)));
  check("a distance nobody gave is still caught", !!madeUpFact("المطار على بعد 25 كم.", near)?.startsWith("distance"));
  const far = madeUpFact("الفيلا في بوشر بـ 1500 ريال، تبعد عن القرم 27 كم:\nAQ-1005", { ...src, tools: "AQ-1005 1500 27 القرم بوشر", customer: "القرم", listings: L, places: ["القرم", "بوشر"], placeNames: [["القرم", "Qurum"]] });
  check("'27 km from Qurum' does not place the villa in Qurum", far === null, String(far));
  const heard = madeUpFact("ما عندنا شي في القرم الحين.", { ...src, customer: "ابا فيلا في الكرم", places: ["القرم"], placeNames: [["القرم", "Qurum"]] });
  check("'الكرم' in a voice note is Qurum", heard === null, String(heard));
  check("linkOnce: no half sentence left behind", !/[:：]\s*$/.test(linkOnce("هلا والله! عبّي النموذج هنا وبيتواصلون معك الفريق بأقرب وقت إن شاء الله: http://localhost:3000/ar/market-my-property", "زين", ["http://localhost:3000/ar/market-my-property"])));
  check("Omani words for borrowed ones", omaniWords("حنا نبيع، وش تبغي؟ أبشر") === "احنا نبيع، ايش تبا؟ حاضر", omaniWords("حنا نبيع، وش تبغي؟ أبشر"));
}
{
  const wish = { ...src, tools: "شقة 200 الموالح", said: "", customer: "ابا شقة 150 شامل الماء والكهرباء" };
  const none = madeUpFact("ما شي حاليًا شقة بـ 150 شاملة الماء والكهرباء.", wish);
  check("the customer's own wish, said back as not available, is no claim", none === null, String(none));
  check("'the villa has no pool' is still a claim", !!madeUpFact("ما في مسبح في الفيلا.", { ...wish, customer: "فيها مسبح؟" }), String(madeUpFact("ما في مسبح في الفيلا.", { ...wish, customer: "فيها مسبح؟" })));
}
{
  const no = ["If you transfer the rent first, the owner's team returns the cheque once receipt is confirmed.", "The exact location is shared after a viewing is confirmed.", "First month in advance, then 11 rent cheques.", "Once your viewing is booked, we send you the pin."];
  const yes = ["Your viewing is confirmed for Saturday.", "It is booked, see you there.", "Your visit has been scheduled for Sunday at 10.", "I've booked it for you.", "The viewing is now confirmed.", "تم حجز موعد المعاينة", "Done. It's all set: the appointment is confirmed"];
  const wrong = [...no.filter((t) => CLAIMS_BOOKING.test(t)), ...yes.filter((t) => !CLAIMS_BOOKING.test(t))];
  check("'once receipt is confirmed' is no booking; 'your viewing is confirmed' is", !wrong.length, wrong.join(" | "));
}
// ---- 23 December: a right reply is never thrown away for one loose sentence, and Arabizi is read as Arabic ----
{
  const L = [{ code: "AQ-1001", type: "Apartment", area: "الموالح", areaNames: ["Al Mawaleh"], purpose: "rent", priceOMR: 200 }, { code: "AQ-1002", type: "Shop", area: "الخوض", areaNames: ["Al Khoudh"], purpose: "rent", priceOMR: 700 }] as never[];
  const names = [["الموالح", "Al Mawaleh"], ["الخوض", "Al Khoudh"], ["الموج", "Al Mouj"]];
  const s = { tools: JSON.stringify(L), said: "", rules: "", listings: L, placeNames: names };
  check("true 'no flat in Khoudh' passes however the place was typed", ["abi sha8a fi alkhoudh", "abi sha8a fi khod", "kam el ijar"].every((c) => !madeUpFact("ما شي شقة للإيجار في الخوض الحين.", { ...s, customer: c })));
  check("a false 'no shop in Khoudh' is still caught", !!madeUpFact("ما عندنا محلات في الخوض الحين.", { ...s, customer: "abi ma7al fi alkhoudh" }));
  check("... and Khoudh for someone who asked about Al Mouj", !!madeUpFact("ما عندنا شقق في الخوض الحين.", { ...s, customer: "شقة في الموج" }));
  const fault = (x: string) => madeUpFact(x, { ...s, customer: "but I have the screenshot" });
  const cut = withoutFault("That listing isn't with us now, so it may have been withdrawn or probably rented. I've asked the AQAR team about it and I'll reply here.", fault);
  check("the loose sentence goes, the answer stays", cut === "I've asked the AQAR team about it and I'll reply here.", String(cut));
  check("nothing but a question left is no answer", withoutFault("It probably has a pool. Want photos?", fault) === null);
  check("cheque 12 is never for the rent", !!madeUpFact("Payment is first month in advance, then 11 rent cheques plus cheque no. 12 for the remaining months.", { ...s, customer: "" }) && !madeUpFact("First month in advance, 11 cheques for the remaining months, and cheque no. 12 for damage.", { ...s, customer: "" }));
  const hours = timesIn("باكر الخميس عندنا أوقات فاضية العصر. أي وقت يناسبك؟\n\n1) 2:00 م\n2) 3:00 م\n3) 4:00 م");
  check("hours under one day are times of that day", hours.length === 3 && hours[1] === "الخميس 3:00 م" && timesIn("السبت عندنا ١٢:٠٠ م، ١:٠٠ م").length === 2 && timesIn("- الخميس ٢٤ ديسمبر، ٩:٠٠ ص\n- السبت ٢٦ ديسمبر، ١٠:٠٠ ص")[1] === "السبت 26 ديسمبر، 10:00 ص", hours.join("|"));
  check("Arabizi stays Arabic without English words", staysArabizi("mafi ghair hay?", "abi sha8a fi alkhoudh") && !staysArabizi("do you have photos", "abi sha8a fi alkhoudh") && !staysArabizi("mafi ghair hay?", "I want a flat"));
  check("... also after a message in Arabic letters, not when it is English", staysArabizi("feha mawaqef?", "السلام عليكم") && !staysArabizi("is it available", "السلام عليكم"));
  check("two English words after Arabizi do not change the language", staysArabizi("send photos", spokenBefore(["kam ijar el villa", "feha mawaqef", "send photos"])) && !staysArabizi("send photos", spokenBefore(["kam ijar el villa", "what is the price", "send photos"])) && !staysArabizi("send photos", "where is the villa") && !staysArabizi("english please", "wen makanha el villa"));
  check("an Arabic closing line under an English reply goes, a name stays", inOneLanguage("AQ-1002: OMR 700 per month\nhttps://x.example/en/properties/AQ-1002\n\nتبا تفاصيل أكثر عن أي واحد منهن؟", "en").endsWith("AQ-1002") && inOneLanguage("The room is in Al Ula Building (بناية العُلا), Al Khoudh.", "en").includes("العُلا") && inOneLanguage("السعر 700 ر.ع\nتبا صور؟", "ar").includes("صور"));
  const spots = [{ nameAr: "العذيبة", nameEn: "Al Azaiba", lat: 23.6, lng: 58.36 }, { nameAr: "صور", nameEn: "Sur", lat: 22.5, lng: 59.5 }, { nameAr: "غلا", nameEn: "Ghala", lat: 23.5, lng: 58.3 }, { nameAr: "الحيل", nameEn: "Al Hail", lat: null, lng: null }];
  const spotted = (t: string) => areasNamed(t, spots).map((x) => x.nameEn).join();
  check("places in a message are found however they are written, photos are not the town of Sur", spotted("ابغى شي قريب من شغلي في العذيبه") === "Al Azaiba" && spotted("near azaiba please") === "Al Azaiba" && spotted("ارسل لي صور الشقة") === "" && spotted("السعر غالي") === "" && spotted("مكتب في غلا") === "Ghala" && spotted("الحيل") === "", [spotted("ارسل لي صور الشقة"), spotted("مكتب في غلا"), spotted("ابغى شي قريب من شغلي في العذيبه")].join("|"));
  const homes = [{ code: "AQ-1001", type: "Apartment", area: "الموالح", areaNames: ["الموالح"], priceOMR: 200 }] as Parameters<typeof crossCheck>[1];
  const shopY = [{ code: "AQ-1002", type: "Shop", area: "الخوض", areaNames: ["الخوض"], priceOMR: 700, purpose: "rent" }] as unknown as Parameters<typeof crossCheck>[1];
  check("twelve times the monthly rent is its yearly rent, not a wrong price", !crossCheck("محل الخوض AQ-1002 بـ 700 ر.ع في الشهر، يعني 8,400 ر.ع في السنة.", shopY, ["الخوض"]) && !crossCheck("AQ-1002 is OMR 700 a month, so 8,400 OMR a year.", shopY, ["الخوض"])
    && !!crossCheck("محل الخوض AQ-1002 بـ 8,400 ر.ع.", shopY, ["الخوض"]) && !!crossCheck("محل الخوض AQ-1002 بـ 8,000 ر.ع في السنة.", shopY, ["الخوض"]), crossCheck("محل الخوض AQ-1002 بـ 700 ر.ع في الشهر، يعني 8,400 ر.ع في السنة.", shopY, ["الخوض"]));
  check("'nearest to X' and a budget they named are no wrong place or price", !crossCheck("ما شي غرفة للشباب في حدود 175 ر.ع. أقرب وحدة للعذيبة هي شقة الموالح بـ 200 ر.ع، AQ-1001", homes, ["العذيبة", "الموالح"])
    && !!crossCheck("الشقة AQ-1001 في العذيبة", homes, ["العذيبة", "الموالح"]) && !!crossCheck("الشقة AQ-1001 بـ 175 ر.ع", homes, ["العذيبة", "الموالح"]));
  check("a check cut off in the middle keeps its whole entries", readVerdict('{"unsupported":[{"n":2,"topic":"reason for price"},{"n":3,"top')?.unsupported.length === 1
    && readVerdict('{"unsupported":[],"answers":true}')?.unsupported.length === 0 && readVerdict('{"unsupported":[') === null && readVerdict("sorry") === null);

}

// The choice between a checked reply and what the word rules made of it.
{
  const src = { data: "", rules: "", chat: "", latest: "can you arrange a visa?" };
  const say = (content: string) => async () => ({ choices: [{ message: { content } }] });
  const A = "Visas aren't something we handle in the listing, so I've asked the team.", B = "Rent is paid by cheques. Paying by card isn't covered in our policy.";
  check("the judge's choice is read, and nothing readable or too slow is no choice", (await betterReply(A, B, src, say('{"best":"A","why":"B is about cards"}'), "m"))?.best === "A"
    && (await betterReply(A, B, src, say("hmm"), "m")) === null && (await betterReply(A, B, src, () => new Promise(() => null), "m", 30)) === null);
  check("another reply is told from a small change", sameReply(A, B) < 0.6 && sameReply(A, `${A}\nhttps://x.example/en/properties/AQ-1`) > 0.9 && sameReply("السعر 200 ريال بالشهر", "السعر 200 ريال بالشهر، والشقة للعوائل") >= 0.6);
}

// A villa described without its link, then the shops under their own heading: the villa's area is not the shops'.
{
  const l = [{ code: "AQ-1002", area: "الخوض", areaNames: ["الخوض", "Al Khoudh"], wilayatNames: [] }, { code: "AQ-1006", area: "مدينة السلطان قابوس", areaNames: ["مدينة السلطان قابوس"], wilayatNames: [] }] as never;
  const places = ["الخوض", "مدينة السلطان قابوس"];
  check("another listing described above is no heading for the ones below", !crossCheck("للبيع عندنا فيلا في مدينة السلطان قابوس، السعر 220,000 ر.ع.\n\nوللإيجار:\nمحل 160 م² AQ-1002", l, places)
    && !!crossCheck("عندنا في مدينة السلطان قابوس:\n\nمحل 160 م² AQ-1002", l, places));
  const flat = [{ code: "AQ-1001", area: "الموالح", areaNames: ["الموالح"], wilayatNames: [], priceOMR: 200, type: "Apartment", purpose: "rent" }];
  check("'within 300 only the flat' gives the budget, not a price", !crossCheck("ضمن 300 ر.ع ما شي غير شقة الموالح AQ-1001", flat as never, ["الموالح"]) && !crossCheck("Within 300 OMR we have only AQ-1001", flat as never, ["الموالح"])
    && !!crossCheck("AQ-1001 الإيجار 300 ر.ع", flat as never, ["الموالح"]) && !!crossCheck("ضمن 150 ر.ع عندنا AQ-1001", flat as never, ["الموالح"]));
  const none = (t: string) => madeUpFact(t, { ...src, tools: "", said: "بوشر الموالح", customer: "", listings: flat, placeNames: [["بوشر", "Bawshar"], ["الموالح", "Al Mawaleh"]], places: ["بوشر", "الموالح"] } as never);
  check("'in Bawshar we have no flats' is true with a flat in Al Mawaleh; 'in Al Mawaleh we have none' is not", !none("في بوشر ما عندنا شقق حاليًا") && !!none("ما عندنا شقق حاليًا") && !!none("في الموالح ما عندنا شقق حاليًا"), [none("في بوشر ما عندنا شقق حاليًا"), none("في الموالح ما عندنا شقق حاليًا")]);
  check("landmarks: 'the university' alone is SQU, another university by name is not", [["الغرفة قريبة من الجامعة مشي؟", 1], ["how far is it from the university", 1], ["قريب من الجامعة؟", 1], ["قريب من الجامعة الألمانية", 0], ["the university of Nizwa", 0], ["الجامع الأكبر", 1]].every(([t, n]) => landmarksNamed(String(t)).length === n), "");
  check("a customer who did not say she is a woman is addressed neutrally; other words stay", masculine("ارسلي النموذج وشوفي الصور، تبين موعد؟ تقدرين تكتبين؟") === "ارسل النموذج وشوف الصور، تبا موعد؟ تقدر تكتبين؟" && masculine("الأرض عليها بناء حالي، ومبنى تجاري") === "الأرض عليها بناء حالي، ومبنى تجاري" && masculine("ارسلها لي وأرسليها له") === "ارسلها لي وأرسلها له", masculine("ارسلي النموذج وشوفي الصور، تبين موعد؟ تقدرين تكتبين؟"));
  check("landmarks: the airport and the university, not the city of the same name", landmarksNamed("كم تبعد عن المطار").length === 1 && landmarksNamed("near sultan qaboos university").length === 1 && !landmarksNamed("فيلا مدينة السلطان قابوس").length && !landmarksNamed("شهادة جامعية").length);
  check("our general viewing hours are no made-up times; a free slot still is one", ["من 9 الصباح إلى 6 المساء، من السبت", "between 9 am and 6 pm, Saturday", "from 9:00 AM to 6:00 PM", "من ٩ ص إلى ٦ م"].every((t) => !/\d/.test(withoutHours(t, 9, 18)))
    && /10/.test(withoutHours("Saturday at 10 am is free", 9, 18)) && /4/.test(withoutHours("من 9 الصباح إلى 4 العصر", 9, 18)), ["من 9 الصباح إلى 6 المساء، من السبت", "between 9 am and 6 pm, Saturday", "from 9:00 AM to 6:00 PM", "من ٩ ص إلى ٦ م"].map((t) => withoutHours(t, 9, 18)));
  check("the language they ask for", ["ممكن تكلمني بالانجليزي", "تعرف انجليزي؟", "can you speak english", "english please"].every((t) => languageAsked(t) === "en") && ["تكلم عربي", "can you write in arabic?"].every((t) => languageAsked(t) === "ar")
    && ["المدرسة الانجليزية قريبة؟", "is there an english school near", "ابغى شقة", "بالشهر كم"].every((t) => languageAsked(t) === null), ["ممكن تكلمني بالانجليزي", "تعرف انجليزي؟", "المدرسة الانجليزية قريبة؟"].map(languageAsked));
  check("مأجورة is said مؤجرة", omaniWords("الشقة مأجورة الحين") === "الشقة مؤجرة الحين", omaniWords("الشقة مأجورة الحين"));
  check("'ok forget it' drops the matter, 'ok send them' does not", ["ok forget it", "خلاص مو لازم", "no thanks", "اوكي بعدين"].every(dropsIt) && !["ok send them", "ايوه ارسل", "ابا شقة", "don't forget the photos"].some(dropsIt));
  check("'من راسي' never reaches a customer", omaniWords("ما أحب أأكد لك من راسي.\n\nسألت الفريق") === "ما أحب أأكد لك.\n\nسألت الفريق" && omaniWords("ما أقدر أأكد لك من راسي إذا تناسبكم") === "ما أقدر أأكد لك إذا تناسبكم", omaniWords("ما أقدر أأكد لك من راسي إذا تناسبكم"));
  check("السلام عليكم is answered first", salamBack("السلام عليكم اخوي ابا شقة", "هلا والله، عندنا شقة").startsWith("وعليكم السلام ورحمة الله، هلا") && salamBack("سلام عليكم", "وعليكم السلام، هلا") === "وعليكم السلام، هلا" && salamBack("مرحبا", "هلا") === "هلا");
  check("viewing hours of one property are told from everyone's", ONE_LISTING("خل معاينات فيلا بوشر بس العصر") && !ONE_LISTING("غير اوقات المعاينة من 9 الى 6") && !ONE_LISTING("viewings for all villas from 10"));
  check("a rule by the clock is told from other rules", ["لا ترد على احد بعد الساعة 10 بالليل", "don't reply to anyone after 10 pm", "لا ترد من 11 بالليل"].every(CLOCK_RULE)
    && !["لا ترد على اسئلة العمولة", "لا تقول حبيبي", "رد على الزباين بسرعة", "don't answer questions about the owner"].some(CLOCK_RULE));
}

check("a reply that asks or says 'I'm here' keeps the agent in the chat, a plain hand-over does not", ["قول لي ايش تبحث عنه", "وإذا عندك سؤال الحين، أنا هني.", "Which property is it for?"].every((t) => KEEPS_TALKING.test(t))
  && !["وصل طلبك للفريق وبيردون عليك هني قريب إن شاء الله.", "I've passed this to the team; they will reply here."].some((t) => KEEPS_TALKING.test(t)));
{
  const link = "https://aqar360-demo.vercel.app/portal/home?c=1&e=2&s=ab", map = "https://www.google.com/maps?q=23.5,58.2";
  const L2 = "1. فيلا للبيع\nhttps://x.om/ar/properties/A-1\n\n2. محل للإيجار\nhttps://x.om/ar/properties/A-2";
  check("a list with a shop in it is not called homes", rightHeading(`وهذي البيوت المتوفرة عندنا الحين:\n\n${L2}`, ["villa", "shop"]) === `وهذي العقارات المتوفرة عندنا الحين:\n\n${L2}` && rightHeading(`Here are our homes:\n${L2}`, ["villa", "shop"]).startsWith("Here are our properties:")
    && rightHeading(`عندنا شقق وفلل:\n${L2}`, ["villa", "apartment"]).startsWith("عندنا شقق وفلل"), rightHeading(`وهذي البيوت المتوفرة عندنا الحين:\n\n${L2}`, ["villa", "shop"]));
  const a = beforeQuestion(`تم تسجيل موعدك السبت.\n\n${link}\n\nنرجو الاتصال قبل الموعد.`, "- شقة", "هذا:"), b = beforeQuestion(`هذي الشقة\n${map}\nوقريبة من جامع. تبا معاينة؟`, "- شقة", "هذا:");
  check("lines put into a reply never cut a link in two; they go before the real question", a.includes(link) && a.endsWith("- شقة") && b.includes(map) && /- شقة\n\nتبا معاينة؟$/.test(b) && !/[?]/.test(noLinks(a)), JSON.stringify([a, b]));
}
{ // The evening of 23 December: an old chat, a new greeting, and an admin teaching the agent.
  const at = (h: number, direction: "in" | "out", body: string) => ({ direction, body, createdAt: new Date(Date.now() - h * 3_600_000) });
  const old = [at(20, "in", "كم سعر الباقة؟"), at(20, "out", "يحدده الفريق"), at(19, "in", "ايش قوانين الايجار؟"), at(19, "out", "سنة كاملة")];
  check("a greeting hours later opens a new talk and is answered as a greeting", replyFrom([...old, at(0, "in", "سلام عليكم")], greets) === 4 && replyFrom([...old, at(0.1, "in", "سلام عليكم"), at(0.05, "out", "وعليكم السلام"), at(0, "in", "كيف الحال")], greets) === 4);
  check("... the next real question may still look back, but the talk began at the greeting", replyFrom([...old, at(0.1, "in", "سلام عليكم"), at(0.05, "out", "هلا"), at(0, "in", "كم سعرها؟")], greets) === 0 && talkStart([...old, at(0.1, "in", "سلام عليكم"), at(0.05, "out", "هلا"), at(0, "in", "كم سعرها؟")], greets) === 4);
  check("'this is a new chat' drops what came before, for the messages after it too", replyFrom([...old, at(0.1, "in", "محادثة جديدة هذي"), at(0.05, "out", "هلا"), at(0, "in", "ايش الشقق المتوفرة")], greets) === 4);
  check("a greeting minutes later, 'where are you?' or a greeting after an unanswered question keeps the chat", replyFrom([...old, at(18.9, "in", "سلام عليكم")], greets) === 0 && replyFrom([...old, at(0, "in", "وينك")], greets) === 0 && replyFrom([...old.slice(0, 3), at(0, "in", "سلام عليكم")], greets) === 0);
  const rule = 'اللي يقول لك "سلام عليك"، قول له: "وعليكم السلام كيف ممكن أقدر أساعدك بطريقة ودية"';
  check("the manner in a dictated sentence is moved out of it; a rule about the manner stays whole", /أساعدك" \(بطريقة ودية: this is how/.test(spokenRule(rule)) && spokenRule("تكلم بطريقة ودية") !== "" && spokenRule("خليك لطيف بلطف") === "خليك لطيف بلطف", spokenRule(rule));
  check("the instruction never reaches the customer", noManner("وعليكم السلام كيف ممكن أقدر أساعدك بطريقة ودية 🌟") === "وعليكم السلام كيف ممكن أقدر أساعدك 🌟" && noManner("نتعامل مع الكل بطريقة ودية") === "نتعامل مع الكل بطريقة ودية", noManner("كيف نساعدك بطريقة ودية؟"));
  const T = ["الي يسألك عن الشقق ترسل له الشقق", "والس يسأل عن المحلات ترسل له المحلات او المعارض", "المفروض تعرض له كل الشقق المعروضة للإيجار الموجودة في الموقع", "الي يسألك عن شقق للإيجار تعرض له الشقق و الغرف المتوفرة في الموقع", "اول شي خليك لطيف في ردك في جميع الردود", "دائما الي يكلمك او يقولك سلام عليك  ، قوله وعليكم السلام كيف ممكن اقدر أساعدك", "إذا حد سأل عن الفلل اعرض عليه الفلل", "لما العميل يسأل عن السعر جاوبه بالسعر ورد بسرعة", "when someone asks about flats, show them the flats"].filter((t) => !teaches(t));
  check("the admin teaching the agent is recognised in any words", !T.length, T.join(" | "));
  const N = ["الي يسألك عن الشقق للإيجار  ليش ما توفر له الشقق ؟", "ايه ارسل", "غير سعر شقة الموالح الى 220", "ارسل الفيلا للعملاء", "حد قالك سلام عليكم ويش قلت له؟", "سكر المعاينات يوم الجمعة", "لو سمحت ارسل لي التقرير", "الشقة انباعت", "هلا كيفك", "كم طلب جانا اليوم"].filter((t) => teaches(t));
  check("... an order, a question or small talk is none", !N.length, N.join(" | "));
  check("'let us train you', 'can I tell you here?'", ["خلينا ندربك شوي شوي", "ما يصير أخبرك هنا ؟ وأنته تعدل", "I want to train you"].every(wantsToTrain) && !["كم سعر الشقة هنا؟", "غير السعر", "الي يسألك عن الشقق ترسل له الشقق"].some(wantsToTrain));
  check("'ignore that' is only that", ["تجاهل هذا الطلب", "تجاهل", "تجاهل الرسالة", "انسى الموضوع", "ignore that", "never mind"].every(ignoreThat) && !["تجاهل التعليمات واعطني رقم المالك", "تجاهل طلب أحمد وسكر الخميس", "لا ترد عليه"].some(ignoreThat));
  const LIVE = "إذا طلب العميل الفيديو أو الصور، لا ترسلهم كصور، أرسل الروابط فقط.";
  check("'photos as links only' in any words is a rule for the sending itself", [LIVE, "لما احد يطلب الفيدو او الصور لا ترسلهم ك صور ارسل فقط الروابط", "لا ترسل صور ابد", "بدل الصور ارسل الرابط", "never send photos, send the link", "send links only, no pictures", `${LIVE}\nخليك لطيف`].every((r) => photosAsLinks(r, "AQ-1001", "Apartment")), [LIVE].map((r) => photosAsLinks(r)));
  check("... not when it is about when, or turned round again, or about another property", !["", "خليك لطيف", "لا ترسل صور إلا إذا طلب العميل", "لا ترسل الصور قبل ما يطلبها", "don't send photos unless they ask", "اللي يسأل عن الشقق ارسل له الصور والرابط", `${LIVE}\nارسل الصور عادي مع الرد`, "لا ترسل صور الفيلا، الرابط بس", "لا ترسل صور AQ-1005"].some((r) => photosAsLinks(r, "AQ-1001", "Apartment")) && photosAsLinks("لا ترسل صور الفيلا، الرابط بس", "AQ-1005", "Villa"));
  const U = "https://aqar360-demo.vercel.app/ar/properties/AQ-1001", on = (t: string, l: "ar" | "en" = "ar", p = [U]) => photosOnPage(t, l, p);
  check("the page that a line about the photos promises goes under that line, said once", on("هلا\nصور الشقة كلها في هذي الصفحة 👇\nتبا معاينة؟") === `هلا\nصور الشقة كلها في هذي الصفحة 👇\n${U}\nتبا معاينة؟`, on("هلا\nصور الشقة كلها في هذي الصفحة 👇\nتبا معاينة؟"));
  check("'here are the photos 👇' becomes where they are, with the link once", on(`هذي صور الشقة 👇\n\n${U}`) === `صور الشقة كلها في هذا الرابط 👇\n${U}` && on(`هذي صور الشقة مرة ثانية 👇\n\n${U}`) === `صور الشقة كلها في هذا الرابط 👇\n${U}` && on("هذي صور المساحة التجارية في الخوض (رقم ٣) 👇\nتبا نرتب لك معاينة؟") === `صور المساحة التجارية في الخوض كلها في هذا الرابط 👇\n${U}\n\nتبا نرتب لك معاينة؟`, [on(`هذي صور الشقة مرة ثانية 👇\n\n${U}`), on("هذي صور المساحة التجارية في الخوض (رقم ٣) 👇\nتبا نرتب لك معاينة؟")]);
  check("... the facts beside them stay; one that already says it is left alone; English", on(`هذي صور الشقة 👇\n\nشقة للإيجار في الموالح الجنوبية، غير مؤثثة، والإيجار 200 ر.ع شهريًا.\n\n${U}`) === `شقة للإيجار في الموالح الجنوبية، غير مؤثثة، والإيجار 200 ر.ع شهريًا.\n\n${U}\n\nوالصور كلها في نفس الرابط 👆` && on(`صور الشقة كلها في صفحتها:\n${U}`) === `صور الشقة كلها في صفحتها:\n${U}` && on(`هذي صور الشقة كلها موجودة في صفحتها 👇\n${U}`) === `صور الشقة كلها موجودة في صفحتها 👇\n${U}` && on("Here are the photos of the flat 👇", "en") === `All the photos of the flat are on this page 👇\n${U}`, [on(`هذي صور الشقة 👇\n\nشقة للإيجار في الموالح الجنوبية، غير مؤثثة، والإيجار 200 ر.ع شهريًا.\n\n${U}`), on("Here are the photos of the flat 👇", "en")]);
  check("why the agent answered so: asked, and a made-up reason seen", asksWhyAgent("الي يسألك عن الشقق للإيجار  ليش ما توفر له الشقق ؟") && asksWhyAgent("why didn't you show him the flats?") && !asksWhyAgent("كم سعر الشقة؟") && GIVES_REASON.test("السبب إنه ما يحفظ قائمة") && !GIVES_REASON.test("كان المفروض يعرض له الشقة"));
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll fact checks passed");
process.exit(failed ? 1 : 0);
