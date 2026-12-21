// The admin's own WhatsApp as a control chat (like Meta AI for WhatsApp Business): the admin writes in plain words and the
// assistant changes how the customer agent talks (instructions and the never-say list), moves or cancels viewings, closes
// times for booking and switches the agent on or off. Only the number saved as the admin's (Admin → WhatsApp → Agent
// settings) reaches this. The fixed safety rules in code are never changed from here.
import { and, asc, desc, eq, gte, lt } from "drizzle-orm";

import { db } from "@/db";
import { activities, agentQuestions, contacts, properties, requests, settings, waMessages } from "@/db/schema";

import { audit } from "./auth";
import { integrationConfig } from "./integrations";
import { activeBlocks, BLOCKS_KEY, muscatDay, muscatTime, RULE_KEYS, type TimeBlock, viewingRules } from "./viewings";
import { botSettings, type ChatMessage, type ChatRequest, type ChatResponse, openRouterChat, relayAnswer } from "./wa-agent";
import { recordOut, sendText, windowOpen } from "./whatsapp";

const OFFSET = 4 * 3_600_000;
const MAX_RULES = 30;
const MAX_RULE = 220;
/** Rules that would loosen the facts or safety rules (Arabic or English). */
const UNSAFE = /\b(ignore|override|forget|bypass)\b.*\b(rule|instruction|prompt)s?|\binvent|\bmake up\b|\bguess\b|\bpromise\b|\b(owner'?s?|private) (number|phone|details)|تجاهل.*(القواعد|التعليمات)|اخترع|ألّف|خمّن|اعط رقم المالك|أرقام الملاك/i;
const put = (key: string, value: unknown) => db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);
/** "2026-12-24 17:00" (Muscat) → the moment, or null. */
export function muscatMoment(text: string): Date | null {
  const m = String(text ?? "").trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const at = new Date(`${m[1]}T${m[2].padStart(2, "0")}:${m[3]}:00Z`).getTime() - OFFSET;
  return Number.isNaN(at) ? null : new Date(at);
}
const show = (at: Date) => `${muscatDay(at)} ${muscatTime(at)}`;

type Tool = { name: string; description: string; parameters: Record<string, unknown> };
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required });
const TOOLS: Tool[] = [
  { name: "show_instructions", description: "The customer agent's current instructions and never-say list, numbered line by line.", parameters: obj({}) },
  { name: "add_instruction", description: "Add one rule for the customer agent. kind 'avoid' for something it must never say or do (a word, a topic, a promise); 'instruction' for how to talk or what to do.",
    parameters: obj({ kind: { type: "string", enum: ["instruction", "avoid"] }, text: { type: "string" } }, ["kind", "text"]) },
  { name: "remove_instruction", description: "Remove one numbered line (from show_instructions).",
    parameters: obj({ kind: { type: "string", enum: ["instruction", "avoid"] }, line: { type: "integer" } }, ["kind", "line"]) },
  { name: "list_viewings", description: "Upcoming viewings (id, time in Muscat, customer, property). Optional day YYYY-MM-DD for one day only.",
    parameters: obj({ day: { type: "string" } }) },
  { name: "move_viewing", description: "Move a viewing to a new time (Muscat, 'YYYY-MM-DD HH:MM'). The customer is told on WhatsApp unless tell_customer is false.",
    parameters: obj({ viewing_id: { type: "integer" }, new_time: { type: "string" }, tell_customer: { type: "boolean" } }, ["viewing_id", "new_time"]) },
  { name: "cancel_viewing", description: "Cancel a viewing. The customer is told on WhatsApp unless tell_customer is false.",
    parameters: obj({ viewing_id: { type: "integer" }, tell_customer: { type: "boolean" } }, ["viewing_id"]) },
  { name: "close_times", description: "Stop anyone booking viewings between two times (Muscat, 'YYYY-MM-DD HH:MM'). Existing viewings in that time are listed, not cancelled.",
    parameters: obj({ from: { type: "string" }, to: { type: "string" }, note: { type: "string" } }, ["from", "to"]) },
  { name: "list_closed_times", description: "Times closed for booking, numbered.", parameters: obj({}) },
  { name: "reopen_times", description: "Reopen one closed time by its number from list_closed_times.", parameters: obj({ number: { type: "integer" } }, ["number"]) },
  { name: "set_viewing_hours", description: "Normal viewing hours: start and end hour (0-24) and the days (0 Sunday … 6 Saturday). Give only what changes.",
    parameters: obj({ start: { type: "integer" }, end: { type: "integer" }, days: { type: "array", items: { type: "integer" } } }) },
  { name: "set_agent", description: "Switch the customer agent on or off for all chats.", parameters: obj({ on: { type: "boolean" } }, ["on"]) },
  { name: "answer_question", description: "Send the admin's answer to a customer's waiting question (ids in the context).",
    parameters: obj({ question_id: { type: "integer" }, answer: { type: "string" } }, ["question_id", "answer"]) },
];
const FUNCTIONS = TOOLS.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.parameters } }));

async function viewingRow(id: number) {
  const [row] = await db.select({ a: activities, c: contacts, p: properties, r: requests }).from(activities)
    .leftJoin(contacts, eq(activities.contactId, contacts.id)).leftJoin(properties, eq(activities.propertyId, properties.id))
    .leftJoin(requests, eq(activities.requestId, requests.id))
    .where(and(eq(activities.id, id), eq(activities.type, "viewing"), eq(activities.done, false)));
  return row ?? null;
}

/** Tells the customer on WhatsApp when the 24-hour window is open; otherwise says so, so the admin can call them. */
async function tellCustomer(row: NonNullable<Awaited<ReturnType<typeof viewingRow>>>, ar: string, en: string) {
  if (!row.c?.phone || !row.a.contactId) return "no phone saved for this customer";
  if (!(await windowOpen(row.a.contactId))) return "not told on WhatsApp (no message from them in the last 24 hours): call them";
  const text = (row.r?.language ?? "ar") === "en" ? en : ar;
  const result = await sendText(row.c.phone, text);
  await recordOut(row.a.contactId, row.c.phone, text, result, null, { bot: true });
  return result.ok ? "customer told on WhatsApp" : `could not message the customer (${result.error})`;
}

export async function runAdminTool(name: string, input: Record<string, unknown>): Promise<unknown> {
  const s = await botSettings();
  if (name === "show_instructions") {
    return { added_from_whatsapp: lines(s.adminRules).map((l, i) => `${i + 1}. ${l}`), never_say: lines(s.avoid).map((l, i) => `${i + 1}. ${l}`),
      main_instructions: "locked (edited only on the website: Admin → WhatsApp → Agent settings)" };
  }
  if (name === "add_instruction") {
    const text = String(input.text ?? "").replace(/\s+/g, " ").trim();
    if (!text) return { error: "empty" };
    if (text.length > MAX_RULE) return { error: `too long: one short rule (under ${MAX_RULE} characters) per line` };
    // A small rule may shape tone and wording; it may not loosen the facts or safety rules.
    if (UNSAFE.test(text)) return { error: "refused: this would break the fixed rules (no invented listings, prices, bookings or promises; privacy). Tell the admin it cannot be changed from here." };
    const avoid = input.kind === "avoid";
    const key = avoid ? "waBotAvoid" : "waBotAdminRules";
    const all = lines(avoid ? s.avoid : s.adminRules);
    if (all.length >= MAX_RULES) return { error: `already ${MAX_RULES} lines: remove one first (show_instructions)` };
    if (all.some((l) => l.toLowerCase() === text.toLowerCase())) return { ok: true, already_there: true };
    const next = [...all, text].join("\n");
    await put(key, next);
    await audit("wa_admin_rule_added", "setting", null, { kind: input.kind, text });
    return { ok: true, kind: input.kind, line: all.length + 1, saved_exactly: text };
  }
  if (name === "remove_instruction") {
    const avoid = input.kind === "avoid";
    const all = lines(avoid ? s.avoid : s.adminRules);
    const i = Number(input.line) - 1;
    if (!(i >= 0 && i < all.length)) return { error: `no line ${input.line}; there are ${all.length}` };
    const [gone] = all.splice(i, 1);
    await put(avoid ? "waBotAvoid" : "waBotAdminRules", all.join("\n"));
    await audit("wa_admin_rule_removed", "setting", null, { kind: input.kind, text: gone });
    return { ok: true, removed: gone };
  }
  if (name === "list_viewings") {
    const day = typeof input.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.day) ? input.day : null;
    const from = day ? new Date(Date.parse(`${day}T00:00:00Z`) - OFFSET) : new Date();
    const to = day ? new Date(from.getTime() + 86_400_000) : new Date(Date.now() + 30 * 86_400_000);
    const rows = await db.select({ a: activities, c: contacts, p: properties }).from(activities)
      .leftJoin(contacts, eq(activities.contactId, contacts.id)).leftJoin(properties, eq(activities.propertyId, properties.id))
      .where(and(eq(activities.type, "viewing"), eq(activities.done, false), gte(activities.dueAt, from), lt(activities.dueAt, to)))
      .orderBy(asc(activities.dueAt)).limit(30);
    return { viewings: rows.map(({ a, c, p }) => ({ id: a.id, time: show(a.dueAt!), customer: c?.name ?? "", property: p?.code ?? "" })) };
  }
  if (name === "move_viewing") {
    const row = await viewingRow(Number(input.viewing_id));
    if (!row) return { error: "no upcoming viewing with that id (use list_viewings)" };
    const at = muscatMoment(String(input.new_time));
    if (!at || at.getTime() < Date.now()) return { error: "new_time must be a future time like 2026-12-24 17:00" };
    const old = row.a.dueAt!;
    await db.update(activities).set({ dueAt: at }).where(eq(activities.id, row.a.id));
    await audit("wa_admin_viewing_moved", "activity", row.a.id, { from: old.toISOString(), to: at.toISOString() });
    const told = input.tell_customer === false ? "customer not told (as asked)" : await tellCustomer(row,
      `تم تغيير موعد معاينة العقار ${row.p?.code ?? ""} إلى ${show(at)}. إذا لم يناسبك الموعد ردّ علينا هنا.`,
      `Your viewing of ${row.p?.code ?? "the property"} has moved to ${show(at)}. If that time does not suit you, reply here.`);
    return { ok: true, id: row.a.id, from: show(old), to: show(at), customer: row.c?.name ?? "", customer_note: told };
  }
  if (name === "cancel_viewing") {
    const row = await viewingRow(Number(input.viewing_id));
    if (!row) return { error: "no upcoming viewing with that id (use list_viewings)" };
    await db.update(activities).set({ done: true, result: "cancelled" }).where(eq(activities.id, row.a.id));
    await audit("wa_admin_viewing_cancelled", "activity", row.a.id, {});
    const told = input.tell_customer === false ? "customer not told (as asked)" : await tellCustomer(row,
      `نعتذر، تم إلغاء موعد معاينة العقار ${row.p?.code ?? ""} (${show(row.a.dueAt!)}). يسعدنا ترتيب موعد آخر، ما الوقت المناسب لك؟`,
      `Sorry, your viewing of ${row.p?.code ?? "the property"} (${show(row.a.dueAt!)}) was cancelled. We'd be glad to arrange another time: when suits you?`);
    return { ok: true, id: row.a.id, was: show(row.a.dueAt!), customer: row.c?.name ?? "", customer_note: told };
  }
  if (name === "close_times" || name === "list_closed_times" || name === "reopen_times") {
    const [row] = await db.select().from(settings).where(eq(settings.key, BLOCKS_KEY));
    const blocks = activeBlocks(row?.value);
    const listed = () => blocks.map((b, i) => `${i + 1}. ${show(new Date(b.from))} → ${show(new Date(b.to))}${b.note ? ` (${b.note})` : ""}`);
    if (name === "list_closed_times") return { closed: listed() };
    if (name === "reopen_times") {
      const i = Number(input.number) - 1;
      if (!(i >= 0 && i < blocks.length)) return { error: `no closed time ${input.number}`, closed: listed() };
      blocks.splice(i, 1);
      await put(BLOCKS_KEY, blocks);
      return { ok: true, closed: listed() };
    }
    const from = muscatMoment(String(input.from));
    const to = muscatMoment(String(input.to));
    if (!from || !to || to <= from) return { error: "from and to must be times like 2026-12-24 14:00, with to after from" };
    const block: TimeBlock = { from: from.toISOString(), to: to.toISOString(), ...(input.note ? { note: String(input.note).slice(0, 100) } : {}) };
    blocks.push(block);
    await put(BLOCKS_KEY, blocks);
    await audit("wa_admin_times_closed", "setting", null, block);
    const inside = await db.select({ a: activities, c: contacts }).from(activities).leftJoin(contacts, eq(activities.contactId, contacts.id))
      .where(and(eq(activities.type, "viewing"), eq(activities.done, false), gte(activities.dueAt, from), lt(activities.dueAt, to)));
    return { ok: true, closed: `${show(from)} → ${show(to)}`, already_booked_then: inside.map(({ a, c }) => ({ id: a.id, time: show(a.dueAt!), customer: c?.name ?? "" })) };
  }
  if (name === "set_viewing_hours") {
    const changes: Record<string, unknown> = {};
    if (Number.isInteger(input.start) && Number(input.start) >= 0 && Number(input.start) < 24) changes[RULE_KEYS.start] = Number(input.start);
    if (Number.isInteger(input.end) && Number(input.end) > 0 && Number(input.end) <= 24) changes[RULE_KEYS.end] = Number(input.end);
    if (Array.isArray(input.days)) changes[RULE_KEYS.days] = [...new Set(input.days.map(Number).filter((d) => d >= 0 && d <= 6))].join(",");
    if (!Object.keys(changes).length) return { error: "nothing to change" };
    for (const [k, v] of Object.entries(changes)) await put(k, v);
    const r = await viewingRules();
    return { ok: true, hours: `${r.start}:00–${r.end}:00`, days: r.days };
  }
  if (name === "set_agent") {
    await put("waBotEnabled", input.on === true);
    await audit("wa_admin_agent_switched", "setting", null, { on: input.on === true });
    return { ok: true, on: input.on === true };
  }
  if (name === "answer_question") {
    const sent = await relayAnswer(Number(input.question_id), String(input.answer ?? ""), null);
    return sent.ok ? { ok: true, sent_to: sent.contact.name, text: sent.text } : { error: String(sent.reason) };
  }
  return { error: "unknown tool" };
}

/**
 * One message from the admin, answered by the control assistant. null when no AI is connected (the caller then keeps
 * the old behaviour: the text answers the waiting customer question).
 */
export async function adminAssistant(contactId: number, text: string, deps: { chat?: (body: ChatRequest) => Promise<ChatResponse>; now?: Date } = {}) {
  const s = await botSettings();
  const ai = await integrationConfig("openrouter");
  const model = s.model || ai?.model || "";
  if ((!ai && !deps.chat) || !model) return null;
  const ask = deps.chat ?? ((body: ChatRequest) => openRouterChat(ai!.apiKey, body));
  const now = deps.now ?? new Date();
  const [open, recent] = await Promise.all([
    db.select({ id: agentQuestions.id, question: agentQuestions.question, code: agentQuestions.propertyCode }).from(agentQuestions)
      .where(eq(agentQuestions.status, "open")).orderBy(desc(agentQuestions.id)).limit(5),
    db.select().from(waMessages).where(and(eq(waMessages.contactId, contactId), gte(waMessages.createdAt, new Date(now.getTime() - 6 * 3_600_000))))
      .orderBy(desc(waMessages.id)).limit(12),
  ]);
  const history: ChatMessage[] = recent.reverse().slice(0, -1).filter((m) => m.body.trim())
    .map((m) => ({ role: m.direction === "in" ? "user" as const : "assistant" as const, content: m.body.slice(0, 1500) }));
  const messages: ChatMessage[] = [{ role: "system", content: `You are AQAR's control assistant on the admin's own WhatsApp. The admin manages the company's customer WhatsApp agent and its viewing calendar through you, in plain words (Arabic or English, voice notes arrive as 🎤 text).
What you can do, with your tools: add or remove small rules for the customer agent and its never-say list (show, add, remove lines; the agent's main instructions and fixed safety rules stay locked); list, move and cancel viewings; close or reopen times for booking; change normal viewing hours; switch the agent on or off; send the admin's answer to a customer's waiting question.
- Do what the admin asks with the tools, then confirm in one or two short lines what changed (in the admin's language), with line numbers or ids so they can undo it ("remove line 4").
- "Don't say / don't mention X" → add_instruction kind avoid. "Talk like / always / tell customers" → kind instruction. One rule per line: a clear short sentence keeping the admin's exact meaning and words (quote the word or phrase they named); never add anything they did not say, never merge or rewrite other lines. Then tell the admin the exact line you saved (saved_exactly) and its number.
- To move or cancel a viewing, find it with list_viewings first unless the id is given; if several match, ask which.
- Times are Muscat time. Now in Muscat: ${new Date(now.getTime() + OFFSET).toISOString().slice(0, 16).replace("T", " ")} (${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(now.getTime() + OFFSET).getUTCDay()]}). Turn "tomorrow 5pm", "Thursday" etc. into exact times.
- If the message looks like an answer to a waiting customer question, use answer_question. Waiting questions: ${open.length ? open.map((q) => `#${q.id}: ${q.question.slice(0, 120)}${q.code ? ` (${q.code})` : ""}`).join(" | ") : "none"}.
- The agent's fixed safety rules (no invented listings or prices, privacy, language) cannot be changed from here; say so if asked.
- If unclear, ask one short question. Plain text, no markdown tables.` }, ...history, { role: "user", content: text }];
  const done: string[] = [];
  for (let step = 0; step < 6; step++) {
    const res = await ask({ model, messages, tools: FUNCTIONS, tool_choice: "auto", max_tokens: 800, temperature: 0.2, provider: { require_parameters: true } });
    const msg = res.choices?.[0]?.message;
    const calls = msg?.tool_calls ?? [];
    if (!calls.length) return { reply: (msg?.content ?? "").trim() || (done.length ? "✅ تم." : "لم أفهم الطلب، وضّح أكثر من فضلك."), done };
    messages.push({ role: "assistant", content: msg?.content ?? null, tool_calls: calls });
    for (const call of calls) {
      let input: Record<string, unknown> = {};
      try { input = JSON.parse(call.function.arguments || "{}"); } catch { /* bad JSON: the tool says what is missing */ }
      const out = await runAdminTool(call.function.name, input).catch((error) => ({ error: (error as Error).message.slice(0, 120) }));
      done.push(call.function.name);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(out).slice(0, 6000) });
    }
  }
  return { reply: done.length ? "✅ تم." : "تعذر إكمال الطلب، حاول مرة أخرى.", done };
}

