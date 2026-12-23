"use server";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { activities, agentKnowledge, agentQuestions, contacts, OPEN_STATUSES, requests, settings, waMessages, waTemplates } from "@/db/schema";
import { audit, auditChange, requireApp, settingsNow } from "@/lib/auth";
import { TEMPLATE_KEYS } from "@/lib/messages";
import { botSettings, DEFAULT_INSTRUCTIONS, deliver, relayAnswer, saveKnowledge, setPaused } from "@/lib/wa-agent";
import { adminLines, parseAdmins, recordOut, sendText, waReady, windowOpen } from "@/lib/whatsapp";

/** Staff reply in the conversation: free text, allowed only within 24 hours of the customer's last message. */
export async function replyWhatsApp(form: FormData) {
  const user = await requireApp("crm");
  const parsed = z.object({ contactId: z.coerce.number().int().positive(), text: z.string().trim().min(1).max(4000) }).safeParse(Object.fromEntries(form));
  if (!parsed.success || !(await waReady())) return;
  const [c] = await db.select().from(contacts).where(eq(contacts.id, parsed.data.contactId));
  if (!c?.phone) return;
  if (!(await windowOpen(c.id))) redirect(`/admin/whatsapp/${c.id}?closed=1`);
  const result = await sendText(c.phone, parsed.data.text);
  await recordOut(c.id, c.phone, parsed.data.text, result, user.id);
  const [open] = await db.select().from(requests).where(and(eq(requests.contactId, c.id), inArray(requests.status, [...OPEN_STATUSES])))
    .orderBy(desc(requests.updatedAt)).limit(1);
  await db.insert(activities).values({ requestId: open?.id ?? null, contactId: c.id, userId: user.id, type: "whatsapp", body: `➡ ${parsed.data.text}`, done: true });
  if (open && !open.firstResponseAt) await db.update(requests).set({ firstResponseAt: new Date(), status: open.status === "new" ? "contacted" : open.status })
    .where(eq(requests.id, open.id));
  await audit(result.ok ? "whatsapp_sent" : "whatsapp_failed", "contact", c.id, {}, user.id);
  // A person took over: the agent stops answering this chat (and drops its draft) until someone resumes it.
  await db.update(waMessages).set({ status: "discarded" }).where(and(eq(waMessages.contactId, c.id), eq(waMessages.status, "draft")));
  if ((await botSettings()).enabled) await setPaused(c.id, true, "staff_replied");
  revalidatePath(`/admin/whatsapp/${c.id}`);
}

const idForm = z.object({ contactId: z.coerce.number().int().positive(), id: z.coerce.number().int().positive().optional(), text: z.string().trim().max(4000).optional() });

/** Staff approve the agent's draft (possibly edited): the text and photos go to the customer. */
export async function approveDraft(form: FormData) {
  const user = await requireApp("crm");
  const parsed = idForm.safeParse(Object.fromEntries(form));
  if (!parsed.success || !parsed.data.id || !(await waReady())) return;
  if (!(await windowOpen(parsed.data.contactId))) redirect(`/admin/whatsapp/${parsed.data.contactId}?closed=1`);
  // Claimed in one step, so a double click sends once.
  const [draft] = await db.update(waMessages).set({ status: "sending" }).where(and(eq(waMessages.id, parsed.data.id),
    eq(waMessages.contactId, parsed.data.contactId), eq(waMessages.status, "draft"))).returning();
  if (!draft) return;
  const keep = new Set(form.getAll("photo").map(String));
  const photos = draft.media.filter((m) => keep.has(m.url));
  const text = parsed.data.text ?? draft.body;
  await deliver(draft.contactId!, draft.phone, text, photos, user.id, draft.id);
  await audit("whatsapp_agent_approved", "contact", draft.contactId, { edited: text !== draft.body, photos: photos.length }, user.id);
  revalidatePath(`/admin/whatsapp/${draft.contactId}`);
}

export async function discardDraft(form: FormData) {
  const user = await requireApp("crm");
  const parsed = idForm.safeParse(Object.fromEntries(form));
  if (!parsed.success || !parsed.data.id) return;
  await db.update(waMessages).set({ status: "discarded", userId: user.id }).where(and(eq(waMessages.id, parsed.data.id),
    eq(waMessages.contactId, parsed.data.contactId), eq(waMessages.status, "draft")));
  await audit("whatsapp_draft_discarded", "contact", parsed.data.contactId, {}, user.id);
  revalidatePath(`/admin/whatsapp/${parsed.data.contactId}`);
}

/** Pause or resume the agent in one chat. */
export async function toggleAgent(form: FormData) {
  const user = await requireApp("crm");
  const parsed = idForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const pause = form.get("pause") === "1";
  await setPaused(parsed.data.contactId, pause, pause ? "staff_paused" : null);
  await audit(pause ? "whatsapp_agent_paused" : "whatsapp_agent_resumed", "contact", parsed.data.contactId, {}, user.id);
  revalidatePath(`/admin/whatsapp/${parsed.data.contactId}`);
}

/** Agent settings (admin and manager): on/off, auto-send or staff approval, when it answers and the daily limit. */
export async function saveAgentSettings(form: FormData) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const parsed = z.object({ mode: z.enum(["auto", "approve"]), hours: z.enum(["always", "after_hours"]), dailyCap: z.coerce.number().int().min(10).max(5000), delay: z.coerce.number().int().min(0).max(60).default(2),
    model: z.string().trim().max(200).regex(/^[\w.:/-]*$/).default(""), instructions: z.string().max(12000).default(""), avoid: z.string().max(3000).default(""), adminRules: z.string().max(7000).default(""),
    voiceModel: z.string().trim().max(200).regex(/^[\w.:/-]*$/).default(""),
    reportTime: z.string().regex(/^(([01]\d|2[0-3]):00|off)$/).default("23:00") })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/admin/whatsapp?error=1");
  // Admin numbers: a row per person; an empty number removes the person, a wrong or repeated one is refused so nobody is dropped silently.
  const names = form.getAll("adminName").map((v) => String(v).replace(/\s+/g, " ").trim());
  const typed = form.getAll("adminPhone").map((v, i) => ({ phone: String(v).trim(), name: names[i] ?? "" })).filter((a) => a.phone);
  const admins = parseAdmins(typed.map((a) => `${a.phone} ${a.name}`).join("\n"));
  if (admins.length !== typed.length || typed.some((a) => !/^[\d٠-٩\s+()-]+$/.test(a.phone)) || admins.some((a) => /^\d/.test(a.name))) redirect("/admin/whatsapp?error=admins#admins");
  // The default text is not stored, so later improvements to it reach admins who never changed it.
  const clean = (v: string) => v.replace(/\r\n/g, "\n").trim();
  const own = form.get("reset") === "on" || clean(parsed.data.instructions) === clean(DEFAULT_INSTRUCTIONS) ? "" : clean(parsed.data.instructions);
  // A pause (running or planned) set from WhatsApp stays when the page is saved for something else.
  const now = await botSettings();
  const rows = [{ key: "waBotEnabled", value: form.get("enabled") === "on" }, ...((now.offUntil && form.get("enabled") !== "on") || (now.planned && form.get("enabled") === "on") ? [] : [{ key: "waBotOffUntil", value: "" }, { key: "waBotOffFrom", value: "" }]), { key: "waBotMode", value: parsed.data.mode },
    { key: "waBotHours", value: parsed.data.hours }, { key: "waBotDailyCap", value: parsed.data.dailyCap }, { key: "waBotDelay", value: parsed.data.delay }, { key: "waBotModel", value: parsed.data.model },
    { key: "waBotInstructions", value: own }, { key: "waBotAvoid", value: clean(parsed.data.avoid) }, { key: "waBotAdminRules", value: clean(parsed.data.adminRules) },
    { key: "waAdminPhone", value: adminLines(admins) }, { key: "waBotVoiceModel", value: parsed.data.voiceModel },
    { key: "waReportTime", value: parsed.data.reportTime === "off" ? "" : parsed.data.reportTime }];
  const had = await settingsNow(rows, { waBotEnabled: false, waBotMode: "approve", waBotHours: "always", waBotDailyCap: 200, waBotDelay: 2, waReportTime: "23:00" });
  await db.insert(settings).values(rows).onConflictDoUpdate({ target: settings.key, set: { value: sql`excluded.value` } });
  await auditChange("whatsapp_agent_settings", "settings", null, had.before, had.after, user.id);
  revalidatePath("/admin/whatsapp");
  redirect("/admin/whatsapp?saved=1");
}

/** Map one of our messages to the template approved in WhatsApp Manager (name and the order of its {{1}}, {{2}} variables). */
export async function saveWaTemplate(form: FormData) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const parsed = z.object({ key: z.enum(TEMPLATE_KEYS), name: z.string().trim().regex(/^[a-z0-9_]{1,512}$/).or(z.literal("")),
    params: z.string().max(300).default("") }).safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/admin/messages?tab=whatsapp&error=1");
  const params = parsed.data.params.split(",").map((p) => p.trim().replace(/[{}\s]/g, "")).filter(Boolean).slice(0, 10);
  const enabled = form.get("enabled") === "on" && !!parsed.data.name;
  const [had] = await db.select().from(waTemplates).where(eq(waTemplates.key, parsed.data.key));
  await db.insert(waTemplates).values({ key: parsed.data.key, name: parsed.data.name, params, enabled })
    .onConflictDoUpdate({ target: waTemplates.key, set: { name: parsed.data.name, params, enabled, updatedAt: sql`now()` } });
  await auditChange("wa_template_saved", "wa_template", parsed.data.key, had, { name: parsed.data.name, params, enabled }, user.id);
  revalidatePath("/admin/messages");
}

/** The team answers a question the agent asked: sent to the customer in their language, then kept for later if chosen (1 / 2 / 3). */
export async function answerQuestion(form: FormData) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const parsed = z.object({ id: z.coerce.number().int().positive(), answer: z.string().trim().min(1).max(2000),
    scope: z.enum(["auto", "all", "none"]).default("auto") }).safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/admin/whatsapp/questions?error=1");
  const sent = await relayAnswer(parsed.data.id, parsed.data.answer, user.id, { keep: parsed.data.scope !== "none" });
  if (!sent.ok && sent.reason === "already") redirect("/admin/whatsapp/questions?already=1"); // an admin answered on WhatsApp meanwhile
  if (!sent.ok && sent.reason === "unclear") redirect("/admin/whatsapp/questions?unclear=1"); // "test", or no answer to the question
  if (parsed.data.scope !== "auto") await saveKnowledge(parsed.data.id, parsed.data.scope, user.id); // else kept by itself with the answer
  await audit(sent.ok ? "agent_question_answered" : "agent_question_failed", "agent_question", parsed.data.id, { scope: parsed.data.scope, text: parsed.data.answer.slice(0, 300) }, user.id);
  revalidatePath("/admin/whatsapp/questions");
  redirect(`/admin/whatsapp/questions?${sent.ok ? "sent=1" : "failed=1"}`);
}

export async function closeQuestion(form: FormData) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;
  await db.update(agentQuestions).set({ status: "closed" }).where(eq(agentQuestions.id, id));
  await audit("agent_question_closed", "agent_question", id, {}, user.id);
  revalidatePath("/admin/whatsapp/questions");
}

/** Switches off an answer the agent kept (no longer true). */
export async function switchOffKnowledge(form: FormData) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;
  await db.update(agentKnowledge).set({ active: false }).where(eq(agentKnowledge.id, id));
  await audit("agent_knowledge_off", "agent_knowledge", id, {}, user.id);
  revalidatePath("/admin/whatsapp/questions");
}

/** Runs the agent's test scenarios with the real AI (nothing is sent on WhatsApp). */
export async function runAgentTestsAction() {
  const user = await requireApp("crm", ["admin", "manager"]);
  // One run at a time: a second click while it runs does nothing.
  const [lock] = await db.select().from(settings).where(eq(settings.key, "waAgentTestRunning"));
  if (lock && Date.now() - Number(lock.value) < 4 * 60_000) return;
  await db.insert(settings).values({ key: "waAgentTestRunning", value: Date.now() }).onConflictDoUpdate({ target: settings.key, set: { value: Date.now() } });
  const { runAgentTests } = await import("@/lib/wa-agent-test");
  const run = await runAgentTests().finally(() => db.delete(settings).where(eq(settings.key, "waAgentTestRunning")));
  await audit("whatsapp_agent_tested", "settings", null, { passed: run.passed, total: run.total }, user.id);
  revalidatePath("/admin/whatsapp/test");
}
