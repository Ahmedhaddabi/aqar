// The client's second feedback (26 December 2026, points 8 to 18) and what the V5 brief still missed, one check or more for each. The pretend AI answers
// wrongly on purpose. TEST database only. npm run test:feedback
import "./test-guard.mts";

import { and, desc, eq, inArray, like } from "drizzle-orm";

import { db } from "@/db";
import { activities, agentKnowledge, agentQuestions, areas, auditLog, chatUsage, contacts, images, notifications, outbox, properties, requests, settings, viewingFeedback, waBot, waMessages } from "@/db/schema";
import { asActor } from "@/lib/actor";
import { listProperties as crmProperties } from "@/admin/listings";
import { findAreas } from "@/components/forms/Place";
import { asksAreas, listedAreas } from "@/lib/listing-area";
import { FURNISHING, furnishingName, furnishingOf } from "@/lib/furnishing";
import { saveIntegration, removeIntegration } from "@/lib/integrations";
import { hourSay, openHours, rulesFor } from "@/lib/listing-message";
import { linkList } from "@/lib/listing-message";
import { pointFromMapLink, pointOfCode } from "@/lib/map-link";
import { changeOffer } from "@/lib/offers";
import { getMapData, getProperty, listProperties } from "@/lib/public-data";
import { TIMING } from "@/lib/timing";
import { remindCalls } from "@/lib/viewing-calls";
import { freeSlots, viewingRules } from "@/lib/viewings";
import { runAdminTool } from "@/lib/wa-admin";
import { agentReply, catalogFor, withoutHours } from "@/lib/wa-agent";
import { bargains } from "@/lib/wa-bargain";
import { handleWebhook } from "@/lib/whatsapp";

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok ? ` — ${JSON.stringify(detail)?.slice(0, 1200)}` : ""}`); if (!ok) failures++; };
const stamp = Date.now().toString(36).toUpperCase(), code = `FB${stamp}-1`, villa = `FB${stamp}-2`, NAME = `Feedback ${stamp}`, seq = String(Date.now()).slice(-5);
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
  prompts.push(sys);
  const t = turns[Math.min(i++, turns.length - 1)], calls = (t.tools ?? []).map((x, n) => ({ id: `c${i}${n}`, type: "function", function: { name: x.name, arguments: JSON.stringify(x.input) } }));
  return { choices: [{ finish_reason: calls.length ? "tool_calls" : "stop", message: { content: t.text ?? null, ...(calls.length ? { tool_calls: calls } : {}) } }] };
}) as never; };
let n = 0;
const people = new Set<number>();
const says = async (phone: string, text: string, name = NAME) => {
  const r = await handleWebhook({ entry: [{ changes: [{ field: "messages", value: { contacts: [{ wa_id: phone.slice(1), profile: { name } }], messages: [{ from: phone.slice(1), id: `wamid.in.${stamp}.${++n}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }] } }] }] });
  const m = r.inbound[0] ?? r.admin[0]; people.add(m.contactId); return m;
};
const chat = async (phone: string, text: string, ...turns: Turn[]) => { const m = await says(phone, text), out = await agentReply(m.contactId, m.messageId, { waitMs: 0, chat: ai(...turns) }); return { ...out, t: out.text ?? "", id: m.contactId }; };
const [admin] = await db.insert(contacts).values({ name: NAME, phone: `+968712${seq}` }).returning();
people.add(admin.id);
type Out = Record<string, unknown> & { ok?: boolean; error?: string };
const order = (said: string, name: string, input: Record<string, unknown>) => asActor({ via: "whatsapp", name: NAME, said }, () => runAdminTool(name, input, { contactId: admin.id, lang: "ar", said })) as Promise<Out>;

const had = await db.select().from(settings);
const setTo = async (values: Record<string, unknown>) => { for (const [key, value] of Object.entries(values)) await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } }); };
const [where] = await db.insert(areas).values({ slug: `fb-${stamp.toLowerCase()}`, nameAr: "وادي النور", nameEn: "Wadi Noor", lat: 23.6, lng: 58.4 }).returning();
const [p, v] = await db.insert(properties).values([
  { code, kind: "Apartment", purpose: "rent" as const, status: "available" as const, public: true, verified: true, rentPrice: 200, bedrooms: 2, bathrooms: 2, sizeSqm: 85, areaId: where.id, furnished: "Semi-furnished", descriptionAr: "شقة للإيجار في وادي النور، غرفتين نوم، شبه مؤثثة، السعر 200 ر.ع شهرياً\nشقة هادية للعوائل\nالمميزات:\n• المساحة 85 م²\n• مصعد\n• مواقف\n• مصعد", descriptionEn: "A quiet flat for families" },
  { code: villa, kind: "Villa", purpose: "sale" as const, status: "available" as const, public: true, verified: true, salePrice: 220000, bedrooms: 5, sizeSqm: 400, areaId: where.id, descriptionAr: "فيلا في مجمع", descriptionEn: "A villa in a compound" }]).returning();
const row = async (id = p.id) => (await db.select().from(properties).where(eq(properties.id, id)))[0];
const card = async (lang: "ar" | "en" = "ar", c = code) => (await catalogFor("ar", 500)).card(c, lang) ?? "";
try {
  await saveIntegration("whatsapp", { token: "EAAfake", phoneNumberId: "123", appSecret: "s" }, [], true);
  await saveIntegration("openrouter", { apiKey: "sk-or-fake", model: "fake/model" }, [], true);
  await setTo({ waBotEnabled: true, waBotMode: "auto", waBotHours: "always", waBotDailyCap: 400, waAgentV2: true, waBotDelay: 0, waBotAdminRules: "", instagramUrl: "https://www.instagram.com/aqar.test" });

  const site = async (c = code) => JSON.stringify([await getProperty("ar", c), await getProperty("en", c), (await listProperties("ar")).filter((x) => x.code === c), (await getMapData("en")).properties?.filter((x) => x.code === c)]);
  const set = (x: Partial<typeof properties.$inferInsert>, id = p.id) => db.update(properties).set(x).where(eq(properties.id, id));
  const paused = async (id: number) => (await db.select().from(waBot).where(eq(waBot.contactId, id)))[0]?.paused ?? false;
  const link = (c = code) => `http://localhost:3000/ar/properties/${c}`;

  // ---- 8. Negotiable or fixed
  const asks = ["ممكن تنزلون السعر شوي؟", "كم آخر سعر؟", "تقبلون ب 180؟", "فيه خصم؟", "is the price negotiable?", "can you do 180?"], not = ["كم سعرها؟", "متى تنزل الأسعار؟", "عندكم شي أرخص؟", "أبا شقة بـ 180", "متى أقدر أشوفها؟", "send me the photos"];
  check("8. asking for a lower price is understood, other questions are not taken for it", asks.every((t) => bargains(t, 200)) && !not.some((t) => bargains(t, 200)), [asks.filter((t) => !bargains(t, 200)), not.filter((t) => bargains(t, 200))]);
  await set({ negotiable: false, lowestRent: 170 });
  const A = `+968713${seq}`; await chat(A, `السلام عليكم، ابا تفاصيل ${code}`, { text: `هلا والله\n${link()}` });
  let c1 = await chat(A, "ممكن تنزلون السعر شوي؟", { text: "أكيد، بنزلها لك إلى 170 ريال." });
  check("8. fixed: said kindly, no discount, no hand-over", /ثابت/.test(c1.t) && !/170/.test(c1.t) && !(await paused(c1.id)), c1.t);
  check("8. thousands are understood: 200 ألف, 200k, and 'بـ 200' for a villa at 220,000", ["طيب تقبلون بـ 200 ألف؟", "تقبلون بـ 200؟", "would you accept 200k?"].every((t) => bargains(t, 220000)?.offer === 200000) && !bargains("ابا فيلا بـ 200 ألف", 220000));
  c1 = await chat(A, "طيب تقبلون بـ 180؟", { text: "تمام 180 ريال." });
  check("8. fixed, asked again with an amount: still fixed, in other words", /ثابت|ما أقدر/.test(c1.t) && !/180|170/.test(c1.t) && !(await paused(c1.id)), c1.t);
  await set({ negotiable: true });
  const B = `+968714${seq}`; await chat(B, `ابا تفاصيل ${code}`, { text: `هلا والله\n${link()}` });
  const c2 = await chat(B, "تقبلون بـ 180 ريال؟", { text: "تمام، 180 ريال مناسب." });
  check("8. negotiable: the chat goes to the team with the offer, the agent agrees to nothing", /الإدارة/.test(c2.t) && !/مناسب|170/.test(c2.t) && (await paused(c2.id)) && (await db.select().from(agentQuestions).where(eq(agentQuestions.contactId, c2.id))).some((q) => /180/.test(`${q.question} ${q.summary}`)), c2.t);
  let r = await order(`سعر ${code} ثابت غير قابل للتفاوض`, "edit_listing", { code, negotiable: false });
  check("8. the admin changes it by WhatsApp", !!r.ok && (await row()).negotiable === false, r);

  // ---- 9. Digits
  check("9. a message to a customer has only 0-9", !/[٠-٩]/.test((await chat(A, "كم مساحتها؟", { text: "المساحة ٨٥ متر مربع." })).t));

  // ---- 10. Rent and sale in the CRM's list, together with the search and the area
  const codes = async (q?: string, a?: number, o?: "rent" | "sale") => (await crmProperties(q, a, o)).map((x) => x.property.code).filter((x) => x.startsWith(`FB${stamp}`)).sort().join();
  check("10. for rent, for sale, and both with area and search", (await codes(undefined, where.id, "rent")) === code && (await codes(undefined, where.id, "sale")) === villa && (await codes(`FB${stamp}`, where.id)) === [code, villa].join() && (await codes(villa, where.id, "rent")) === "", [await codes(undefined, where.id, "rent"), await codes(`FB${stamp}`, where.id)]);

  // ---- 11. The short link of a phone (with what the phone adds to it), a place shared by its name, and pages that are not Google's
  const web = (pages: Record<string, [number, string]>) => (async (u: string) => { const [status, x] = pages[u] ?? [404, ""]; return new Response(status < 400 && status >= 300 ? null : x, { status, headers: status < 400 && status >= 300 ? { location: x } : {} }); }) as never;
  const short = "https://maps.app.goo.gl/Abc123?g_st=ic", place = "https://www.google.com/maps/place/Villa+Test/data=!4m2!3m1!1s0x3e8dffff:0x1a2b?utm_source=mstt_1";
  const viaName = await pointFromMapLink(short, web({ [short]: [302, place], [place]: [200, 'x;window.APP_INITIALIZATION_STATE=[[[3500.1,58.4471,23.5921],[0,0,0]'] }));
  const straight = await pointFromMapLink(short, web({ [short]: [302, "https://www.google.com/maps/search/23.5921,+58.4471?entry=tts"] }));
  const away = await pointFromMapLink(short, web({ [short]: [302, "https://evil.example/maps"] }));
  check("11. the short link gives the point, by numbers or by a place's name; nothing but Google is opened", "point" in viaName && viaName.point.join() === "23.5921,58.4471" && "point" in straight && straight.point.join() === "23.5921,58.4471" && "error" in away, [viaName, straight, away]);

  const ios = "https://maps.google.com/?q=Villa+Test,+HCRX%2B57+Muscat&ftid=0x3e8dffff:0x1a2b&entry=gps", noCode = "https://maps.google.com/?q=Villa+Test&ftid=0x3e8dffff:0x1a2b&entry=gps", byNo = "https://www.google.com/maps?cid=6699";
  const coded = await pointFromMapLink(short, web({ [short]: [302, ios] })), numbered = await pointFromMapLink(short, web({ [short]: [302, noCode], [noCode]: [200, "<title>Google Maps</title>"], [byNo]: [200, "x;window.APP_INITIALIZATION_STATE=[[[3500.1,58.4471,23.5921],[0,0,0]"] }));
  check("11. a link from an iPhone: by the code in its address, or by Google's number of the place", "point" in coded && Math.abs(coded.point[0] - 23.5904) < 0.001 && Math.abs(coded.point[1] - 58.4481) < 0.001 && "point" in numbered && numbered.point.join() === "23.5921,58.4471", [coded, numbered]);
  // (As the client's own link answers: neither page knows the place, and the small map writes only where it looks from.)
  const small = "https://www.google.com/maps?output=embed&q=Villa+Test&ftid=0x3e8dffff%3A0x1a2b", over = (m: string) => web({ [short]: [302, noCode], [noCode]: [200, "[[[40.4,-82.66950505,24.053043053]"], [small]: [200, `initEmbed([[[${m},58.4471,23.5921],[0,0,0],[1024,768],13.10000038146973]`], [byNo]: [200, "<title>Google Maps</title>"] });
  const street = await pointFromMapLink(short, over("56.041436038207")), town = await pointFromMapLink(short, over("48211.5"));
  check("11. the small map: close above one street is the place, a whole town is not", "point" in street && street.point.join() === "23.5921,58.4471" && "error" in town, [street, town]);
  const full = pointOfCode("7HQQCRX+57"), eiffel = pointOfCode("8FW4V75V+8Q");
  check("11. (a full code too)", !full && !!eiffel && Math.abs(eiffel[0] - 48.8584) < 0.0005 && Math.abs(eiffel[1] - 2.2945) < 0.0005, eiffel);

  // ---- 12. Several video links, each on its own
  await set({ mediaLinks: "https://www.instagram.com/reel/One1/\nhttps://youtu.be/Two22222222" });
  const media = linkList((await row()).mediaLinks), withLinks = await card();
  check("12. two video links stay two, each on its own line of the message", media.length === 2 && media.every((x) => withLinks.split("\n").includes(x)), [media, withLinks]);

  // ---- 13. Three kinds of furnishing
  check("13. furnished, semi-furnished and unfurnished, as people write them", FURNISHING.length === 3 && furnishingOf("شبه مؤثثة") === "Semi-furnished" && furnishingOf("نص مفروشة") === "Semi-furnished" && furnishingOf("غير مؤثثة") === "Unfurnished" && furnishingOf("مفروشة بالكامل") === "Furnished" && furnishingName("Semi-furnished", "ar", true) === "شبه مؤثثة");
  await set({ negotiable: null });
  const semi = await chat(`+968715${seq}`, "ابا شقة مؤثثة للإيجار في وادي النور", { text: `عندنا شقة مؤثثة بـ 200 ريال ${link()}` });
  check("13. semi-furnished is never sold as furnished", /شبه مؤثث/.test(semi.t), semi.t);

  // ---- 14. Rent and sale keep their own price, text, terms and notes
  await set({ internalNote: "ملاحظة سرية للإيجار", termsAr: "شرط الإيجار", lowestRent: 170 });
  const had1 = await row(), sold = { ...had1, ...changeOffer(had1, "sale"), purpose: "sale" as const }, back = { ...sold, ...changeOffer(sold, "rent"), purpose: "rent" as const };
  check("14. turned to sale: nothing of the rent stays on it", !sold.descriptionAr && !sold.termsAr && !sold.internalNote && sold.rentPrice == null && sold.lowestRent == null && sold.negotiable == null, sold);
  check("14. turned back: the rent's price, text, terms and notes are there again", back.rentPrice === 200 && back.descriptionAr === had1.descriptionAr && back.termsAr === "شرط الإيجار" && back.internalNote === had1.internalNote && back.lowestRent === 170);

  // ---- 17. Breaks inside the viewing hours
  r = await order(`معاينات ${code} من 9 الصبح إلى 9 المساء، واستراحة من 1 إلى 4 العصر ومن 7 إلى 8 المساء`, "edit_listing", { code, viewing_from: 9, viewing_to: 21, viewing_breaks: [{ from: 13, to: 16 }, { from: 19, to: 20 }] });
  const now = await row(), rules = rulesFor(await viewingRules(), now);
  check("17. two breaks, set by WhatsApp", !!r.ok && now.viewingBreaks === "13-16,19-20" && JSON.stringify(openHours(rules.start, rules.end, rules.breaks)) === "[[9,13],[16,19],[20,21]]", [r, now.viewingBreaks]);
  const times = (JSON.stringify(await freeSlots({ agentId: null, propertyId: p.id, rules })).match(/\d{4}-\d\d-\d\dT[\d:.]+Z/g) ?? []).map((t) => (new Date(t).getUTCHours() + 4) % 24);
  check("17. no time inside a break is offered or can be booked", times.length > 0 && !times.some((h) => (h >= 13 && h < 16) || h === 19 || h < 9 || h >= 21), [...new Set(times)]);
  const told = await card();
  check("17. customers read the open hours, not a word about a break", told.includes(`${hourSay(9, "ar")} إلى ${hourSay(13, "ar")}`) && told.includes(`${hourSay(16, "ar")} إلى ${hourSay(19, "ar")}`) && !/استراح|break/i.test(told), told);
  check("17. naming these hours in a reply is not taken for an invented time", !/\d/.test(withoutHours("المعاينات من 9 الصبح إلى 1 الظهر، ومن 4 العصر إلى 7 المساء", 8, 20, [[9, 13], [16, 19]])) && /5/.test(withoutHours("عندنا موعد الساعة 5 العصر", 8, 20, [[9, 13], [16, 19]])), withoutHours("المعاينات من 9 الصبح إلى 1 الظهر، ومن 4 العصر إلى 7 المساء", 8, 20, [[9, 13], [16, 19]]));

  // ---- 18. Nothing twice
  const once = (t: string, re: RegExp) => (t.match(re) ?? []).length;
  check("18. price, furnishing, rooms, size and a feature stand once in the complete message", [/200/g, /مؤثث/g, /غرفتين/g, /85/g, /مصعد/g].every((re) => once(told, re) === 1), [told, [/200/g, /مؤثث/g, /غرفتين/g, /85/g, /مصعد/g].map((re) => once(told, re))]);
  check("18. what only the description says stays", /هادية للعوائل/.test(told) && /مواقف/.test(told), told);
  const D = `+968716${seq}`, first = await chat(D, `كم سعر ${code}؟`, { text: `هلا والله، الشقة بـ 200 ريال شهرياً وشبه مؤثثة وفيها مصعد.\n${link()}` });
  check("18. nor above it, whatever the AI wrote", once(first.t, /200/g) === 1 && once(first.t, /مؤثث/g) === 1 && once(first.t, /مصعد/g) === 1, first.t);
  const next = await chat(D, "فيها مواقف؟", { text: `نعم، فيها مواقف.\nالسعر: 200 ر.ع شهرياً، غرفتين نوم، شبه مؤثثة، المساحة 85 م².\n${link()}` });
  check("18. a question after it gets its answer, not everything again", /نعم/.test(next.t) && /مواقف/.test(next.t) && !/غرفتين|85/.test(next.t), next.t);

  // ---- What the listing says is answered from it, never sent to the team (seen live after the push: "فيها مواقف؟")
  const E = `+968718${seq}`; await chat(E, `ابا تفاصيل ${code}`, { text: `هلا والله\n${link()}` });
  const team = { text: "سألت فريق عقار عن موضوع المواقف، وبرد عليك هني أول ما يوصلني الجواب 🙏" }, ask = { tools: [{ name: "ask_team", input: { question: "فيها مواقف؟", property_code: code } }] };
  const parked = await chat(E, "فيها مواقف؟", ask, team);
  check("the listing has the answer: said, and the team is not asked", /نعم/.test(parked.t) && /مواقف/.test(parked.t) && !/الفريق|فريق/.test(parked.t) && !(await db.select().from(agentQuestions).where(eq(agentQuestions.contactId, parked.id))).length, parked.t);

  // ---- What stays inside
  await set({ otherOffer: { ...changeOffer(had1, "sale").otherOffer!, internalNote: "سر العرض الثاني", price: 98765 } });
  const open = `${await site()}${await card()}${JSON.stringify((await catalogFor("ar", 500)).list.filter((x) => x.code === code))}`;
  check("inside only: notes, breaks, the lowest price and the other offer are not on the site nor with the agent", !/سرية|سر العرض|98765|13-16|"?lowest|170|internalNote|otherOffer|viewingBreaks/.test(open), open.match(/.{40}(?:سرية|سر العرض|98765|13-16|lowest|170|internalNote|otherOffer|viewingBreaks).{40}/)?.[0]);

  // ---- "Muscat" is all its areas (user, 26 December): in the field and with the agent
  const names = (await listedAreas()).map((a) => ({ id: String(a.id), name: a.nameAr }));
  check("areas: writing 'Muscat' opens all of them, to say where", ["مسقط", "Muscat", "في مسقط", ""].every((q) => findAreas(names, q).length === names.length) && findAreas(names, "مسقط هيلز")[0].name === "مسقط هيلز" && findAreas(names, "مسقط هيلز").length < 4);
  const yes = ["ايش المناطق اللي عندكم في مسقط؟", "وين في مسقط؟", "أي مناطق تغطون؟", "which areas do you cover?", "where in Muscat?"], no = ["ابا شقة في مسقط", "المنطقة هادية؟", "كم سعرها؟", "وين مكانها؟", "I want a flat in Muscat", "متى أقدر أشوفها؟"];
  check("areas: asking for the areas is understood", yes.every(asksAreas) && !no.some(asksAreas), [yes.filter((t) => !asksAreas(t)), no.filter(asksAreas)]);
  const which = await chat(`+968717${seq}`, "ايش المناطق اللي عندكم في مسقط؟", { text: "عندنا في صحار وصلالة." });
  check("areas: the agent names them all from the list and asks which one", ["السيب", "بوشر", "الموالح", "القرم", "مدينة السلطان قابوس", "العذيبة", "الغبرة", "مطرح"].every((x) => which.t.includes(x)) && !/صحار|أخرى/.test(which.t) && /أي منطقة تناسبك؟$/.test(which.t), which.t);

  // ---- V5 brief: a call two hours before a visit, and the choices of the search request
  const visit = async (dueAt: Date) => (await db.insert(activities).values({ type: "viewing", subject: "Viewing", contactId: admin.id, propertyId: p.id, dueAt } as never).returning())[0];
  const noon = new Date("2031-03-04T05:10:00Z"), v1 = await visit(new Date("2031-03-04T12:00:00Z")), far = await visit(new Date("2031-03-05T12:00:00Z")), said: string[] = [], tell = async (t: string) => said.push(t);
  const [one, two] = [await remindCalls(noon, tell), await remindCalls(noon, tell)];
  check("brief: the team is told once to call two hours before a visit", one === 1 && two === 0 && said.length === 1 && said[0].includes(code) && /2:00/.test(said[0]), [one, two, said]);
  await db.update(activities).set({ dueAt: new Date("2031-03-04T13:00:00Z") }).where(eq(activities.id, v1.id));
  check("brief: a visit that moved is told again; two checks at the same moment tell once", (await Promise.all([remindCalls(noon, tell), remindCalls(noon, tell)])).reduce((a, b) => a + b) === 1, said);
  await db.delete(activities).where(inArray(activities.id, [v1.id, far.id]));
  check("brief: a search can be for within a year or for years ahead", TIMING.includes("6-12 Months" as never) && TIMING.includes("1-5 Years" as never));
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
  await db.delete(areas).where(like(areas.slug, `fb-${stamp.toLowerCase()}`));
  await db.delete(auditLog).where(eq(auditLog.byName, NAME));
  await db.delete(chatUsage).where(eq(chatUsage.key, "wa_bot"));
  await removeIntegration("whatsapp").catch(() => null); await removeIntegration("openrouter").catch(() => null);
  for (const x of had) await setTo({ [x.key]: x.value });
  const fresh = (await db.select({ key: settings.key }).from(settings)).map((x) => x.key).filter((k) => !had.some((h) => h.key === k));
  if (fresh.length) await db.delete(settings).where(inArray(settings.key, fresh));
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
