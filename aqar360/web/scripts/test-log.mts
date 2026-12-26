// The change log on the TEST database: WhatsApp changes carry the sender's name, their words and old → new values; every
// change in the code is logged and has a plain label; private values are never written. npm run test:log
import "./test-guard.mts";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";

import { actionLabel, LOG_ACTIONS } from "@/admin/log-labels";
import { db } from "@/db";
import { auditLog, contacts, planChanges, planPrices, properties, settings, users, waMessages } from "@/db/schema";
import { actor, asActor, changes } from "@/lib/actor";
import { audit, auditChange, settingsNow } from "@/lib/auth";
import { changeLog, logPeople } from "@/lib/change-log";
import { runAdminTool } from "@/lib/wa-admin";
import { adminMessage, type ChatResponse } from "@/lib/wa-agent";
import { handleWebhook } from "@/lib/whatsapp";

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${JSON.stringify(detail).slice(0, 600)}` : ""}`); if (!ok) failures++; };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => (String(input).startsWith("https://graph.facebook.com/")
  ? new Response(JSON.stringify({ messages: [{ id: `wamid.${Math.random()}` }] }), { status: 200 }) : realFetch(input, init))) as typeof fetch;

// ---- 1. The code itself: nothing changes the database without a line in the log, and every line has a label -----------------
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
const all = files("src").map((f) => [f, readFileSync(f, "utf8")] as const);
// Not changes to the business: language of one's own screen, a sign-in key not yet confirmed, helpers whose caller logs.
const EXEMPT = new Set(["setLanguage", "startMfa", "billDetails", "setCoverFor", "markFirstResponse", "submitBrief", "approveJob", "requestChanges", "fileAction", "afterSent"]);
const silent = all.filter(([, s]) => /["']use server["']/.test(s)).flatMap(([f, s]) => s.split(/(?=^\s*(?:export )?async function )/m).flatMap((part) => {
  const name = part.match(/^\s*(?:export )?async function (\w+)/)?.[1];
  return name && !EXEMPT.has(name) && /\b(db|tx)\s*\.\s*(insert|update|delete)\(/.test(part) && !/\baudit(Change)?\(/.test(part) ? [`${f}:${name}`] : [];
}));
check("every action that changes something writes to the log", silent.length === 0, silent);
// An admin action with no log call of its own must be on this list: what it calls writes the line, or it changes nothing. (Found job notes and campaign reports missing.)
const REVIEWED = new Set([...EXEMPT, "saveText" /* (changeRecord writes the line) */, "changeViewing", "markAll", "login", "createAgreementForm", "resendAgreement", "aiExtractRequest", "aiDescribeProperty", "aiAsk", "aiDraftReply", "aiCustomerSummary",
  "aiReadId", "aiSocial", "approveRefund", "rejectRefund", "uploadClaimReceipt", "approveClaim", "rejectClaim", "rematch", "listingLabel", "saveIntegrationForm", "saveAndTestIntegrationForm", "restoreTemplate",
  "uploadReceipt", "savePlan", "savePrices", "saveMoney", "saveChannel", "saveTerms", "putTermsInForce", "undoPlanChange", "moveOrderAction", "closeOrderAction", "filesAction", "costAction", "orderPriceAction",
  "taskAction", "adviceAction", "reportAction", "newReportAction", "sendReportAction", "proposalAction", "sendProposalAction", "intakePrices", "pointOfLink" /* (only reads where a map link points) */]);
const unseen = all.filter(([f, s]) => f.includes("app/admin/") && /["']use server["']/.test(s)).flatMap(([f, s]) => {
  const whole = /^\s*["']use server["']/.test(s);
  return s.split(/(?=^(?:export )?(?:async )?function )/m).flatMap((part) => {
    const m = part.match(/^(export )?async function (\w+)/);
    return m && (whole ? m[1] : /["']use server["']/.test(part)) && !/\baudit(Change)?\(/.test(part) && !REVIEWED.has(m[2]) ? [`${f}:${m[2]}`] : [];
  });
});
check("every admin action logs, or is on the reviewed list", unseen.length === 0, unseen);
// The package functions those actions call: each writes a line itself, except helpers whose caller does.
const HELPERS = new Set(["lockPrice", "ensureProperty", "addTasks", "cancelGoneViewings", "setTermsInForce"]);
const quiet = all.filter(([f]) => /lib\/(plans|plan-orders|plan-proposals)\.ts$/.test(f)).flatMap(([, s]) => s.split(/(?=^(?:export )?async function )/m).flatMap((part) => {
  const name = part.match(/^(?:export )?async function (\w+)/)?.[1];
  return name && !HELPERS.has(name) && /\b(db|tx)\s*\.\s*(insert|update|delete)\(/.test(part) && !/\b(audit|auditChange|log|addOrderEvent)\(/.test(part) ? [name] : [];
}));
check("every package change writes a line", quiet.length === 0, quiet);
const used = new Set(all.flatMap(([, s]) => [...s.matchAll(/\baudit(?:Change)?\(([^,]+),/g)].flatMap((m) => [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]))));
check("every logged action has a label in both languages", used.size > 100 && [...used].every((a) => LOG_ACTIONS[a]), [...used].filter((a) => !LOG_ACTIONS[a]));
const steps = [...new Set(all.flatMap(([, s]) => [...s.matchAll(/\baddOrderEvent\([^,]+, "([a-z_]+)"/g)].map((m) => m[1])))].filter((k) => k !== "price_set" && k !== "stage" && !LOG_ACTIONS[`plan_order_${k}`]);
check("every step of a package order has a label", steps.length === 0, steps);
check("labels are complete", Object.values(LOG_ACTIONS).every(([, en, ar]) => en && /[\u0600-\u06FF]/.test(ar)));

// ---- 2. Old and new values ---------------------------------------------------------------------------------------------------
check("only what changed is kept", JSON.stringify(changes({ a: 1, b: "x", c: null }, { a: 1, b: "y", c: "" })) === JSON.stringify({ before: { b: "x" }, after: { b: "y" } }));
check("400 and \"400.000\" are the same price", changes({ rentPrice: "400.000" }, { rentPrice: 400 }) === null);
check("the same list with its keys in another order is no change", changes({ features: [{ ar: "x", id: "1" }] }, { features: [{ id: "1", ar: "x" }] }) === null);
check("private values are hidden", !JSON.stringify(changes({ idNumber: "111222", basicSalary: 500 }, { idNumber: "333444", basicSalary: 650 })).match(/111222|333444|500|650/));
const long = "ا".repeat(900);
check("a change at the end of a long text is still visible", String(changes({ body: `${long} قديم` }, { body: `${long} جديد` })?.after.body).endsWith("جديد"));

const [last] = await db.select({ id: auditLog.id }).from(auditLog).orderBy(desc(auditLog.id)).limit(1);
const start = last?.id ?? 0;
const tag = `lg${Date.now().toString(36)}`;
const phone = `+9689${String(Date.now()).slice(-7)}`;
const KEYS = ["waBotEnabled", "waAdminPhone", "waBotAdminRules", "waBotModel", "viewingStart", "viewingEnd", "viewingDays", "viewingBlocks"];
const had = await db.select().from(settings).where(inArray(settings.key, KEYS));
const set = (key: string, value: unknown) => db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
const [prop] = await db.insert(properties).values({ code: `T-${tag}`, kind: "Villa", purpose: "rent", rentPrice: 850, status: "available", public: true, verified: true }).returning();
const [staff] = await db.insert(users).values({ name: `Staff ${tag}`, email: `${tag}@example.com`, passwordHash: "x" }).returning();
const pricesBefore = await db.select().from(planPrices);
let n = 0;
type Out = { text?: string; tools?: { name: string; input: Record<string, unknown> }[] };
const says = async (text: string, ...turns: Out[]) => {
  const { admin } = await handleWebhook({ entry: [{ changes: [{ field: "messages", value: { contacts: [{ wa_id: phone.slice(1), profile: { name: `Said ${tag}` } }],
    messages: [{ from: phone.slice(1), id: `wamid.${tag}.${++n}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }] } }] }] });
  let i = 0;
  const chat = async (): Promise<ChatResponse> => { const t = turns[Math.min(i++, turns.length - 1)]; return { choices: [{ finish_reason: "stop", message: { content: t.text ?? null,
    ...(t.tools ? { tool_calls: t.tools.map((x, k) => ({ id: `c${i}${k}`, type: "function" as const, function: { name: x.name, arguments: JSON.stringify(x.input) } })) } : {}) } }] } as ChatResponse; };
  return adminMessage(admin[0].contactId, admin[0].messageId, null, { chat });
};
const since = async () => (await changeLog({ limit: 100 }, "ar")).rows.filter((r) => r.id > start);
try {
  await set("waAdminPhone", phone); await set("waBotModel", "test/model"); await set("waBotAdminRules", "");

  // ---- 3. WhatsApp: name, words, old → new -----------------------------------------------------------------------------------
  await says(`غير سعر ${prop.code} إلى 900`, { tools: [{ name: "set_listing_price", input: { code: prop.code, rent_price: 900 } }] }, { text: "تم، غيرت السعر إلى 900 ريال." });
  let [top] = await since();
  check("price by WhatsApp: name, old and new price, and the message", top?.who === `Said ${tag}` && top.via === "whatsapp" && top.item.startsWith(prop.code) && top.lines[0]?.from === "850 ر.ع" && top.lines[0]?.to === "900 ر.ع" && top.said === `غير سعر ${prop.code} إلى 900`, top);
  await says("خل الوكيل يتكلم بأسلوب مختصر", { tools: [{ name: "add_instruction", input: { kind: "instruction", text: "تكلم بأسلوب مختصر" } }] }, { text: "تم، حفظت القاعدة رقم 1." });
  [top] = await since();
  check("tone by WhatsApp: the rule and who asked for it", top?.who === `Said ${tag}` && top.note === "تكلم بأسلوب مختصر" && top.label === "أضاف قاعدة للوكيل", top);
  await says("غير سعر الباقة الأساسية للبيع 30 يوم إلى 345", { tools: [{ name: "set_plan_price", input: { plan: "basic", purpose: "sale", days: "30", total: 345 } }] }, { text: "تم، غيرت السعر إلى 345 ريال." });
  top = (await since()).find((r) => r.label === actionLabel("plan_price_changed", "ar"))!;
  check("package price by WhatsApp: name and new price", top?.who === `Said ${tag}` && top.via === "whatsapp" && top.lines.some((l) => l.to === "345 ر.ع") && /بيع · 30 يوم/.test(top.item), top);
  await says("وقف الوكيل", { tools: [{ name: "set_agent", input: { on: false } }] }, { text: "تم، أوقفت الوكيل." });
  await says("خل المعاينات من 11 إلى 16", { tools: [{ name: "set_viewing_hours", input: { start: 11, end: 16 } }] }, { text: "تم." });
  const labels = (await since()).filter((r) => r.who === `Said ${tag}`).map((r) => r.label);
  check("agent on/off and viewing hours by WhatsApp are logged", [actionLabel("wa_admin_agent_switched", "ar"), actionLabel("wa_admin_viewing_hours", "ar")].every((l) => labels.includes(l)), labels);
  const count = (await since()).length;
  await says("كم عقار عندنا؟", { tools: [{ name: "our_listings", input: {} }] }, { text: "عندك عقارات متاحة." });
  check("a question changes nothing, so nothing is logged", (await since()).length === count);
  await runAdminTool("set_listing_status", { code: prop.code, status: "rented" });
  check("the name is not carried over to work outside the message", actor() === undefined && (await since())[0].who === "Admin");
  // Two people at the same moment never mix.
  await Promise.all(["Ali", "Mona"].map((name) => asActor({ via: "whatsapp", name: `${name} ${tag}`, said: name }, async () => { await new Promise((r) => setTimeout(r, 20)); await audit("wa_admin_rule_added", "setting", null, { text: name }); })));
  const two = (await since()).slice(0, 2);
  check("two people at once keep their own names", two.every((r) => r.who === `${r.note} ${tag}` && r.said === r.note), two);

  // ---- 4. CRM: the staff member, old → new; filters ----------------------------------------------------------------------------
  await auditChange("property_updated", "property", prop.id, { rentPrice: 900, status: "rented" }, { rentPrice: 950, status: "available" }, staff.id);
  [top] = await since();
  check("CRM edit: the staff member's name, price and status in words", top.who === staff.name && top.via === "admin" && top.lines.map((l) => `${l.from}>${l.to}`).sort().join("|") === "900 ر.ع>950 ر.ع|مؤجر>متاح", top);
  await auditChange("property_updated", "property", prop.id, { rentPrice: 950 }, { rentPrice: 950 }, staff.id);
  check("saving without a change adds no line", (await since())[0].id === top.id);
  const rows = [{ key: "waBotInstructions", value: "كن رسميا" }];
  const now = await settingsNow(rows);
  await auditChange("whatsapp_agent_settings", "settings", null, now.before, now.after, staff.id);
  check("agent tone changed in the CRM shows the new text", (await since())[0].lines.some((l) => l.field === "التعليمات والأسلوب" && l.to.includes("كن رسميا")), (await since())[0]);
  await audit("login", "user", staff.id, {}, staff.id);
  check("sign-ins stay out of the change list but can be shown", !(await since()).some((r) => r.label === "سجّل الدخول") && (await changeLog({ kind: "access", who: String(staff.id) }, "ar")).rows[0]?.label === "سجّل الدخول");
  const only = async (f: Parameters<typeof changeLog>[0]) => (await changeLog({ limit: 100, ...f }, "en")).rows.filter((r) => r.id > start);
  check("filter by person", (await only({ who: String(staff.id) })).every((r) => r.who === staff.name) && (await only({ who: `Said ${tag}` })).length >= 5 && (await logPeople()).some((p) => p.key === `Said ${tag}`));
  check("filter by place", (await only({ via: "whatsapp" })).every((r) => r.via === "whatsapp") && (await only({ via: "admin" })).every((r) => r.via === "admin"));
  const prices = await only({ kind: "prices" });
  check("filter prices: CRM, WhatsApp and package prices only", prices.length === 3 && prices.every((r) => r.lines.some((l) => /OMR/.test(l.to))), prices.map((r) => r.label));
  check("filter by day", (await only({ from: new Date(Date.now() + 86_400_000) })).length === 0);
  const page = await changeLog({ limit: 2 }, "en"), next = await changeLog({ limit: 2, before: page.next! }, "en");
  check("older pages continue without a gap or repeat", page.rows.length === 2 && next.rows[0].id < page.rows[1].id);
} finally {
  await db.delete(auditLog).where(gt(auditLog.id, start));
  await db.delete(planChanges).where(sql`${planChanges.byName} like ${`%${tag}%`}`);
  await db.delete(planPrices); if (pricesBefore.length) await db.insert(planPrices).values(pricesBefore);
  await db.delete(settings).where(inArray(settings.key, KEYS)); if (had.length) await db.insert(settings).values(had);
  const [c] = await db.select().from(contacts).where(eq(contacts.phone, phone));
  if (c) { await db.delete(waMessages).where(eq(waMessages.contactId, c.id)); await db.delete(contacts).where(eq(contacts.id, c.id)); }
  await db.delete(properties).where(eq(properties.id, prop.id)); await db.delete(users).where(and(eq(users.id, staff.id), eq(users.email, `${tag}@example.com`)));
}
console.log(failures ? `\n${failures} failed` : "\nAll change log checks passed");
process.exit(failures ? 1 : 0);
