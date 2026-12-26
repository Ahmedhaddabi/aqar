// The client's seven points of 26 December: viewing times, links, map, contract terms, one complete message, manner, the question
// after a visit with the owner's report, and a search kept when nothing fits. TEST database only, pretend WhatsApp and AI. npm run test:insights
import "./test-guard.mts";

import { and, desc, eq, inArray, like } from "drizzle-orm";

import { db } from "@/db";
import { activities, agentKnowledge, agentQuestions, areas, auditLog, chatUsage, contacts, images, notifications, outbox, properties, requests, settings, viewingFeedback, waBot, waMessages } from "@/db/schema";
import { asActor } from "@/lib/actor";
import { saveIntegration, removeIntegration } from "@/lib/integrations";
import { daysSay, fullMessage, hourSay, mapLink, rulesFor, shortCards, viewingSay } from "@/lib/listing-message";
import { ownerReport, reportText } from "@/lib/owner-report";
import { ownerDashboard } from "@/lib/owners";
import { getMapData, getProperty } from "@/lib/public-data";
import { askAfterViewings, nameless } from "@/lib/viewing-feedback";
import { DEFAULT_RULES, freeSlots, viewingRules } from "@/lib/viewings";
import { adminAssistant, asksWaiting, lowestTalk, runAdminTool } from "@/lib/wa-admin";
import { adminMessage, agentReply, catalogFor, KEPT_ASK, RATES_US, sameQuestion } from "@/lib/wa-agent";
import { otherPrice, savedAnswers } from "@/lib/wa-agent-memory";
import { teaches } from "@/lib/wa-agent-truth";
import { asksAll, cardFor, cardsSent, oneQuestion, polished, withCard } from "@/lib/wa-card";
import { handleWebhook } from "@/lib/whatsapp";

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok ? ` — ${JSON.stringify(detail)?.slice(0, 1200)}` : ""}`); if (!ok) failures++; };
const stamp = Date.now().toString(36).toUpperCase(), code = `IN${stamp}-1`, villa = `IN${stamp}-2`, NAME = `Insights ${stamp}`, seq = String(Date.now()).slice(-5);
const sent: { to: string; type: string; text: string }[] = [], realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (!String(input).startsWith("https://graph.facebook.com/")) return realFetch(input, init);
  const b = JSON.parse(String(init?.body ?? "{}"));
  if (!b.typing_indicator) sent.push({ to: b.to, type: b.type, text: b.text?.body ?? "" });
  return new Response(JSON.stringify({ success: true, messages: [{ id: `wamid.${stamp}.${sent.length}` }] }), { status: 200 });
}) as typeof fetch;
type Turn = { text?: string; tools?: { name: string; input: Record<string, unknown> }[] };
const prompts: string[] = [];
const ai = (...turns: Turn[]) => { let i = 0; return (async (req: { messages: { role: string; content: unknown }[] }) => {
  const sys = String(req.messages[0]?.content ?? "");
  if (/^You match a customer's message|^A customer of a real estate company asked something/.test(sys)) return { choices: [{ finish_reason: "stop", message: { content: "" } }] };
  if (/^A property company asked a customer how their visit/.test(sys)) return { choices: [{ finish_reason: "stop", message: { content: visitSaid } }] };
  prompts.push(sys);
  const t = turns[Math.min(i++, turns.length - 1)], calls = (t.tools ?? []).map((x, n) => ({ id: `c${i}${n}`, type: "function", function: { name: x.name, arguments: JSON.stringify(x.input) } }));
  return { choices: [{ finish_reason: calls.length ? "tool_calls" : "stop", message: { content: t.text ?? null, ...(calls.length ? { tool_calls: calls } : {}) } }] };
}) as never; };
let visitSaid = "{}", n = 0;
const people = new Set<number>();
const says = async (phone: string, text: string, name = NAME) => {
  const r = await handleWebhook({ entry: [{ changes: [{ field: "messages", value: { contacts: [{ wa_id: phone.slice(1), profile: { name } }], messages: [{ from: phone.slice(1), id: `wamid.in.${stamp}.${++n}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }] } }] }] });
  const m = r.inbound[0] ?? r.admin[0]; people.add(m.contactId); return m;
};
const chat = async (phone: string, text: string, ...turns: Turn[]) => { const m = await says(phone, text), out = await agentReply(m.contactId, m.messageId, { waitMs: 0, chat: ai(...turns) }); return { ...out, t: out.text ?? "", id: m.contactId }; };
const [admin] = await db.insert(contacts).values({ name: NAME, phone: `+968711${seq}` }).returning();
people.add(admin.id);
type Out = Record<string, unknown> & { ok?: boolean; error?: string };
const order = (said: string, name: string, input: Record<string, unknown>) => asActor({ via: "whatsapp", name: NAME, said }, () => runAdminTool(name, input, { contactId: admin.id, lang: "ar", said })) as Promise<Out>;

const had = await db.select().from(settings);
const setTo = async (values: Record<string, unknown>) => { for (const [key, value] of Object.entries(values)) await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } }); };
const [where] = await db.insert(areas).values({ slug: `in-${stamp.toLowerCase()}`, nameAr: "وادي النور", nameEn: "Wadi Noor", lat: 23.6, lng: 58.4 }).returning();
const [p, v] = await db.insert(properties).values([
  { code, kind: "Apartment", purpose: "rent" as const, status: "available" as const, public: true, verified: true, rentPrice: 200, bedrooms: 2, bathrooms: 2, sizeSqm: 85, areaId: where.id, descriptionAr: "شقة هادية للعوائل\nالمميزات:\n• مصعد\n• مواقف", descriptionEn: "A quiet flat for families" },
  { code: villa, kind: "Villa", purpose: "sale" as const, status: "available" as const, public: true, verified: true, salePrice: 220000, bedrooms: 5, sizeSqm: 400, areaId: where.id, descriptionAr: "فيلا في مجمع", descriptionEn: "A villa in a compound" }]).returning();
const row = async (id = p.id) => (await db.select().from(properties).where(eq(properties.id, id)))[0];
const card = async (lang: "ar" | "en" = "ar", c = code) => (await catalogFor("ar", 500)).card(c, lang) ?? "";
try {
  await saveIntegration("whatsapp", { token: "EAAfake", phoneNumberId: "123", appSecret: "s" }, [], true);
  await saveIntegration("openrouter", { apiKey: "sk-or-fake", model: "fake/model" }, [], true);
  await setTo({ waBotEnabled: true, waBotMode: "auto", waBotHours: "always", waBotDailyCap: 400, waAgentV2: true, waBotDelay: 0, waBotAdminRules: "", instagramUrl: "https://www.instagram.com/aqar.test" });

  // ---- 1. Viewing times of each property
  const general = await viewingRules();
  let r = await order("مواعيد المعاينة من الأحد إلى الخميس من الساعة 4 العصر، ويأكد العميل قبل ساعتين", "edit_listing", { code, viewing_days: [0, 1, 2, 3, 4], viewing_from: 16, viewing_note_ar: "يأكد العميل قبل ساعتين" });
  let now = await row();
  check("admin sets a property's own days and hour by WhatsApp", !!r.ok && now.viewingDays === "0,1,2,3,4" && now.viewingStart === 16 && now.viewingNoteAr.includes("ساعتين"), [r, now.viewingDays, now.viewingStart]);
  check("the hours are the property's own, the rest is general", rulesFor(general, now).start === 16 && rulesFor(general, now).end === general.end && rulesFor(general, null).start === general.start);
  const slots = await freeSlots({ agentId: null, propertyId: p.id, rules: rulesFor(general, now) }) as unknown[], flat = JSON.stringify(slots).match(/\d{4}-\d\d-\d\dT[\d:.]+Z/g) ?? [];
  check("free times: none before 4 pm, none on Friday or Saturday", flat.length > 0 && flat.every((x) => { const d = new Date(new Date(x).getTime() + 4 * 3_600_000); return d.getUTCHours() >= 16 && d.getUTCDay() <= 4; }), flat.slice(0, 6));
  check("in the customer's message at once, never on the website", /من الأحد إلى الخميس، من 4 العصر/.test(await card()) && (await card()).includes("ساعتين") && !JSON.stringify(await getProperty("ar", code)).includes("ساعتين"), await card());
  r = await order("خليها من 9", "edit_listing", { code, viewing_from: 8 });
  check("an hour the admin did not say is not saved", !!r.error && (await row()).viewingStart === 16, r);
  r = await order("فيلا القرم بموعد ينسقه فريق عقار", "edit_listing", { code: villa, viewing_by_team: true });
  check("viewings arranged by the team: said so in the message", !!r.ok && /ينسقه لك فريق عقار/.test(await card("ar", villa)), [r, await card("ar", villa)]);
  check("undo gives it back", !!(await order("تراجع", "undo_plan_change", {})).ok && !(await row(v.id)).viewingByTeam);
  await order("فيلا القرم بموعد ينسقه فريق عقار", "edit_listing", { code: villa, viewing_by_team: true });
  check("days in words", daysSay([0, 1, 2, 3, 4], "ar") === "من الأحد إلى الخميس" && daysSay([6, 0, 1], "en") === "Saturday to Monday" && daysSay([0, 1, 2, 3, 4, 5, 6], "ar") === "كل أيام الأسبوع" && daysSay([1, 5], "en") === "Monday and Friday" && hourSay(16, "ar") === "4 العصر" && hourSay(9, "en") === "9 am", [daysSay([6, 0, 1], "en"), hourSay(16, "ar")]);

  // ---- 2 and 3. Links and the map
  const reel = "https://www.instagram.com/reel/In1/", post = "https://www.instagram.com/p/In2/";
  r = await order(`هذي روابط الشقة ${reel} و ${post}`, "edit_listing", { code, add_videos: [reel, post] });
  now = await row();
  check("a reel goes to the video links, a post to the photo links", !!r.ok && now.mediaLinks.includes(reel) && now.photoLinks.includes(post) && !now.mediaLinks.includes("/p/"), [r, now.mediaLinks, now.photoLinks]);
  let full = await card();
  check("photo and video links each under their own heading", full.indexOf("روابط الصور") > 0 && full.indexOf("روابط الفيديو") > full.indexOf("روابط الصور") && full.indexOf(post) < full.indexOf(reel) && full.indexOf(post) > full.indexOf("روابط الصور"), full);
  await db.update(properties).set({ mapUrl: "https://maps.app.goo.gl/Abc123" }).where(eq(properties.id, p.id));
  check("a map link without an exact point is what customers get", mapLink(await row()) === "https://maps.app.goo.gl/Abc123" && (await card()).includes("https://maps.app.goo.gl/Abc123"));
  await db.update(properties).set({ lat: 23.6, lng: 58.4, showExactLocation: true }).where(eq(properties.id, p.id));
  check("an exact point shown on the site is the map link", /google\.com\/maps\?q=23\.6,58\.4/.test(await card()));

  // ---- 4. Contract and payment
  full = await card();
  check("the usual terms: 12 months, one month in advance, cheques", /12 شهر/.test(full) && /إيجار أول شهر/.test(full) && /بشيكات/.test(full), full);
  r = await order("العقد 6 شهور ومقدم شهرين والباقي تحويل، والصيانة على المالك", "edit_listing", { code, contract_months: 6, advance_months: 2, rest_payment: "transfer", terms_ar: "الصيانة على المالك" });
  full = await card();
  check("the property's own terms, changed by WhatsApp, are in the next message", !!r.ok && /6 (?:شهور|أشهر)/.test(full) && /شهرين/.test(full) && /تحويل/.test(full) && full.includes("الصيانة على المالك") && !/12 شهر/.test(full), [r, full]);
  check("... and on its page", /الصيانة على المالك/.test(JSON.stringify(await getProperty("ar", code))));
  check("no rental terms on a sale", !/شيكات|مقدم/.test(await card("ar", villa)));
  const en = await card("en");
  check("the same message in English, with no Arabic where English is given", /Price: OMR 200 a month/.test(en) && /Viewings:/.test(en) && /in Wadi Noor/.test(en) && /Location: on the map\nhttps:/.test(en), en);
  check("fits one WhatsApp message however long the description", fullMessage({ ...(await row()), descriptionAr: "المميزات:\n" + Array.from({ length: 300 }, (_, i) => `• ميزة طويلة جداً رقم ${i} في هذي الشقة`).join("\n") }, { area: where, photos: 3 }, DEFAULT_RULES, "ar").length < 3_600);

  // ---- One complete message in the chat
  const url = `http://localhost:3000/ar/properties/${code}`, ph = `+968712${seq}`;
  const a = await chat(ph, "السلام عليكم، ابا تفاصيل شقة وادي النور", { text: `وعليكم السلام، حيّاك الله! الشقة متوفرة وتناسب العوائل.\n${url}` });
  check("asked about a property: everything in one message, with the warm words above it", a.t.startsWith("وعليكم السلام") && ["💰 السعر: 200", "📐", "📝", "🗓️", "📍", post, reel, url].every((x) => a.t.includes(x)) && sent.filter((s) => s.to.endsWith(ph.slice(1))).length === 1 && sent.every((s) => s.type !== "image"), a.t);
  const b = await chat(ph, "فيها مصعد؟", { text: `إيوه، فيها مصعد.\n${url}` });
  check("the next question gets its answer, not the whole message again", /مصعد/.test(b.t) && !/🏡/.test(b.t), b.t);
  check("the AI reads that it was sent, not its words", shortCards(a.t).includes(`everything about ${code}`) && !shortCards(a.t).includes("💰"));
  const c = await chat(ph, "ارسل لي كل التفاصيل في رسالة وحدة عشان أحولها لصاحبي", { text: "أكيد، كل التفاصيل فوق في الرسالة." });
  check("asked for it in one message to pass on: it is sent again, never 'it is above'", /🏡/.test(c.t) && !/فوق/.test(c.t.split("🏡")[0]), c.t);
  const ours = [code, villa];
  check("two listings named: a list to choose from, no complete message", cardFor({ asks: "ايش عندكم؟", reply: `${code}\n${villa}`, ours, sent: new Set() }) === null);
  check("their own property, a chat about nothing, a viewing alone: none", ["ابا اسوق شقتي", "بس اسولف معك", "ابا موعد معاينة"].every((asks) => cardFor({ asks, reply: "تمام", ours, sent: new Set(), focus: code }) === null));
  check("sent before: not again unless they ask", cardFor({ asks: "كم سعرها؟", reply: code, ours, sent: cardsSent([a.t]) }) === null && asksAll("عطني كل المعلومات في رسالة واحدة") && cardFor({ asks: "عطني كل المعلومات في رسالة واحدة", reply: "تفضل", ours, sent: cardsSent([a.t]), focus: code }) === code);
  const tidy = withCard("الشقة في الموالح للعوائل بس.\nهلا والله، هذي شقة الموالح الجنوبية للإيجار، وهذا رابط الإعلان 👇\nhttps://x.y/ar/properties/AQ-1001\n\nإذا حاب ترتب معاينة أو عندك أي سؤال ثاني، خبرني.", `(للعوائل فقط)\n${full}`, "ابا تفاصيل الشقة اللي في الموالح", "ar").split("\n\n")[0];
  check("above it: our hello and one line, no link talk and no second offer", /^هلا والله، هذي شقة الموالح/.test(tidy) && !/رابط|خبرني|للعوائل بس/.test(tidy), tidy);
  const kept2 = withCard("Hi! Yes, it's still available. Here's the link: https://x.y\nLet me know if you'd like a viewing.", full, "is the flat available", "en").split("\n\n")[0];
  check("the direct answer beside a link stays", /Yes, it's still available/.test(kept2) && !/link|let me know/i.test(kept2), kept2);
  const there = (r: string, a: string, l: "ar" | "en" = "ar") => withCard(r, full, a, l).split("\n\n")[0];
  check("'is it available?' gets a plain yes, once, and not for a day or an hour", /Yes, it's available\./.test(there("Welcome to AQAR, happy to help 🙏", "Hi, is the shop available?", "en")) && /إي نعم، متوفر/.test(there("هلا والله!", "الشقة متوفرة؟")) && (there("إي متوفرة عندنا.", "الشقة متوفرة؟").match(/متوفر/g) ?? []).length === 1 && !/متوفر/.test(there("هلا والله!", "الشقة متاحة يوم الخميس الساعة 5؟")), there("Welcome to AQAR, happy to help 🙏", "Hi, is the shop available?", "en"));
  check("a half English word never goes out", polished("هذا تقرير شهر ديسمبر لفيلا بوشر:\n📊 تقرير\nما أقدر أرسله للمالك بنفسي، إنت تforwardه أو تضغط الزر.", "ar") === "هذا تقرير شهر ديسمبر لفيلا بوشر:\n📊 تقرير\nما أقدر أرسله للمالك بنفسي" && /الـWhatsApp/.test(polished("تواصل معنا على الـWhatsApp أو على AQAR في أي وقت", "ar")));
  check("what differs from what they asked is never left out", /ما عندنا شي بـ 5 غرف نوم/.test(withCard("ما عندنا شي بـ 5 غرف نوم، بس الأقرب:\n- غرفتين", full, "ابا شقة 5 غرف", "ar")));

  // ---- 5. Manner
  check("'مرحبا الساع', 'تامر على شي ثاني؟', 'إذا كنت جاد' and Arabic digits never go out", polished("مرحبا الساع! السعر ٢٠٠ ريال، إذا كنت جاد. تامر على شي ثاني؟", "ar") === "حيّاك الله! السعر 200 ريال،" || !/الساع|جاد|تامر|[٠-٩]/.test(polished("مرحبا الساع! السعر ٢٠٠ ريال، إذا كنت جاد. تامر على شي ثاني؟", "ar")), polished("مرحبا الساع! السعر ٢٠٠ ريال، إذا كنت جاد. تامر على شي ثاني؟", "ar"));
  check("the admin's words on manner are rules, whatever the wording", ["شوف أنا افضل طريقة التواصل فيها نوع من الود واللطافة", "ونكون راقين في التعامل", "خلي أسلوبك ودود لطيف وراقي في التعامل مع العملاء", "be more friendly with customers"].every((t) => teaches(t)) && !["ما أسلوب الدفع؟", "الشقة قريبة من البحر", "الغرفة نعم يصير للعوائل"].some((t) => teaches(t)));
  check("'how do you rate your reply?' never goes to the admin; one question is not sent twice", RATES_US.test("كيف تقيم ردك هذا") && sameQuestion("هل يوجد فيديو لشقة الموالح؟ العميل يقول الرابط ما يفتح", "العميل يقول إن الرابط ما فيه فيديو. هل يوجد فيديو للشقة؟") && !sameQuestion("هل يوجد فيديو للشقة؟", "هل يسمح بالحيوانات في الشقة؟"));

  // ---- 7. Nothing suitable
  const nx = await chat(`+968713${seq}`, "ابا فيلا للإيجار في وادي النور بحدود 300 ريال", { text: "السموحة منك، ما عندنا فيلا للإيجار في وادي النور الحين." });
  const [kept] = await db.select().from(requests).where(eq(requests.contactId, nx.id));
  check("nothing fits: the search is saved, the customer told we go on looking, our accounts shown", kept?.propertyType === "Villa" && kept.budgetMax === 300 && kept.areaIds.includes(where.id) && !/🏡|أقرب شي لميزانيتك/.test(nx.t) && /بنستمر نبحث لك/.test(nx.t) && nx.t.includes("instagram.com/aqar.test"), [nx.t, kept]);
  const nx2 = await chat(`+968713${seq}`, "وفي وادي النور فيلا بحدود 350؟", { text: "السموحة منك، ما عندنا الحين." });
  check("... said once, and one request", !nx2.t.includes("instagram.com/aqar.test") && (await db.select().from(requests).where(eq(requests.contactId, nx.id))).length === 1, nx2.t);

  // ---- 6. After a visit
  const noon = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), 8)), guest = `+968714${seq}`, g = await says(guest, "هلا", "خميس العامري");
  const [visit] = await db.insert(activities).values({ type: "viewing", contactId: g.contactId, propertyId: p.id, dueAt: new Date(noon.getTime() - 5 * 3_600_000), body: "test" }).returning();
  await db.update(waMessages).set({ createdAt: new Date(Math.min(Date.now(), noon.getTime()) - 86_400_000 / 2) }).where(eq(waMessages.contactId, g.contactId));
  const asked: string[] = [], send = async (id: number, _ph: string, text: string) => { if (id === g.contactId) { asked.push(text); await db.insert(waMessages).values({ contactId: id, direction: "out", phone: guest, body: text, status: "sent", bot: true }); } return true; };
  await askAfterViewings(noon, send); await askAfterViewings(noon, send);
  check("asked once after the visit, by name of the property", asked.length === 1 && /الشقة في وادي النور/.test(asked[0]) && /عجب/.test(asked[0]), asked);
  check("... saying which visit it was, and not as if we knew they went", /موعد معاينة .* اليوم الساعة 7:00/.test(asked[0]) && /ما قدرت تزورها/.test(asked[0]), asked);
  // The user's own case, 26 December: pair visits, the later one of a villa, while the chat went on about the flat.
  const [villaRow] = await db.select().from(properties).where(eq(properties.code, villa)), pair = await says(`+968729${seq}`, "هلا", "سالم"), heard: string[] = [];
  const old = new Date(noon.getTime() - 2 * 86_400_000), [flatVisit] = await db.insert(activities).values([{ type: "viewing", contactId: pair.contactId, propertyId: p.id, dueAt: old, body: "test" }, { type: "viewing", contactId: pair.contactId, propertyId: villaRow.id, dueAt: new Date(noon.getTime() - 7 * 3_600_000), body: "test" }] as never).returning();
  await db.insert(waMessages).values([`تم تسجيل موعد معاينة الفيلا\nhttp://a/ar/properties/${villa}`, `🏡 شقة (${code})\nhttp://a/ar/properties/${code}`, "رأيي بصراحة: شقة حلوة"].map((body) => ({ contactId: pair.contactId, direction: "out", phone: `+968729${seq}`, body, status: "sent", bot: true })) as never);
  await db.update(waMessages).set({ createdAt: new Date(Math.min(Date.now(), noon.getTime()) - 86_400_000 / 2) }).where(eq(waMessages.contactId, pair.contactId));
  const hear = async (id: number, _ph: string, text: string) => { if (id === pair.contactId) heard.push(text); return true; }, later = (h: number) => askAfterViewings(new Date(noon.getTime() + h * 3_600_000), hear);
  await later(0); await later(2); await later(24);
  check("two visits: asked about the place they last talked of, by its day", heard.length === 1 && /الشقة في وادي النور يوم /.test(heard[0]), heard);
  await db.update(viewingFeedback).set({ answeredAt: noon }).where(eq(viewingFeedback.activityId, flatVisit.id));
  await later(2); const soon = heard.length; await later(25);
  check("... the other one only after they answered, and another day", soon === 1 && heard.length === 2 && /الفيلا/.test(heard[1]) && /أمس/.test(heard[1]), heard);
  visitSaid = JSON.stringify({ about: true, went: true, liked: "no", reasons: "الغرف صغيرة على خميس", notes: "المواقف زحمة", improve: "صبغ جديد", wants: "غرف أوسع" });
  const said = await chat(guest, "الصراحة الغرف صغيرة والمواقف زحمة، ابا غرف أوسع", { text: "مشكور على صراحتك، نقدرها كثير 🙏 بدور لك على غرف أوسع." });
  const [f] = await db.select().from(viewingFeedback).where(eq(viewingFeedback.activityId, visit.id)), [bot] = await db.select().from(waBot).where(eq(waBot.contactId, g.contactId)), [after] = await db.select().from(activities).where(eq(activities.id, visit.id));
  check("their answer is saved with the visit, on the calendar, and in their taste", f.liked === "no" && f.notes.includes("زحمة") && f.wants.includes("أوسع") && after.result === "wants_alternatives" && !!bot?.preferences.taste?.some((x) => x.includes("أوسع")), [f, after.result, bot?.preferences, said.t, said.status, said.reason]);
  check("the agent thanks them (no complete message of the place they turned down)", /مشكور/.test(said.t) && !/🏡/.test(said.t), said.t);
  const report = reportText((await ownerReport(p.id))!, "ar");
  check("in the owner's monthly report, without the visitor's name or number", /المواقف زحمة/.test(report) && /صبغ جديد/.test(report) && !/خميس|العامري|714/.test(report.replace(/http\S+/g, "")) && /معاينات تمت: \d/.test(report), report);
  check("names and numbers are taken out", nameless("خميس قال اتصلوا على 91234567", "خميس العامري") === "… قال اتصلوا على …");
  check("the admin gets the report on WhatsApp", String((await order("عطني تقرير المالك", "owner_report", { code })).report ?? "").includes("المواقف زحمة"));
  const owner = `+968715${seq}`; await db.update(properties).set({ ownerPhone: owner }).where(eq(properties.id, p.id));
  void ownerDashboard;

  // ---- The admin's chat: what went wrong on 24 and 25 December
  await setTo({ waAdminPhone: admin.phone!, waAdminPhones: [admin.phone!] });
  const boss = async (text: string, ...turns: Turn[]) => { const m = await says(admin.phone!, text), out = await adminMessage(admin.id, m.messageId, null, { chat: ai(...turns) }); return String((out as { reply?: string }).reply ?? ""); };
  const cust = g.contactId, q = async (question: string, extra: object = {}) => (await db.insert(agentQuestions).values({ contactId: cust, question, summary: "", propertyCode: code, status: "open", ...extra } as never).returning())[0];
  await db.update(agentQuestions).set({ status: "answered" }).where(eq(agentQuestions.status, "open"));
  const q1 = await q("هل يوجد فيديو للشقة؟"), q2 = await q("هل فيها مسبح؟"), waiting = await boss("حلو معك استفسار آخر ؟", { text: "هلا، تفضل اسأل." });
  check("'do you have another question?': the count and one question, not 'go ahead, ask'", /باقي 2/.test(waiting) && waiting.includes(`#${q2.id}`) && !waiting.includes(`#${q1.id}`), waiting);
  const next = await boss("التالي", { text: "؟" });
  check("'next' gives the one after it", next.includes(`#${q1.id}`), next);
  check("... and only such words ask for them", asksWaiting("هل معك استفسار أنا ما رديت عليه ؟") && !asksWaiting("عندي استفسار عن الشقة") && !asksWaiting("خبر العميل ان عندنا شقة"));
  const answer = "الرابط الموجود على الإنستجرام فيه صور الشقة فقط وليس فيديو";
  await boss(answer, { tools: [{ name: "answer_question", input: { question_id: q1.id, answer } }] }, { text: `${answer}` }, { text: "تم. أرسل نفس الجواب للسؤال الثاني؟" });
  await db.insert(waMessages).values({ contactId: admin.id, direction: "out", phone: admin.phone!, status: "sent", bot: true, body: `أرسل هذا للعميل؟\n«${answer}» (#${q2.id})` });
  const yes = await boss("ايوا ارسل", { tools: [{ name: "answer_question", input: { question_id: q2.id, answer } }] }, { text: "تم، وصله الجواب مرة وحدة." });
  const states = await db.select().from(agentQuestions).where(inArray(agentQuestions.id, [q1.id, q2.id]));
  check("'yes, send' to a text we showed: sent, and one customer gets it once", states.every((x) => x.status === "sent") && sent.filter((s) => s.to.endsWith(guest.slice(1)) && s.text.includes("الإنستجرام")).length === 1, [yes, states.map((x) => [x.id, x.status, x.answer])]);
  const [k0] = await db.insert(agentKnowledge).values({ question: "كم مبلغ التأمين؟", answer: "مبلغ التأمين 180 ريال للجادين", scope: "property", propertyCode: code, active: true } as never).returning();
  await boss("بس ما تكتب له إذا كنت جاد عشان نكون لطيفين مع الشخص اللي يستفسر", { tools: [{ name: "save_answer", input: { code, question: "كم مبلغ التأمين؟", answer: "نعم، مبلغ التأمين 180", replaces: [k0.id] } }] }, { text: "تم، صار الجواب: نعم، مبلغ التأمين 180" });
  const nice = (await db.select().from(agentKnowledge).where(and(eq(agentKnowledge.propertyCode, code), eq(agentKnowledge.active, true)))).map((x) => x.answer);
  check("a kept answer said nicer: reworded without asking the admin to dictate it", nice.some((x) => x.includes("180") && !x.includes("للجادين")) && !nice.some((x) => x.includes("للجادين")), nice);
  await boss("اكتبها بأسلوب ألطف", { tools: [{ name: "save_answer", input: { code, question: "كم مبلغ التأمين؟", answer: "نعم، مبلغ التأمين 170", replaces: [] } }] }, { text: "ما تغير شي" });
  check("... but never with a number nobody said", !(await db.select().from(agentKnowledge).where(and(eq(agentKnowledge.propertyCode, code), eq(agentKnowledge.active, true)))).some((x) => x.answer.includes("170")));

  // Only the listing's own price (user, 26 December): another one said to one customer is never told to the next.
  const Q1 = [oneQuestion("حيّاك الله\n\nخبرني، تدور سكن أو محل تجاري؟ ولمن البيت؟"), oneQuestion("كم غرفة تبا بالضبط، ولكم شخص البيت؟"), oneQuestion("Rent or buy? And what is your budget? 🌷"), oneQuestion("أي وقت يناسبك؟ وإذا ما ناسبك شي خبرني."), oneQuestion("كم المبلغ اللي يريحك بالشهر؟ وأنا أرفعه للفريق.")];
  check("one question in a message", Q1[0].endsWith("تدور سكن أو محل تجاري؟") && Q1[1] === "كم غرفة تبا بالضبط؟" && Q1[2] === "Rent or buy?" && Q1[3].endsWith("خبرني.") && Q1[4].endsWith("للفريق."), Q1);
  const dear = (asks: string) => cardFor({ asks, reply: `x http://a/en/properties/${code}`, ours: [code], sent: new Set() });
  check("'a bit expensive' is not answered with the whole message", !dear("That's a bit expensive") && !dear("غالية علي شوي") && !!dear("كم سعرها يا غالي؟"), [dear("غالية علي شوي"), dear("كم سعرها يا غالي؟")]);
  const cardOf = `🏡 فيلا (${code})\n💰 السعر: 200 ر.ع\n📐 550 م² و6 دورات مياه\n🔗 رابط\nhttp://a/ar/properties/${code}`, sold = "الصراحة اختيار حلو: بيت على 550 م² و6 دورات مياه وبركة خاصة، يعني كل واحد يلقى له ركنه فيه ويرتاح";
  const why = withCard(`هلا والله وحيّاك الله. ${sold}. السعر 200 ر.ع.`, cardOf, "ابا فيلا للإيجار", "ar");
  check("why it is worth it stays above the message, the bare price does not", why.includes(sold) && !why.split("🏡")[0].includes("200"), why);
  check("another price is seen", [["نعم ممكن ننزل سعرها إلى 900 للجادين", 900], ["حاليًا نقدر نوفر لك الفيلا بسعر ٩٠٠ ريال شهريًا بدل السعر السابق 1,500 ريال.", 900], ["We can do 900 OMR a month", 900], ["السعر 1,500 ريال وغير قابل للتفاوض", null], ["مبلغ التأمين 300 ريال", null], ["المقدم شهرين يعني 3,000 ريال", null], ["المساحة 550 م² والإيجار 1500", null], ["العمولة 750 ريال", null], ["تواصل على 99535764", null]].every(([t, n]) => otherPrice(String(t), ["1500.000", null]) === n) && otherPrice("السعر 900 ريال", [null, null]) === null,
    [["نعم ممكن ننزل سعرها إلى 900 للجادين"], ["بسعر ٩٠٠ ريال"], ["المقدم شهرين يعني 3,000 ريال"]].map(([t]) => otherPrice(t, [1000])));
  const [k9] = await db.insert(agentKnowledge).values({ question: "هل السعر قابل للتفاوض؟", answer: "نعم ممكن ننزل سعرها إلى 180 للجادين", scope: "property", propertyCode: code, active: true } as never).returning();
  check("a kept answer with another price than the listing's is not used, and the admin sees why", !(await savedAnswers()).some((x) => x.id === k9.id) && /not_used/.test(JSON.stringify(((await order("وش الأجوبة المحفوظة", "saved_answers", { code })).answers as { id: number }[]).find((x) => x.id === k9.id))));
  await db.update(properties).set({ rentPrice: "180" } as never).where(eq(properties.id, p.id));
  check("... once the listing says so too, it is", (await savedAnswers()).some((x) => x.id === k9.id));
  await db.update(properties).set({ rentPrice: "200" } as never).where(eq(properties.id, p.id));
  await db.update(agentKnowledge).set({ active: false }).where(eq(agentKnowledge.id, k9.id));
  // "We can go down to…" is for the team: the CRM and the admins' WhatsApp, never a customer, never the website.
  const listing = async () => (await db.select().from(properties).where(eq(properties.id, p.id)))[0];
  let low = await order("احفظ جواب: نقدر ننزل السعر إلى 180", "save_answer", { code, question: "كم آخر سعر؟", answer: "نقدر ننزل السعر إلى 180 ريال", replaces: [] });
  check("an answer with a lower price: kept inside as the lowest, not as an answer", !!low.ok && Number((await listing()).lowestRent) === 180 && Number((await listing()).rentPrice) === 200 && !(await savedAnswers(true)).some((x) => x.question === "كم آخر سعر؟"), low);
  low = await order("السعر 230", "save_answer", { code, question: "كم السعر؟", answer: "السعر 230 ريال", replaces: [] });
  check("a higher price: refused, and the admin is asked about the listing's own", /200/.test(low.error ?? "") && /230/.test(low.error ?? "") && Number((await listing()).lowestRent) === 180, low);
  low = await order("الشقة ممكن ننزلها إلى 187 للجادين", "set_listing_price", { code, rent_price: 187 });
  check("'we may go down to' never changes the price on the website", !low.ok && Number((await listing()).rentPrice) === 200, low);
  low = await order("الشقة ممكن ننزلها إلى 187 للجادين", "edit_listing", { code, lowest_rent: 187 });
  check("... it is kept as the lowest", !!low.ok && Number((await listing()).lowestRent) === 187, low);
  check("... and an order on the price itself still changes it", !lowestTalk("غير سعر الشقة إلى 187") && !lowestTalk("نزل السعر إلى 187") && !lowestTalk("make it 187") && lowestTalk("we can go down to 187") && lowestTalk("أقل سعر 187"));
  check("the admin sees it when they ask about the listing", /"lowest_rent_internal":187/.test(JSON.stringify(await order("كم سعر الشقة؟", "our_listings", { code }))));
  low = await order("خبر العميل نقدر ننزل إلى 187", "message_customer", { customer: guest, text: "نقدر ننزلها لك إلى 187" });
  check("a message that tells a customer the internal price is asked about first", /internal lowest price/.test(low.error ?? ""), low);
  const q4 = await q("هل الإيجار ثابت؟"), told0 = sent.length;
  await boss(`#${q4.id} نعم ممكن ننزلها إلى 187 للجادين`, { text: "نعم، ممكن ننزلها لك إلى 187 ريال." });
  const toGuest = sent.slice(told0).filter((x) => x.to.endsWith(guest.slice(1))).map((x) => x.text).join("\n"), toBoss = sent.slice(told0).filter((x) => x.to.endsWith(admin.phone!.slice(1))).map((x) => x.text).join("\n");
  check("the customer who asked hears the listed price, the admin that 187 stays inside", /200/.test(toGuest) && !/187|للجادين/.test(toGuest) && /داخلي/.test(toBoss) && /187/.test(toBoss) && !(await savedAnswers(true)).some((x) => x.answer.includes("187")), [toGuest, toBoss]);
  const q5 = await q("العميل يعرض 190 للشهر، يناسبكم؟"), told1 = sent.length;
  await boss(`#${q5.id} نعم موافقين على 190`, { text: "أبشر، الفريق موافق على 190 ريال للشهر 🌷" });
  check("their own offer, accepted: they are told", sent.slice(told1).some((x) => x.to.endsWith(guest.slice(1)) && /190/.test(x.text)) && Number((await listing()).lowestRent) === 190, sent.slice(told1));
  await db.update(properties).set({ lowestRent: 187 }).where(eq(properties.id, p.id));
  prompts.length = 0;
  const curious = await chat(`+968716${seq}`, `كم آخر سعر للشقة ${code}؟`, { text: `الإيجار 200 ر.ع شهرياً ${code}` });
  check("never in what the customer's agent reads, says, or the website shows", prompts.length > 0 && ![...prompts, curious.t, JSON.stringify(await catalogFor("ar")), JSON.stringify(await getProperty("ar", code)), JSON.stringify(await getMapData("ar")), JSON.stringify(await ownerDashboard(cust).catch(() => ""))].some((x) => /(?<!\d)187(?!\d)/.test(String(x).replace(/https?:\S+/g, ""))), curious.t);
  await db.update(properties).set({ lowestRent: null }).where(eq(properties.id, p.id));
  const q3 = await q("متى مواعيد الزيارة؟", { status: "sent", answer: "يا خميس، المواعيد من الأحد إلى الخميس", replyText: "هلا خميس، المواعيد من الأحد إلى الخميس", answeredContactId: admin.id, answeredAt: new Date() });
  for (const body of [`✅ أرسلت الرد\n${KEPT_ASK} إذا ينطبق على كل العقارات، أو 3 إذا ما تباني أحفظه.`, "رقم العميل محفوظ عندنا."]) await db.insert(waMessages).values({ contactId: admin.id, direction: "out", phone: admin.phone!, status: "sent", bot: true, body });
  const two = await boss("2", { text: "ما فهمت" }), [all] = await db.select().from(agentKnowledge).where(eq(agentKnowledge.questionId, q3.id)).orderBy(desc(agentKnowledge.id));
  check("'2' counts a message later, and an answer kept for all names no customer", /لجميع/.test(two) && all?.scope === "all" && !/خميس[،,]|يا خميس|هلا خميس/.test(all.answer) && /المواعيد/.test(all.answer), [two, all?.answer]);
  const three = await boss("٣", { text: "ما فهمت" });
  check("'3' takes it out again", !(await db.select().from(agentKnowledge).where(and(eq(agentKnowledge.questionId, q3.id), eq(agentKnowledge.active, true)))).length, three);
  void adminAssistant;
} finally {
  globalThis.fetch = realFetch;
  const ids = [...people];
  const qs = (await db.select({ id: agentQuestions.id }).from(agentQuestions).where(inArray(agentQuestions.contactId, ids))).map((x) => x.id);
  if (qs.length) await db.delete(agentKnowledge).where(inArray(agentKnowledge.questionId, qs));
  await db.delete(agentKnowledge).where(inArray(agentKnowledge.propertyCode, [code, villa]));
  await db.delete(viewingFeedback).where(inArray(viewingFeedback.contactId, ids));
  await db.delete(outbox).where(inArray(outbox.contactId, ids));
  await db.delete(notifications).where(inArray(notifications.href, ids.map((id) => `/admin/whatsapp/${id}`)));
  await db.delete(agentQuestions).where(inArray(agentQuestions.contactId, ids));
  await db.delete(activities).where(inArray(activities.contactId, ids));
  await db.delete(requests).where(inArray(requests.contactId, ids));
  await db.delete(waBot).where(inArray(waBot.contactId, ids));
  await db.delete(waMessages).where(inArray(waMessages.contactId, ids));
  await db.delete(contacts).where(inArray(contacts.id, ids));
  await db.delete(images).where(inArray(images.ownerId, [p.id, v.id]));
  await db.delete(properties).where(inArray(properties.id, [p.id, v.id]));
  await db.delete(areas).where(like(areas.slug, `in-${stamp.toLowerCase()}`));
  await db.delete(auditLog).where(eq(auditLog.byName, NAME));
  await db.delete(chatUsage).where(eq(chatUsage.key, "wa_bot"));
  await removeIntegration("whatsapp").catch(() => null); await removeIntegration("openrouter").catch(() => null);
  for (const x of had) await setTo({ [x.key]: x.value });
  const fresh = (await db.select({ key: settings.key }).from(settings)).map((x) => x.key).filter((k) => !had.some((h) => h.key === k));
  if (fresh.length) await db.delete(settings).where(inArray(settings.key, fresh));
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
void viewingSay;
