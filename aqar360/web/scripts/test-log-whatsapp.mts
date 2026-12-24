// Every kind of change the admin can make from WhatsApp, sent as a real message on the TEST database: each must appear in
// the change log with the sender's name, their words and what changed. npm run test:log-whatsapp
import "./test-guard.mts";

import { and, desc, eq, gt, inArray, like, notInArray, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { activities, agentKnowledge, agentQuestions, auditLog, consents, contacts, kbArticles, marketingPlans, marketProjects, matches, outbox, planChanges, planChannels, planOrderEvents, planOrders, planOrderTasks, planPrices, properties, requests, settings, waBot, waMessages } from "@/db/schema";
import { changeLog, type LogRow } from "@/lib/change-log";
import { createOrder } from "@/lib/plan-orders";
import { internalPlans } from "@/lib/plans";
import { adminMessage, type ChatResponse } from "@/lib/wa-agent";
import { siteContact } from "@/lib/public-data";
import { contactNotSaid, runAdminTool, WRITES, wrongViewing } from "@/lib/wa-admin";
import { adminAssistant } from "./sourced-adapter.mts";
import { handleWebhook } from "@/lib/whatsapp";

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${JSON.stringify(detail).slice(0, 900)}` : ""}`); if (!ok) failures++; };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => (String(input).startsWith("https://graph.facebook.com/")
  ? new Response(JSON.stringify({ messages: [{ id: `wamid.${Math.random()}` }] }), { status: 200 }) : realFetch(input, init))) as typeof fetch;

const tag = `lw${Date.now().toString(36)}`, NAME = `Said ${tag}`;
const phone = `+9689${String(Date.now()).slice(-7)}`, other = `+9687${String(Date.now()).slice(-7)}`;
const KEYS = (await db.select({ k: settings.key }).from(settings)).map((r) => r.k);
const had = await db.select().from(settings);
const plansHad = await db.select().from(marketingPlans), channelsHad = await db.select().from(planChannels), pricesHad = await db.select().from(planPrices);
const start = (await db.select({ id: auditLog.id }).from(auditLog).orderBy(desc(auditLog.id)).limit(1))[0]?.id ?? 0;
const set = (key: string, value: unknown) => db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
let n = 0;
type Tool = { name: string; input: Record<string, unknown> };
async function arrive(from: string, message: Record<string, unknown>, name = NAME) {
  const id = `wamid.${tag}.${++n}`;
  const { admin } = await handleWebhook({ entry: [{ changes: [{ field: "messages", value: { contacts: [{ wa_id: from.slice(1), profile: { name } }],
    messages: [{ from: from.slice(1), id, timestamp: String(Math.floor(Date.now() / 1000)), ...message }] } }] }] });
  return { admin, row: (await db.select().from(waMessages).where(eq(waMessages.waId, id)))[0] };
}
const done = new Set<string>();
let expected = 0;
let mark = start;
/** One admin message, the tool the AI picks for it, and the lines it left in the log. */
async function says(text: string, tool: Tool | null, deps: Record<string, unknown> = {}, message?: Record<string, unknown>) {
  const { admin } = await arrive(phone, message ?? { type: "text", text: { body: text } });
  let i = 0;
  const chat = async (): Promise<ChatResponse> => ({ choices: [{ finish_reason: "stop", message: i++ === 0 && tool
    ? { content: null, tool_calls: [{ id: "c1", type: "function", function: { name: tool.name, arguments: JSON.stringify(tool.input) } }] } : { content: "تمام." } }] }) as ChatResponse;
  const result = await adminMessage(admin[0].contactId, admin[0].messageId, null, { chat, ...deps });
  const rows = (await changeLog({ limit: 60 }, "ar")).rows.filter((r) => r.id > mark);
  mark = rows[0]?.id ?? mark;
  expected += rows.length;
  if (tool) done.add(tool.name);
  return { rows, result };
}
const line = (r: LogRow) => `${r.who} | ${r.label} | ${r.item} | ${r.lines.map((l) => `${l.field}: ${l.from || "—"} ← ${l.to}`).join("; ")}${r.note ? ` | ${r.note}` : ""}`;
async function change(text: string, tool: Tool, want: (r: LogRow[]) => boolean, deps: Record<string, unknown> = {}) {
  const { rows, result } = await says(text, tool, deps);
  const ok = rows.length > 0 && rows.every((r) => r.who === NAME && r.via === "whatsapp" && r.said === text) && want(rows);
  check(`«${text}»`, ok, { result, rows });
  for (const r of rows) console.log(`        ${line(r)}`);
  return rows;
}
const has = (rows: LogRow[], from: string, to: string) => rows.some((r) => r.lines.some((l) => l.from.includes(from) && l.to.includes(to)));
const text = (rows: LogRow[], t: string) => rows.some((r) => `${r.note} ${r.item} ${r.lines.map((l) => l.to).join(" ")}`.includes(t));

const [prop] = await db.insert(properties).values({ code: `T-${tag}`.toUpperCase(), kind: "Villa", purpose: "rent", rentPrice: 850, bedrooms: 3, descriptionAr: "وصف قديم", status: "available", public: true, verified: true }).returning();
try {
  await set("waAdminPhone", phone); await set("waBotModel", "test/model"); await set("waBotAdminRules", ""); await set("waBotAvoid", ""); await set("viewingBlocks", []); await set("waBotEnabled", true);
  await db.insert(planPrices).values({ planKey: "basic", purpose: "sale", days: 30, total: 300, published: true }).onConflictDoUpdate({ target: [planPrices.planKey, planPrices.purpose, planPrices.days], set: { total: 300, published: true } });
  const C = prop.code;

  // The agent: tone, never-say, removing a rule, on and off
  await change("خل الوكيل يتكلم بأسلوب مختصر", { name: "add_instruction", input: { kind: "instruction", text: "تكلم بأسلوب مختصر" } }, (r) => text(r, "تكلم بأسلوب مختصر"));
  await change("غير رقم الهاتف في الموقع الى 9000 0001", { name: "set_website_contact", input: { field: "phone", value: "90000001" } }, (r) => text(r, "90000001"));
  await change("لا تذكر المسبح للعملاء", { name: "add_instruction", input: { kind: "avoid", text: "لا تذكر المسبح" } }, (r) => text(r, "لا تذكر المسبح"));
  await change("شيل القاعدة رقم 1", { name: "remove_instruction", input: { kind: "instruction", line: 1 } }, (r) => text(r, "تكلم بأسلوب مختصر"));
  await change("وقف الوكيل", { name: "set_agent", input: { on: false } }, (r) => has(r, "نعم", "لا"));
  await change("شغل الوكيل", { name: "set_agent", input: { on: true } }, (r) => has(r, "لا", "نعم"));

  // Listings
  await change(`غير سعر ${C} إلى 900`, { name: "set_listing_price", input: { code: C, rent_price: 900 } }, (r) => has(r, "850", "900"));
  await change(`غير وصف ${C}: فيلا قريبة من البحر`, { name: "edit_listing", input: { code: C, description_ar: "فيلا قريبة من البحر" } }, (r) => has(r, "وصف قديم", "فيلا قريبة من البحر"));
  await change(`عدل ${C} خليها 4 غرف`, { name: "edit_listing", input: { code: C, bedrooms: 4 } }, (r) => has(r, "3", "4"));
  await change(`اخفي ${C} من الموقع`, { name: "edit_listing", input: { code: C, publish: false } }, (r) => has(r, "نعم", "لا"));
  await change(`انشر ${C} في الموقع`, { name: "edit_listing", input: { code: C, publish: true } }, (r) => has(r, "لا", "نعم"));
  await change(`موقع ${C} https://www.google.com/maps?q=23.5512,58.1034`, { name: "set_listing_location", input: { code: C } }, (r) => has(r, "لا", "نعم"));
  await change(`${C} انأجرت`, { name: "set_listing_status", input: { code: C, status: "rented" } }, (r) => has(r, "متاح", "مؤجر"));
  await change(`رجع ${C} متاح`, { name: "set_listing_status", input: { code: C, status: "available" } }, (r) => has(r, "مؤجر", "متاح"));
  await change("ضيف عقار جديد شقة غرفتين للإيجار 320 ريال", { name: "create_listing", input: { kind: "Apartment", purpose: "rent", price: 320, bedrooms: 2, description_ar: "شقة غرفتين" } }, (r) => text(r, "320"));

  await arrive(phone, { type: "image", image: { id: `ph-${tag}` } });
  await change(`زيد هالصورة لـ ${C}`, { name: "add_photos", input: { code: C } }, (r) => text(r, C), { download: async () => ({ data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), mime: "image/jpeg" }) });

  await arrive(phone, { type: "image", image: { id: `ph2-${tag}` } });
  await change(`زيد هالصورة بعد لـ ${C}`, { name: "add_photos", input: { code: C } }, (r) => text(r, C), { download: async () => ({ data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6]), mime: "image/jpeg" }) });
  await change(`خل الصورة الثانية غلاف ${C}`, { name: "edit_photos", input: { code: C, action: "cover", number: 2 } }, (r) => text(r, C));
  await change(`احذف الصورة رقم 2 من ${C}`, { name: "edit_photos", input: { code: C, action: "remove", number: 2 } }, (r) => text(r, C));

  // A customer, their viewing and their question
  const cust = (await arrive(other, { type: "text", text: { body: "مرحبا" } }, `Salim ${tag}`)).row.contactId!;
  const at = (d: number, h: number) => new Date(`${new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10)}T${String(h - 4).padStart(2, "0")}:00:00Z`);
  const day = at(3, 10).toISOString().slice(0, 10);
  const [visit] = await db.insert(activities).values({ contactId: cust, propertyId: prop.id, type: "viewing", dueAt: at(3, 10), source: "online", body: "test" }).returning();
  {
    const before = mark, bk = (customer: string, time = `${day} 11:00`) => ({ name: "book_viewing", input: { customer, code: C, time } });
    const twice = await says("احجز معاينة لسالم مرة ثانية", bk("Salim")), nobody = await says("احجز معاينة لزيد", bk("Zayd nobody"));
    check("booking for a customer: not twice for the same property, never for a name we don't have", !twice.rows.length && !nobody.rows.length && mark === before, { twice, nobody });
    const [guest] = await db.insert(contacts).values({ name: `Guest ${tag}`, phone: `+9685${String(Date.now()).slice(-7)}`, source: "test" }).returning();
    await change(`احجز معاينة لـ ${guest.name} باكر 11 الصبح`, bk(guest.name), (r) => text(r, guest.name));
    const [act] = await db.select().from(activities).where(eq(activities.contactId, guest.id));
    check("...the viewing is in the calendar", act?.type === "viewing" && act.propertyId === prop.id && !act.done, act);
    await db.delete(activities).where(eq(activities.contactId, guest.id)); await db.delete(contacts).where(eq(contacts.id, guest.id));
  }
  await change("وقف الوكيل عن سالم", { name: "pause_customer", input: { customer: "Salim", agent_answers: false } }, (r) => text(r, "Salim"));
  { const [b1] = await db.select().from(waBot).where(eq(waBot.contactId, cust)); 
    await change("رجع الوكيل لسالم", { name: "pause_customer", input: { customer: "Salim", agent_answers: true } }, (r) => text(r, "Salim"));
    const [b2] = await db.select().from(waBot).where(eq(waBot.contactId, cust));
    check("...only that customer's chat stops, and starts again", b1?.paused === true && b2?.paused === false, { b1: b1?.paused, b2: b2?.paused }); }
  await change("خبر سالم ان الشقة باقي متوفرة", { name: "message_customer", input: { customer: "Salim", text: "الشقة باقي متوفرة" } }, (r) => text(r, "الشقة باقي متوفرة"));
  {
    const before = mark, no = await says("خبر سالم ان الشقة نزل سعرها", { name: "message_customer", input: { customer: "Salim", text: "الشقة صارت بـ 150 ريال" } });
    check("a message to a customer never carries a number the admin did not write", !no.rows.length && mark === before, no);
    let k = 0;
    const twice = await says("خبر سالم ان الشقة موجودة", null, { chat: async () => ({ choices: [{ finish_reason: "stop", message: k++ < 2 ? { content: null, tool_calls: [{ id: `t${k}`, type: "function", function: { name: "message_customer", arguments: JSON.stringify({ customer: "Salim", text: k === 1 ? "الشقة موجودة" : "The flat is here" }) } }] } : { content: "تم، خبرت سالم." } }] }) as ChatResponse });
    check("the same news is not sent to a customer twice, in two languages", twice.rows.length === 1, twice);
    let q = 0;
    const asks = await says("اي عقار عليه اكثر مشاهدات", null, { chat: async () => ({ choices: [{ finish_reason: "stop", message: q++ === 0 ? { content: null, tool_calls: [{ id: "v1", type: "function", function: { name: "our_listings", arguments: "{}" } }] } : { content: "أكثر واحد عليه مشاهدات المحل، والباقي ما فتحت صفحتهم من يوم نشرت." } }] }) as ChatResponse });
    check("a question answered from the listings is never turned into 'nothing was changed'", /المحل/.test(String((asks.result as { reply?: string }).reply ?? "")), asks.result);
  }
  {
    // Nothing on the day asked for is not "nothing coming": what comes next is in the answer.
    const today = new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
    const none = await runAdminTool("list_viewings", { day: today }, { contactId: cust } as never) as { viewings: unknown[]; next_after_that?: { id: number }[] };
    check("no viewing today still tells the next one", none.viewings.length === 0 && !!none.next_after_that?.some((v) => v.id === visit.id), none);
  }
  await change("انقل معاينة سالم إلى الساعة 5 العصر", { name: "move_viewing", input: { viewing_id: visit.id, new_time: `${day} 17:00` } }, (r) => r.some((x) => x.lines.length === 1 && x.lines[0].from !== x.lines[0].to) && text(r, "Salim"));
  {
    const on = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"], d = at(3, 10).getUTCDay();
    const no = await wrongViewing("cancel_viewing", { viewing_id: visit.id }, `الغي معاينة ${on[(d + 2) % 7]}`), yes = await wrongViewing("cancel_viewing", { viewing_id: visit.id }, `الغي معاينة ${on[d]}`);
    const move = await wrongViewing("move_viewing", { viewing_id: visit.id }, `انقل معاينة سالم إلى ${on[(d + 2) % 7]}`), wrongMove = await wrongViewing("move_viewing", { viewing_id: visit.id }, `انقل معاينة ${on[(d + 1) % 7]} إلى ${on[(d + 2) % 7]}`);
    check("a viewing on another day than the one named is not cancelled or moved", !!no && !yes && !move && !!wrongMove, { no, yes, move, wrongMove });
  }
  await change("الغ معاينة سالم", { name: "cancel_viewing", input: { viewing_id: visit.id } }, (r) => text(r, "Salim"));
  await change("سكر المواعيد من 2 إلى 4", { name: "close_times", input: { from: `${day} 14:00`, to: `${day} 16:00`, note: "اجتماع" } }, (r) => text(r, "اجتماع"));
  await change("افتح الوقت اللي سكرته", { name: "reopen_times", input: { number: 1 } }, (r) => r.length === 1 && !!r[0].note);
  await change("خل ساعات المعاينة من 11 إلى 16", { name: "set_viewing_hours", input: { start: 11, end: 16 } }, (r) => text(r, "11") && text(r, "16"));
  const [q] = await db.insert(agentQuestions).values({ contactId: cust, propertyCode: C, question: "هل يسمح بالقطط؟" }).returning();
  await change("نعم مسموح بالقطط", { name: "answer_question", input: { question_id: q.id, answer: "نعم مسموح بالقطط" } }, (r) => text(r, "مسموح بالقطط"));
  {
    // An answer to "the waiting question" is told as sent, not as still waiting.
    const [q2] = await db.insert(agentQuestions).values({ contactId: cust, question: "الرابط ما يفتح" }).returning();
    let k = 0;
    const out = await adminAssistant(cust, "رد على السؤال المنتظر قول له جرب مرة ثانية", { tool: async () => ({ ok: true, sent: "جرب مرة ثانية" }),
      chat: (async () => ({ choices: [{ message: k++ ? { content: "تم، أرسلت له: جرب مرة ثانية." } : { content: null, tool_calls: [{ id: "a", type: "function", function: { name: "answer_question", arguments: JSON.stringify({ question_id: q2.id, answer: "جرب مرة ثانية" }) } }] } }] })) as never });
    check("an answered question is not called waiting", /أرسلت له/.test(out?.reply ?? "") && !/ينتظر/.test(out?.reply ?? ""), out);
    // "No question is waiting" while this one is: the count is ours to say.
    const [q3] = await db.insert(agentQuestions).values({ contactId: cust, question: "متى تفتحون؟" }).returning();
    const none = await adminAssistant(cust, "الوكيل شغال", { chat: (async () => ({ choices: [{ message: { content: "الوكيل شغال ويرد، وما فيه سؤال ينتظر جواب." } }] })) as never });
    check("'no question is waiting' is put right while one is", /ينتظر جوابك|تنتظر جوابك/.test(none?.reply ?? "") && !/ما فيه سؤال/.test(none?.reply ?? ""), none?.reply);
    await db.delete(agentQuestions).where(inArray(agentQuestions.id, [q2.id, q3.id]));
  }
  {
    // "Who changed the statuses today?" is answered from the log; it claims no change of its own.
    let k = 0;
    const who = await adminAssistant(cust, "who changed the request statuses today", { tool: async () => ({ changes: [{ who: "Said", what: "Changed a request's status", item: "REQ-1" }] }),
      chat: (async () => ({ choices: [{ message: k++ ? { content: "Said changed the status of REQ-1 today." } : { content: null, tool_calls: [{ id: "a", type: "function", function: { name: "recent_changes", arguments: "{}" } }] } }] })) as never });
    check("a question about the change log gets the log's answer", /Said changed/.test(who?.reply ?? ""), who);
  }
  {
    // One order for every listing changes each of them; an order about one listing still can't run away with the rest.
    const six = async (ask: string) => {
      const ran: string[] = []; let k = 0;
      await adminAssistant(cust, ask, { tool: async (_n, i) => { ran.push(String(i.code)); return { ok: true, code: i.code }; },
        chat: (async () => ({ choices: [{ message: k++ ? { content: "تم." } : { content: null, tool_calls: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `p${n}`, type: "function", function: { name: "set_listing_price", arguments: JSON.stringify({ code: `ZZ-${n}`, change_pct: 5 }) } })) } }] })) as never });
      return ran.length;
    };
    const counts = [await six("زيد سعر كل العقارات 5%"), await six("raise all our listings by 5%"), await six("زيد سعر الشقة 5%")];
    check("'every listing 5% up' reaches all six, one listing's order does not", counts[0] === 6 && counts[1] === 6 && counts[2] <= 3, counts);
  }
  {
    // The website's contact details by WhatsApp: changed, taken off, logged, and only from the admin's own words.
    const keys = ["contactPhone", "contactEmail", "contactWhatsapp"], was = await db.select().from(settings).where(inArray(settings.key, keys));
    const actx = { contactId: cust } as never, set = (field: string, value: string) => runAdminTool("set_website_contact", { field, value }, actx) as Promise<{ ok?: boolean; error?: string }>;
    const a = await set("phone", "٩٠٠٠ ٠٠٠١"), shown = await siteContact();
    const off = await set("phone", ""), hidden = await siteContact(), log = (await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(1))[0];
    const bad = [await set("phone", "2400"), await set("whatsapp", ""), await set("instagram", "javascript:alert(1)"), await set("instagram", "https://evil.com/instagram.com/x")];
    check("contact details: changed and taken off the website, in the log; half a number or a wrong link is refused", !!a.ok && shown.phone === "90000001" && !!off.ok && hidden.phone === "" && log.action === "wa_admin_contact_changed" && bad.every((x) => !!x.error), { a, shown, off, hidden, bad });
    await db.delete(settings).where(inArray(settings.key, keys)); if (was.length) await db.insert(settings).values(was);
    await db.delete(auditLog).where(gt(auditLog.id, mark));   // (called without an admin: not a line of theirs)
    check("contact details: only what the admin wrote, never an admin's own number", !contactNotSaid({ field: "phone", value: "90000001" }, "غير رقم الموقع ٩٠٠٠٠٠٠١", "غير رقم الموقع ٩٠٠٠٠٠٠١") && !contactNotSaid({ field: "phone", value: "" }, "", "شيل رقم الهاتف من الموقع")
      && !!contactNotSaid({ field: "phone", value: "" }, "", "غير رقم الهاتف") && !!contactNotSaid({ field: "phone", value: "90000002" }, "غير الرقم 90000001", "غير الرقم 90000001") && !!contactNotSaid({ field: "phone", value: "90000001" }, "", "اضف رقم ادمن جديد 90000001"), "");
  }
  {
    const actx = { contactId: cust } as never;
    const one = await runAdminTool("our_listings", { code: C }, actx) as { count: number; listings: { about?: string; photos: number }[] };
    const every = await runAdminTool("our_listings", {}, actx) as { all_rents_together_a_month?: number; listings: { rent: number | null }[]; more?: number };
    check("admin listings: the rents added up", every.listings.length < 2 || !!every.more || every.all_rents_together_a_month === Math.round(every.listings.reduce((t, x) => t + (x.rent ?? 0), 0) * 1000) / 1000, every.all_rents_together_a_month);
    const links = await Promise.all(["en", "ar", undefined].map((lang) => runAdminTool("our_listings", { code: C }, { contactId: cust, lang } as never))) as { listings: { link: string }[] }[];
    check("admin listings: links in the admin's language, Arabic by default", /\/en\/properties\//.test(links[0].listings[0].link) && links.slice(1).every((x) => /\/ar\/properties\//.test(x.listings[0].link)), links.map((x) => x.listings[0].link));
    const talks = await runAdminTool("customer_chats", { customer: "Salim", chats: 5 }, actx) as { customers: number; chats: unknown[]; questions?: { id: number; state: string }[] };
    const money = await runAdminTool("company_money", { period: "this_month" }, actx) as Record<string, number | string>;
    const year = await runAdminTool("company_money", { period: "this_year" }, actx) as Record<string, number | string>, last = await runAdminTool("company_money", { period: "last_month" }, actx) as Record<string, string>;
    check("admin asks what the company made: income, spending and what is owed, for the right days", ["income_received", "spent", "profit", "customers_still_owe_us_in_total"].every((x) => typeof money[x] === "number")
      && /-01$/.test(String(money.from)) && /-01-01$/.test(String(year.from)) && last.to < String(money.from) && last.from < last.to, { money, year, last });
    const today = await runAdminTool("numbers", { period: "today" }, actx) as { agent_replies_left_today?: number };
    check("admin reads: a listing's own text and photos, a customer's questions with their state, replies left today", one.count === 1 && typeof one.listings[0].about === "string" && typeof one.listings[0].photos === "number"
      && talks.customers === talks.chats.length && talks.questions?.find((x) => x.id === q.id)?.state === "already answered" && typeof today.agent_replies_left_today === "number", { one: one.count, talks: talks.questions, today });
    // "What did the agent say about pets?" (23 December: only the instructions were looked at, not the chats).
    const [p1, , p3] = await db.insert(waMessages).values([{ contactId: q.contactId!, direction: "in", phone: "+96890000999", body: `${tag} is a dog allowed?`, status: "received" }, { contactId: q.contactId!, direction: "out", phone: "+96890000999", body: "I asked the team.", status: "sent", bot: true },
      { contactId: q.contactId!, direction: "in", phone: "+96890000999", body: `${tag} send the location`, status: "received" }]).returning();
    const pets = await runAdminTool("customer_chats", { about: ["dog", "كلب"] }, actx) as { found: { asked: string; answered: { text: string }[] }[] };
    const cats = await runAdminTool("customer_chats", { about: ["cat"], customer: "Salim" }, actx) as { found: { asked: string }[] };
    check("admin reads: a subject is found in the chats with its answer; 'cat' is not in 'location'", pets.found.some((x) => x.asked.includes(tag) && x.answered[0]?.text === "I asked the team.") && !cats.found.some((x) => /location/.test(x.asked)), { pets: pets.found, cats: cats.found });
    await db.delete(waMessages).where(and(gt(waMessages.id, p1.id - 1), eq(waMessages.contactId, q.contactId!), sql`${waMessages.id} <= ${p3.id}`));
    const none = await runAdminTool("customer_chats", { customer: "Salim", chats: 5 }, actx) as { registered_requests?: unknown };
    const [who] = await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.id, q.contactId!));
    const [rq] = await db.insert(requests).values({ number: `TEST-${tag}-REG`, kind: "search", contactId: who.id, propertyType: "Shop", subtype: "Rent" }).returning();
    const some = await runAdminTool("customer_chats", { customer: "Salim", chats: 5 }, actx) as { registered_requests?: { number: string }[] };
    await db.delete(requests).where(eq(requests.id, rq.id));
    check("admin reads: a customer's registered requests, or that there are none", typeof none.registered_requests === "string" && some.registered_requests?.[0]?.number === rq.number, { none: none.registered_requests, some: some.registered_requests });
  }
  const kept = await says("2", null);
  check("«2» (keep that answer for all listings)", kept.rows.length === 1 && kept.rows[0].who === NAME && text(kept.rows, "مسموح بالقطط"), kept);
  await change("الماء والكهرباء على المستأجر", { name: "save_answer", input: { code: C, question: "على منو الماء والكهرباء؟", answer: "الماء والكهرباء على المستأجر" } }, (r) => text(r, "على المستأجر"));
  const [told] = await db.select().from(agentKnowledge).where(and(eq(agentKnowledge.propertyCode, C), eq(agentKnowledge.active, true))).orderBy(desc(agentKnowledge.id)).limit(1);
  await change("شيل جواب الماء والكهرباء", { name: "forget_answer", input: { answer_id: told.id } }, (r) => text(r, "على المستأجر"));
  for (const r of kept.rows) console.log(`        ${line(r)}`);
  const [req] = await db.insert(requests).values({ number: `TEST-${tag}`, kind: "search", subtype: "Rent", contactId: cust, status: "working" }).returning();
  await db.insert(matches).values({ requestId: req.id, propertyId: prop.id, key: `${req.id}:${tag}`, score: 90, matchType: "exact", status: "suggested" } as typeof matches.$inferInsert);
  await says(`ارسل ${C} للعملاء`, { name: "matching_customers", input: { code: C } });
  await change(`ايوه ارسل ${C} للعملاء`, { name: "send_listing", input: { code: C, admin_confirmed: true } }, (r) => r.some((x) => x.item.startsWith(C)));

  // Packages: price, name, contents, platform, costs, undo, an order
  await change("غير سعر الباقة الأساسية للبيع 30 يوم إلى 345", { name: "set_plan_price", input: { plan: "basic", purpose: "sale", days: "30", total: 345 } }, (r) => has(r, "300", "345"));
  await change("سم الباقة الأساسية باقة البداية", { name: "edit_plan", input: { plan: "basic", name_ar: "البداية" } }, (r) => has(r, "", "البداية"));
  await change("ضيف للباقة الأساسية جولة 360", { name: "edit_plan_feature", input: { plan: "basic", action: "add", text_ar: "جولة 360", text_en: "360 tour" } }, (r) => text(r, "جولة 360"));
  await change("شيل سناب من الباقة المتقدمة", { name: "edit_plan_platform", input: { platform: "Snapchat", in_advanced: "none" } }, (r) => r.length === 1 && r[0].lines.length > 0);
  await change("خل الدولار 0.391 في تكاليف الباقات", { name: "set_plan_costs", input: { usd_rate: 0.391 } }, (r) => text(r, "0.391"));
  await change("تراجع عن آخر تغيير في الباقات", { name: "undo_plan_change", input: {} }, (r) => r.length === 1);
  const slug = (await import("@/lib/plan-locations")).PLAN_LOCATIONS[0][0];
  const o = await createOrder({ plan: "basic", purpose: "rent", days: 30, property_type: "Villa", location: slug, asking_price: 900, email: `${tag}@example.com`, full_name: `Owner ${tag}`, phone: other,
    ownership_declaration: true, privacy_accepted: true, language: "ar", accuracy_declaration: true, idempotency_key: tag } as Parameters<typeof createOrder>[0]);
  if (!o.ok) throw new Error(`order: ${JSON.stringify(o)}`);
  mark = (await db.select({ id: auditLog.id }).from(auditLog).orderBy(desc(auditLog.id)).limit(1))[0].id;
  await change(`خل سعر الطلب ${o.data.order_number} 410 ريال`, { name: "update_plan_order", input: { number: o.data.order_number, price: 410 } }, (r) => text(r, "410") && r.some((x) => x.item.includes(o.data.order_number)));

  const pdf = await says("", null, { download: async () => ({ data: Buffer.from("%PDF"), mime: "application/pdf" }), readBrochure: async () => [{ name: `Project ${tag}`, url: null, developer: null, location: null, stage: "", delivery: null, priceFrom: null, units: null, foreignOwnership: null, facts: "", missing: "", confidence: "" }] },
    { type: "document", document: { id: "d1", filename: `${tag}.pdf`, mime_type: "application/pdf" } });
  check("a brochure sent on WhatsApp", pdf.rows.some((r) => r.who === NAME && r.note.includes(`${tag}.pdf`)), pdf);
  for (const r of pdf.rows) console.log(`        ${line(r)}`);

  // Anything else of the company: found, changed, added, taken off, and each in the log under the admin's name.
  await change(`أضف مقال جديد اسمه نصائح ${tag} ونصه: رد على العميل بسرعة`, { name: "add_record", input: { kind: "guide_article", fields: [{ field: "title", value: `نصائح ${tag}` }, { field: "body", value: "رد على العميل بسرعة" }] } }, (r) => r.length === 1 && text(r, `نصائح ${tag}`));
  const [art] = await db.select().from(kbArticles).orderBy(desc(kbArticles.id)).limit(1);
  await change(`غير عنوان المقال إلى دليل ${tag}`, { name: "change_record", input: { kind: "guide_article", id: String(art.id), changes: [{ field: "title", value: `دليل ${tag}` }] } }, (r) => r.length === 1 && text(r, `دليل ${tag}`));
  await change(`احذف مقال دليل ${tag}`, { name: "remove_record", input: { kind: "guide_article", id: String(art.id), admin_confirmed: true } }, (r) => r.length === 1);

  // Refused or unanswered: nothing changed, nothing in the log.
  const no = await says("كم سعر الباقة الأساسية؟", { name: "set_plan_price", input: { plan: "basic", purpose: "sale", days: "30", total: 1 } });
  check("a question never changes a price, and leaves no line", no.rows.length === 0 && (await internalPlans()).prices.find((p) => p.planKey === "basic" && p.purpose === "sale" && p.days === 30)?.total === 345, no);
  check("every kind of WhatsApp change was tried", WRITES.every((w) => done.has(w)), WRITES.filter((w) => !done.has(w)));
  const mine = (await changeLog({ limit: 100, who: NAME }, "en")).rows.filter((r) => r.id > start);
  check(`filter by the name shows all ${mine.length} of them, in English too`, mine.length === expected && expected >= 28 && mine.every((r) => r.who === NAME && !!r.label && !/^[a-z]+_[a-z_]+$/.test(r.label)), mine.length);
} catch (error) { console.error(error); failures++; } finally {
  const ids = (await db.select({ id: contacts.id }).from(contacts).where(or(inArray(contacts.phone, [phone, other]), eq(contacts.email, `${tag}@example.com`)))).map((c) => c.id);
  const made = (await db.select().from(auditLog).where(and(gt(auditLog.id, start), eq(auditLog.action, "wa_admin_listing_created")))).map((r) => Number(r.entityId)).filter(Boolean);
  const orders = ids.length ? (await db.select({ id: planOrders.id }).from(planOrders).where(inArray(planOrders.contactId, ids))).map((x) => x.id) : [];
  if (orders.length) { await db.delete(planOrderTasks).where(inArray(planOrderTasks.orderId, orders)); await db.delete(planOrderEvents).where(inArray(planOrderEvents.orderId, orders)); await db.delete(planOrders).where(inArray(planOrders.id, orders)); }
  await db.delete(auditLog).where(gt(auditLog.id, start));
  await db.delete(planChanges).where(sql`${planChanges.byName} like ${`%${tag}%`}`);
  await db.delete(planPrices); if (pricesHad.length) await db.insert(planPrices).values(pricesHad);
  for (const p of plansHad) await db.update(marketingPlans).set(p).where(eq(marketingPlans.key, p.key));
  for (const c of channelsHad) await db.update(planChannels).set(c).where(eq(planChannels.id, c.id));
  if (KEYS.length) await db.delete(settings).where(notInArray(settings.key, KEYS)); else await db.delete(settings);
  for (const s of had) await set(s.key, s.value);
  await db.delete(marketProjects).where(like(marketProjects.name, `%${tag}%`));
  if (ids.length) {
    await db.delete(matches).where(inArray(matches.requestId, db.select({ id: requests.id }).from(requests).where(inArray(requests.contactId, ids))));
    await db.delete(agentKnowledge).where(sql`${agentKnowledge.questionId} in (select id from agent_questions where contact_id in ${ids})`);
    await db.delete(agentQuestions).where(inArray(agentQuestions.contactId, ids)); await db.delete(activities).where(inArray(activities.contactId, ids));
    await db.delete(consents).where(inArray(consents.contactId, ids)); await db.delete(outbox).where(inArray(outbox.contactId, ids)).catch(() => null);
    await db.delete(requests).where(inArray(requests.contactId, ids)); await db.delete(waBot).where(inArray(waBot.contactId, ids)); await db.delete(waMessages).where(inArray(waMessages.contactId, ids));
    await db.delete(contacts).where(inArray(contacts.id, ids)).catch((e) => console.error("cleanup:", (e as Error).message));
  }
  await db.delete(properties).where(inArray(properties.id, [prop.id, ...made]));
}
console.log(failures ? `\n${failures} failed` : "\nEvery WhatsApp change is in the log");
process.exit(failures ? 1 : 0);
