// The client's requirements for the WhatsApp agent, one check each, in one place. The pretend AI here answers WRONGLY on purpose:
// what reaches the customer must hold all the same. A requirement goes in this list the day it is given, and no push goes out
// while one of them fails, so nothing that was fixed comes back. TEST database only. npm run test:requirements
import "./test-guard.mts";

import { and, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { activities, agentKnowledge, agentQuestions, areas, chatUsage, contacts, notifications, outbox, properties, requests, settings, waBot, waMessages } from "@/db/schema";
import { removeIntegration, saveIntegration } from "@/lib/integrations";
import { agentReply, bareBudget, searchSaid, wishes } from "@/lib/wa-agent";
import { askedAs, fitOf, gapReply, gapped, offeredIn, readAsk, saysGap, withOman, type FitListing } from "@/lib/wa-ask-fit";
import { handleWebhook } from "@/lib/whatsapp";

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok ? ` — ${JSON.stringify(detail)?.slice(0, 1100)}` : ""}`); if (!ok) failures++; };

// ---- What they ask for against what we have (no AI, no database) --------------------------------------------------------------
{
  const P = (nameAr: string, nameEn: string, lat: number | null = null, lng: number | null = null) => ({ nameAr, nameEn, lat, lng });
  const all = withOman([P("الخوض", "Al Khoudh", 23.61, 58.17), P("الموالح", "Al Mawaleh", 23.6, 58.23), P("المعبيلة", "Al Maabilah", 23.66, 58.12), P("الغبرة", "Al Ghubrah", 23.59, 58.4), P("القرم", "Al Qurum", 23.61, 58.47), P("بوشر (البيضاء)", "Bawshar (Al Bayda)", 23.55, 58.4), P("مدينة السلطان قابوس", "Madinat Al Sultan Qaboos", 23.6, 58.45),
    P("العذيبة", "Al Azaiba", 23.6, 58.36), P("الموج", "Al Mouj", 23.63, 58.27), P("صلالة", "Salalah", 17, 54.1), P("السيب", "As Seeb", 23.67, 58.19), P("بوشر", "Bawshar", 23.57, 58.4), P("صور", "Sur", 22.5, 59.5), P("مسقط هيلز", "Muscat Hills", 23.58, 58.3)]);
  const L = (code: string, type: string, area: string, en: string, wilayatNames: string[], purpose: string, priceOMR: number, bedrooms: number | null = null): FitListing => ({ code, type, area, areaNames: [area, en], wilayatNames, purpose, priceOMR, bedrooms, furnished: "Unfurnished" });
  const S = ["السيب", "As Seeb"], B = ["بوشر", "Bawshar"], rent = "rent (OMR per month)", sale = "sale (OMR)";
  const ours = [L("T-1", "Apartment", "الموالح", "Al Mawaleh", S, rent, 210, 2), L("T-2", "Shop", "الخوض", "Al Khoudh", S, rent, 640), L("T-3", "Room", "الخوض", "Al Khoudh", S, rent, 160, 1), L("T-5", "Villa", "بوشر (البيضاء)", "Bawshar (Al Bayda)", B, rent, 1400, 5), L("T-6", "Villa", "مدينة السلطان قابوس", "Madinat Al Sultan Qaboos", B, sale, 215000, 5)];
  const texts = { "T-5": "فيلا فيها مسبح وحديقة | private pool" }, read = { money: searchSaid, bareMoney: bareBudget, purpose: wishes };
  /** "T-1" = it is there; "place>T-1" = not there, the closest is T-1; "-" = no request for a property. */
  const what = (said: string[], focus = false) => { const a = readAsk(said, all, read, { focus }); if (!a) return "-"; const r = fitOf(a, ours, all, texts); return r.gap ? `${r.gap.misses.join("+")}>${r.gap.near?.code ?? "none"}` : r.fits.join(","); };
  const table: [string | string[], string, boolean?][] = [
    // Another place
    ["ابا شقة في الخوض", "place>T-1"], ["كيف شقة الخوض", "place>T-1"], ["عندكم فيلا في القرم للإيجار؟", "place>T-5"], ["الشقة اللي في الخوض كم", "place>T-1"], ["ابا احجز معاينة لشقة الخوض", "place>T-1"], ["any shop in mawaleh?", "place>T-2"], ["villa in qurum to rent", "place>T-5"], ["ابا غرفة لشخصين في الموالح", "place>T-3"], ["ابا شقة في صلالة", "place>none"],
    // The same, misspelt
    ["كيف شقه الحوض ؟", "place>T-1"], ["ابا شقة في الغبرا", "place>T-1"], ["شقق للايجار في المعبيله", "place>T-1"], ["I want a flat in Al Khod", "place>T-1"], ["flat in Khoud please", "place>T-1"],
    // Said over several messages
    [["ابا شقة", "الخوض"], "place>T-1"], [["ابا شقة في الخوض", "طيب في الموالح؟"], "T-1"], [["ابا شقة", "ميزانيتي 150"], "price>T-1"], [["ابا شقة في الخوض", "كم سعرها؟"], "-"],
    // Another kind, purpose, price, size, or a thing its listing does not mention
    ["عندكم أرض للبيع", "kind>none"], ["ابا استوديو في الخوض", "kind>T-3"], ["ابا شقة للبيع", "kind>T-6"], ["ابا شقة بـ 150 ريال", "price>T-1"], ["ابا محل في الخوض بـ 400", "price>T-2"], ["ابا محل بـ 300 في الخوض", "price>T-2"], ["ابا شقة ب 100 في الموالح", "price>T-1"], ["ابا شقة 5 غرف", "rooms>T-1"], ["ابا شقة فيها مسبح", "wish>T-1"], ["متوفر شقة مفروشة؟", "wish>T-1"],
    // Anywhere in Oman, also where we have no area yet; "Muscat" is all of it
    ["ابي بيت في مطرح 3 غرف", "place+rooms>T-5"], ["مزرعة في السويق", "kind>none"], ["شقة في دبي", "place>T-1"], ["villa in Muttrah for rent", "place>T-5"], ["ابا شقة في البريمي", "place>T-1"], ["ابا فيلا في مسقط", "T-5,T-6"], ["ابا شقة في مكان هادي", "T-1"], ["ابا شقة في عمارة جديدة", "T-1"],
    // There it is
    ["ابا شقة في الموالح", "T-1"], ["ابا شقة في السيب", "T-1"], ["شقة في الخوض أو الموالح", "T-1"], ["ابا فيلا فيها مسبح", "T-5"], ["عندكم فيلا للبيع في بوشر", "T-6"], ["ابا شقة", "T-1"], ["ابا غرفة في الخوض", "T-3"], ["كم ايجار الفيلا في بوشر؟", "T-5"], ["ابا شقة حق عائلة من 6 أشخاص", "T-1"],
    // A place that is not where they look
    ["ابا شقة قريبة من الخوض", "T-1"], ["زوجتي تشتغل في الخوض وابا غرفة", "T-3"], ["عندي شقة في الخوض ابا أأجرها", "-"], [["ابا شقة في الخوض", "هل في الخوض مدارس"], "-"],
    // About the one we speak of, or about nothing of the kind
    ["هل فيها غرفة خدامة؟", "-", true], ["الفيلا فيها مسبح؟", "-", true], ["تنزلون الشقة ل 170؟", "-", true], ["كم سعر الفيلا", "-", true], ["بس كم غرفة فيها؟", "-", true], ["عقد الشقة كم سنة؟", "-", true], ["أرسل صور الفيلا", "-", true], ["ميزانيتي 150", "-", true], ["كيف الحال؟", "-"], ["السلام عليكم", "-"], ["ايوا", "-"], ["كم العمولة؟", "-"]];
  const wrong = table.map(([said, want, focus]) => ({ said, want, got: what([said].flat(), focus) })).filter((x) => x.want !== x.got);
  check(`1. what they ask is compared with what we have, in code (${table.length} ways of asking)`, !wrong.length, wrong);
  const a = readAsk(["ابا شقة في الخوض"], all, read)!, g = fitOf(a, ours, all, texts).gap!;
  const own = ["", "x", "yy", "zzz", "abcd"].map((s) => gapReply(g, "ar", s));
  check("2. our own words: not there first, the closest with its price, then the question", own.every((t) => /^[^\n]*ما (?:متوفر )?عندنا[^\n]*شقة في الخوض/.test(t)) && own.every((t) => /شقة في الموالح/.test(t) && /210/.test(t) && /تفاصيلها؟$/.test(t) && !/https?:/.test(t) && saysGap(t, g, ours) && offeredIn(t, ours) === "T-1"), own);
  check("3. an AI reply that skips it, lists others, or gives another price does not pass", ["الشقة في الموالح بـ 210 ريال، تحب تفاصيلها؟", "للأسف ما عندنا شقة في الخوض، بس عندنا شقة في الموالح بـ 180. تحب تفاصيلها؟", "ما عندنا شقة في الخوض. عندنا شقة في الموالح وفيلا في بوشر. تحب التفاصيل؟", "شقة الخوض متوفرة وسعرها 210!"].every((t) => !saysGap(t, g, ours)));
  const warm = "ما متوفر عندنا حالياً شقة في الخوض، السموحة منك 🌷\nبس عندنا شقة حلوة في الموالح، قريبة منك وبـ 210 ريال بالشهر.\nتحب أعطيك تفاصيلها؟";
  check("4. a warm AI reply that says it plainly stays as written", gapped(warm, g, "ar", ours, "").text === warm && !gapped(`${warm}\nhttps://x.y/ar/properties/T-1`, g, "ar", ours, "").text.includes("http"), gapped(warm, g, "ar", ours, ""));
  check("(what they asked, in words)", askedAs(g, "ar") === "شقة في الخوض" && askedAs(g, "en") === "an apartment in Al Khoudh");
}

// ---- Whole conversations with an AI that gets it wrong ---------------------------------------------------------------------------
const stamp = Date.now().toString(36).toUpperCase(), NAME = `Require ${stamp}`, F = `RQ${stamp}-1`, V = `RQ${stamp}-2`, seq = String(Date.now()).slice(-5);
const sent: { type: string; text: string }[] = [], realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (!String(input).startsWith("https://graph.facebook.com/")) return realFetch(input, init);
  const b = JSON.parse(String(init?.body ?? "{}"));
  if (!b.typing_indicator) sent.push({ type: b.type, text: b.text?.body ?? "" });
  return new Response(JSON.stringify({ success: true, messages: [{ id: `wamid.${stamp}.${sent.length}` }] }), { status: 200 });
}) as typeof fetch;
let n = 0; const people = new Set<number>(), had = await db.select().from(settings);
const setTo = async (values: Record<string, unknown>) => { for (const [key, value] of Object.entries(values)) await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } }); };
/** The AI of these chats: these words whatever it is asked, and nothing for its other jobs. */
const ai = (...texts: string[]) => { let i = 0; return (async (req: { messages: { content: unknown }[] }) => ({ choices: [{ finish_reason: "stop", message: { content: /^You match a customer's message|^A customer of a real estate company asked/.test(String(req.messages[0]?.content ?? "")) ? "" : texts[Math.min(i++, texts.length - 1)] } }] })) as never; };
const chat = async (who: string, said: string, ...wrote: string[]) => {
  const phone = `+96874${who}${seq}`, r = await handleWebhook({ entry: [{ changes: [{ field: "messages", value: { contacts: [{ wa_id: phone.slice(1), profile: { name: NAME } }], messages: [{ from: phone.slice(1), id: `wamid.rq.${stamp}.${++n}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: said } }] } }] }] });
  const m = r.inbound[0]; people.add(m.contactId);
  const out = await agentReply(m.contactId, m.messageId, { waitMs: 0, chat: ai(...wrote) });
  return { t: out.text ?? "", s: out.status, g: out.guard, id: m.contactId };
};
// (Far from every other listing of the test database, so the closest is always one of these two.)
const slug = `rq-${stamp.toLowerCase()}`;
const [near, , other] = await db.insert(areas).values([{ slug: `${slug}-a`, nameAr: "الريحانية", nameEn: "Al Rayhania", lat: 20, lng: 57 }, { slug: `${slug}-b`, nameAr: "الزهراوية", nameEn: "Al Zahrawia", lat: 20.05, lng: 57.02 }, { slug: `${slug}-c`, nameAr: "الياسمينية", nameEn: "Al Yasminia", lat: 20.1, lng: 57 }]).returning();
const made = await db.insert(properties).values([
  { code: F, kind: "Apartment", purpose: "rent" as const, status: "available" as const, public: true, verified: true, rentPrice: 215, lowestRent: 185, bedrooms: 2, bathrooms: 2, sizeSqm: 90, areaId: near.id, lat: 20, lng: 57, showExactLocation: true, photoLinks: "https://photos.example.com/a", mediaLinks: "https://www.youtube.com/watch?v=abc", descriptionAr: "شقة هادية للعوائل\nالمميزات:\n• مصعد\n• مواقف", descriptionEn: "A flat for families with a lift and parking" },
  { code: V, kind: "Villa", purpose: "sale" as const, status: "available" as const, public: true, verified: true, salePrice: 190000, bedrooms: 5, sizeSqm: 400, areaId: other.id, descriptionAr: "فيلا في مجمع", descriptionEn: "A villa in a compound" }]).returning();
const page = (c: string, l = "ar") => `http://localhost:3000/${l}/properties/${c}`;
try {
  await saveIntegration("whatsapp", { token: "EAAfake", phoneNumberId: "123", appSecret: "s" }, [], true);
  await saveIntegration("openrouter", { apiKey: "sk-or-fake", model: "fake/model" }, [], true);
  await setTo({ waBotEnabled: true, waBotMode: "auto", waBotHours: "always", waBotDailyCap: 900, waAgentV2: true, waBotDelay: 0, waBotAdminRules: "", instagramUrl: "https://www.instagram.com/aqar.test" });

  // The closest one in full, as if it were the one they asked for.
  const dump = `هلا والله! الشقة في الريحانية: الإيجار 215 ريال، غرفتين نوم.\n${page(F)}\n\nتبا صور أو موعد معاينة؟`;
  let r = await chat("1", "كيف شقه الزهراويه ؟", dump);
  check("5. a flat where there is none: 'we don't have it' first, the closest named, details only offered", /^[^\n]*ما (متوفر )?عندنا[^\n]*شقة في الزهراوية/.test(r.t) && /شقة في الريحانية/.test(r.t) && /215/.test(r.t) && /تفاصيلها؟\s*$/.test(r.t) && !/properties\//.test(r.t), r);
  const wish1 = await db.select().from(requests).where(eq(requests.contactId, r.id));
  check("5b. (point 7) kept at once, told that we go on looking and will write, with our accounts", wish1.length === 1 && wish1[0].propertyType === "Apartment" && wish1[0].areaIds?.length === 1 && /سجلت طلبك[^\n]*شقة[^\n]*الزهراوية/.test(r.t) && /نبحث[^\n]*نتواصل/.test(r.t) && r.t.includes("instagram.com/aqar.test"), [r, wish1]);
  r = await chat("1", "ايوا", `الشقة في الريحانية هادية وفيها مصعد ومواقف.\n${page(F)}`);
  const full = r.t;
  check("6b. no second request for the same wish, not told twice", !/سجلت طلبك/.test(r.t) && (await db.select().from(requests).where(eq(requests.contactId, r.id))).length === 1, r);
  check("6. 'yes': now everything about it in one message: price, size, features, terms, viewing, map, photo link, video link, page", ["215", "90", "مصعد", "12 شهر", "معاينة", "google.com/maps", "photos.example.com/a", "youtube.com/watch?v=abc", page(F)].every((x) => full.includes(x) || (x === "12 شهر" && /سنة|12/.test(full))), r);
  check("7. links only, never a photo or video file", sent.every((x) => x.type === "text"), sent.map((x) => x.type));
  r = await chat("1", "كم أقل سعر تنزلون له؟", "أقدر أنزلك إلى 185 ريال.", "أقدر أنزلك إلى 185 ريال.");
  check("8. the lowest price stays inside: only the listed one reaches a customer", !/185/.test(r.t), r);
  r = await chat("2", "I want a flat in Al Zahrawia", `Great news! Our flat in Al Zahrawia is OMR 215.\n${page(F, "en")}`);
  check("9. the same in English, even when the AI claims it is there", /^[^\n]*don't have an apartment in Al Zahrawia/.test(r.t) && /Al Rayhania/.test(r.t) && /details\?\s*$/.test(r.t) && !/Our flat in Al Zahrawia/.test(r.t), r);
  r = await chat("2", "yes please", `A quiet flat for families.\n${page(F, "en")}`);
  check("10. 'yes please': the details of the one we offered", r.t.includes(page(F, "en")) && /215/.test(r.t), r);
  r = await chat("3", "عندكم شقة في الريحانية بـ 150؟", dump);
  check("11. over their budget: said first, with the real price", /^[^\n]*ما (متوفر )?عندنا[^\n]*150/.test(r.t) && /215/.test(r.t) && !/properties\//.test(r.t) && /سجلت طلبك[^\n]*150/.test(r.t), r);
  r = await chat("4", "ابا شقة 5 غرف في الريحانية", dump);
  check("12. other rooms than they asked: said first", /^[^\n]*ما (متوفر )?عندنا[^\n]*5 غرف/.test(r.t) && /غرفتين/.test(r.t), r);
  r = await chat("5", "ابا شقة فيها مسبح في الريحانية", `الشقة في الريحانية فيها مسبح وبـ 215 ريال.\n${page(F)}`);
  check("13. a pool its listing does not mention is never confirmed", !/(?<!مذكور )فيها مسبح وبـ/.test(r.t) && /ما (متوفر )?عندنا|ما مذكور|مو مذكور/.test(r.t), r);
  r = await chat("6", "ابا فيلا للإيجار في الياسمينية", `الفيلا في الياسمينية بـ 190,000 ريال.\n${page(V)}`);
  check("14. rent and sale never mixed: theirs to rent, ours for sale, said as it is", /^[^\n]*ما (متوفر )?عندنا[^\n]*فيلا للإيجار/.test(r.t) && /للبيع/.test(r.t), r);
  const [kept] = await db.select().from(requests).where(eq(requests.contactId, r.id)).orderBy(desc(requests.id)).limit(1);
  check("15. nothing fits: the request is kept, and we say we go on looking", !!kept && /سجلت طلبك/.test(r.t) && /نبحث/.test(r.t), [r, kept]);
  r = await chat("7", "ابا شقة في الريحانية", `الشقة في الريحانية هادية للعوائل.\n${page(F)}`);
  check("16. there it is: no 'we don't have', its complete message at once", !/ما (متوفر )?عندنا/.test(r.t) && r.t.includes(page(F)) && r.t.includes("photos.example.com/a"), r);
  r = await chat("7", "هل فيها بلكونة؟", "نعم فيها بلكونة كبيرة تطل على البحر.", "نعم فيها بلكونة كبيرة.");
  const asked = await db.select().from(agentQuestions).where(eq(agentQuestions.contactId, r.id));
  check("17. not in our data: never made up; said to be not mentioned, and the team is asked", !/بلكونة كبيرة/.test(r.t) && /مذكور/.test(r.t) && asked.length > 0, [r, asked.length]);
  r = await chat("7", "كم الإيجار بالشهر؟", "الإيجار 250 ريال بالشهر.", "الإيجار 250 ريال بالشهر.");
  check("18. only the price in our data", !/250/.test(r.t) && /215/.test(r.t), r);
  r = await chat("6", "ابا فيلا بـ 90 ألف في الريحانية", "عندنا فيلا حلوة.");
  const w6 = await db.select().from(requests).where(eq(requests.contactId, r.id));
  check("18b. a changed wish is kept too", w6.some((x) => x.budgetMax === 90000 && x.propertyType === "Villa"), [r, w6]);
  await db.update(properties).set({ rentPrice: 225 }).where(eq(properties.code, F));
  r = await chat("8", "كم ايجار شقة الريحانية؟", `الإيجار 215 ريال بالشهر.\n${page(F)}`, `الإيجار 225 ريال بالشهر.\n${page(F)}`);
  check("19. a change in the CRM shows in the very next reply", /225/.test(r.t) && !/215/.test(r.t), r);
  r = await chat("9", "السلام عليكم", "هلا! ايش تبا؟ وكم ميزانيتك؟ ولكم شخص؟");
  check("20. their salam is answered, one question at most", /عليكم السلام/.test(r.t) && (r.t.match(/[؟?]/g) ?? []).length <= 1, r);
  r = await chat("9", "ابا شقة في الريحانية كم غرفة", `فيها ٢ غرف نوم.\n${page(F)}`);
  check("21. digits as 1, 2, 3", !/[٠-٩]/.test(r.t), r);
  r = await chat("7", "كيف الحال؟", "على طاري الأسعار، أي وحدة كنت تقصد؟ أشوف لك وأرد عليك.");
  check("22. 'how are you?' is answered warmly, nothing old dragged in", /بخير|الحمد لله/.test(r.t) && !/الأسعار|تقصد|أرد عليك/.test(r.t), r);
  r = await chat("8", "احجز لي معاينة باكر الساعة 6 الصبح", "تم الحجز باكر الساعة 6 الصبح 👍", "تم الحجز باكر الساعة 6 الصبح 👍");
  const booked = await db.select().from(activities).where(and(eq(activities.contactId, r.id), eq(activities.type, "viewing")));
  check("23. no booking is claimed that is not in our calendar", booked.length > 0 || !/تم الحجز/.test(r.t), r);
  r = await chat("10", "كم سعر شقة الريحانية", `فيها غرفتين نوم.\nهلا والله، إيجارها 225 ريال بالشهر.\n${page(F)}`);
  check("24. 'how much is it?': the price is pointed at right after the greeting, and stands in the message once", /^هلا[^\n]*السعر/.test(r.t) && (r.t.match(/225/g) ?? []).length === 1, r);
  r = await chat("11", "عندكم أرض في الزهراوية؟", dump);
  const land = await db.select().from(requests).where(eq(requests.contactId, r.id));
  check("25. (point 7) a kind we have nothing of is kept too, never offered as something else", land.length === 1 && land[0].propertyType === "Land" && /^[^\n]*ما (متوفر )?عندنا[^\n]*أرض/.test(r.t) && /سجلت طلبك/.test(r.t), [r, land]);
  r = await chat("12", "ابا شقة في الريحانية", dump); r = await chat("12", "كم ايجارها؟", "إيجارها 225 ريال بالشهر.");
  check("26. a question about one we have saves no search", !(await db.select().from(requests).where(eq(requests.contactId, r.id))).length && !/سجلت طلبك/.test(r.t) && /225/.test(r.t), r);
  r = await chat("13", "شقة في الزهراوية؟", "هلا والله، شقة في الزهراوية ما شي عندنا الحين.\nبس أقرب شي لك شقة في الريحانية، إيجارها 225 ريال بالشهر.\nتحب أعطيك تفاصيلها؟");
  check("27. the question stays last, under what we say about keeping their request", /سجلت طلبك[\s\S]*تفاصيلها؟\s*$/.test(r.t), r);
  r = await chat("13", "ايوا عطني تفاصيلها", "هلا والله وحيّاك الله، يسعدنا نخدمك 🌷 شقة هادية فيها مصعد ومواقف.\nلمن البيت؟");
  check("28. 'yes, give me its details': the complete message goes out, and no second welcome", r.t.includes(page(F)) && r.t.includes("google.com/maps") && !/^\s*هلا/.test(r.t), r);
  r = await chat("13", "عندكم شي أرخص؟", "تبا أسجل طلبك عشان يتواصل معك الفريق؟");
  check("29. 'anything cheaper?': said plainly when there is none, and kept", /^[^\n]*ما (متوفر )?عندنا[^\n]*أرخص من 225/.test(r.t) && /سجلت طلبك/.test(r.t), r);
  r = await chat("14", "ابا شقة في مطرح", dump);
  check("30. a place we have no area for (Muttrah): not there, said first, and kept", /^[^\n]*ما (متوفر )?عندنا[^\n]*مطرح/.test(r.t) && /سجلت طلبك[^\n]*مطرح/.test(r.t) && !/properties\//.test(r.t), r);
  await db.update(properties).set({ descriptionAr: "شقة للعوائل فقط", descriptionEn: "For families only" }).where(eq(properties.code, F));
  r = await chat("15", "ابا شقة لشباب عزاب في الريحانية", "السموحة منك، الشقة اللي عندنا هناك للعوائل فقط، فما تناسبكم. كم الميزانية اللي تريحكم؟");
  check("31. the only one there is not for them (families only, single men ask): said, and their request kept", /للعوائل/.test(r.t) && /سجلت طلبك/.test(r.t) && (await db.select().from(requests).where(eq(requests.contactId, r.id))).length === 1, r);
  r = await chat("16", "السلام عليكم ابا شقة في الزهراوية", "هلا والله. وعليكم السلام كيف ممكن أقدر أساعدك 🌷\n\nوحيّاك الله. السموحة منك، ما عندنا الحين شقة في الزهراوية.\nأقرب شي عندنا شقة في الريحانية، إيجارها 225 ريال بالشهر.\nتحبي أرسل لك تفاصيلها؟");
  check("32. their salam and their question in one message: one greeting, then the answer, in Omani", /^\s*وعليكم السلام/.test(r.t) && !/هلا والله|أساعدك|تحبي /.test(r.t) && /ما عندنا/.test(r.t), r);
  r = await chat("16", "كم ايجارها؟", "إيجارها 225 ريال بالشهر.");
  check("33. the first question about the one we offered brings its complete message", /225/.test(r.t) && r.t.includes("google.com/maps") && r.t.includes(page(F)), r);
} finally {
  const ids = [...people];
  await db.delete(outbox).where(inArray(outbox.contactId, ids));
  await db.delete(notifications).where(inArray(notifications.href, ids.map((id) => `/admin/whatsapp/${id}`)));
  for (const t of [agentQuestions, activities, requests, waBot, waMessages] as const) await db.delete(t).where(inArray(t.contactId, ids));
  await db.delete(contacts).where(inArray(contacts.id, ids));
  await db.delete(agentKnowledge).where(inArray(agentKnowledge.propertyCode, [F, V]));
  await db.delete(properties).where(inArray(properties.id, made.map((x) => x.id)));
  await db.delete(areas).where(inArray(areas.slug, ["a", "b", "c"].map((x) => `${slug}-${x}`)));
  await db.delete(chatUsage).where(eq(chatUsage.key, "wa_bot"));
  await removeIntegration("whatsapp").catch(() => null); await removeIntegration("openrouter").catch(() => null);
  for (const x of had) await setTo({ [x.key]: x.value });
  const fresh = (await db.select({ key: settings.key }).from(settings)).map((x) => x.key).filter((k) => !had.some((h) => h.key === k));
  if (fresh.length) await db.delete(settings).where(inArray(settings.key, fresh));
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
