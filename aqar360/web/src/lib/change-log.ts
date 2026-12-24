// The admin's change log: reads the audit rows and turns them into plain lines (who, what, old → new, where, the message that asked).
import { and, desc, eq, gte, ilike, inArray, lt, notInArray, or, type SQL, sql } from "drizzle-orm";

import { actionLabel, fieldLabel, LOG_ACTIONS, type LogKind, MONEY_FIELDS, PRICE_FIELDS, word } from "@/admin/log-labels";
import type { AdminLang } from "@/admin/i18n";
import { dateTime } from "@/admin/format";
import { db } from "@/db";
import { agreements, areas, auditLog, contacts, employees, invoices, kbArticles, marketingPlans, pages, planChannels, planOrders, projects, properties, requests, serviceJobs, users, activities, agentSources, agentQuestions } from "@/db/schema";

import { STAGE_NAMES } from "./plan-orders";

export const LOG_VIAS = ["admin", "whatsapp", "website", "system"] as const;
export type LogVia = (typeof LOG_VIAS)[number];
export type LogFilter = { who?: string; via?: LogVia; kind?: LogKind; from?: Date; to?: Date; before?: number; limit?: number };
export type LogRow = { id: number; at: Date; who: string; via: LogVia; label: string; item: string; href: string | null; lines: { field: string; from: string; to: string }[]; note: string; said: string };

const actionsOf = (kind: LogKind) => Object.entries(LOG_ACTIONS).filter(([, l]) => l[0] === kind).map(([a]) => a);
const NOT_CHANGES = actionsOf("access");
const priceTouched = sql`exists (select 1 from jsonb_object_keys(case when jsonb_typeof(${auditLog.data}->'after') = 'object' then ${auditLog.data}->'after' else '{}'::jsonb end) k where k in (${sql.join(PRICE_FIELDS.map((f) => sql`${f}`), sql`, `)}))`;

function where(f: LogFilter): SQL | undefined {
  const kind = f.kind === "prices" ? or(priceTouched, inArray(auditLog.action, ["plan_price_changed", "plan_order_price", "wa_admin_listing_price"]))
    : f.kind === "access" ? or(inArray(auditLog.action, NOT_CHANGES), ilike(auditLog.action, "ai\\_%")) : f.kind ? inArray(auditLog.action, actionsOf(f.kind))
    : and(notInArray(auditLog.action, NOT_CHANGES), sql`${auditLog.action} not like 'ai\\_%'`);
  const id = Number(f.who);
  const who = !f.who ? undefined : Number.isInteger(id) && id > 0 ? or(eq(auditLog.userId, id), and(sql`${auditLog.userId} is null`, eq(auditLog.via, "admin"), sql`${auditLog.byName} = (select name from users where id = ${id})`)) : and(sql`${auditLog.userId} is null`, eq(auditLog.byName, f.who));
  return and(kind, who, f.via ? eq(auditLog.via, f.via) : undefined, f.from ? gte(auditLog.at, f.from) : undefined, f.to ? lt(auditLog.at, f.to) : undefined, f.before ? lt(auditLog.id, f.before) : undefined);
}

/** Everyone who appears in the log: staff by id, and the names of the people who wrote on WhatsApp. */
export async function logPeople() {
  const [staff, others] = await Promise.all([db.select({ id: users.id, name: users.name }).from(users).orderBy(users.name),
    db.selectDistinct({ name: auditLog.byName }).from(auditLog).where(and(sql`${auditLog.userId} is null`, sql`${auditLog.byName} <> ''`))]);
  const names = new Set(staff.map((s) => s.name));
  return [...staff.map((s) => ({ key: String(s.id), name: s.name })), ...others.filter((o) => !names.has(o.name)).map((o) => ({ key: o.name, name: o.name }))];
}

const SHOWN = 50;
export async function changeLog(filter: LogFilter, lang: AdminLang): Promise<{ rows: LogRow[]; next: number | null }> {
  const limit = filter.limit ?? SHOWN;
  const raw = await db.select({ e: auditLog, name: users.name }).from(auditLog).leftJoin(users, eq(auditLog.userId, users.id))
    .where(where(filter)).orderBy(desc(auditLog.id)).limit(limit + 1);
  const list = raw.slice(0, limit);
  const item = await itemNames(list.map((r) => r.e), lang);
  const ar = lang === "ar";
  // Fields that hold an id are shown by name.
  const [staff, areaRows] = await Promise.all([db.select({ id: users.id, name: users.name }).from(users), db.select({ id: areas.id, ar: areas.nameAr, en: areas.nameEn }).from(areas)]);
  const projectNames = (await db.select({ id: projects.id, ar: projects.nameAr, en: projects.nameEn }).from(projects)).map((x) => ({ id: x.id, name: (ar && x.ar) || x.en }));
  const person = (v: unknown) => staff.find((s) => s.id === Number(v))?.name ?? (v == null ? "" : `#${v}`);
  const area = (v: unknown) => { const a = areaRows.find((x) => x.id === Number(v)); return a ? (ar ? a.ar : a.en) : v == null ? "" : `#${v}`; };
  const empty = ar ? "فارغ" : "empty";
  const text = (key: string, v: unknown): string => {
    if (v == null || v === "") return empty;
    if (key === "assignedTo") return person(v);
    if (key === "areaId") return area(v);
    if (key === "projectId") return projectNames.find((x) => x.id === Number(v))?.name ?? `#${v}`;
    if (key === "areaIds" && Array.isArray(v)) return v.map(area).join(ar ? "، " : ", ") || empty;
    if (key === "stage") return STAGE_NAMES[v as keyof typeof STAGE_NAMES]?.[lang] ?? String(v);
    if (typeof v === "boolean") return v ? (ar ? "نعم" : "Yes") : (ar ? "لا" : "No");
    if (MONEY_FIELDS.has(key) && Number.isFinite(Number(v))) return `${new Intl.NumberFormat("en", { maximumFractionDigits: 3 }).format(Number(v))} ${ar ? "ر.ع" : "OMR"}`;
    if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v) ? dateTime(v, lang) : word(v, lang);
    if (key === "viewingDays") return String(v);
    if (Array.isArray(v) && v.every((x) => typeof x !== "object")) return v.map((x) => word(String(x), lang)).join(ar ? "، " : ", ") || empty;
    if (key === "features" && Array.isArray(v)) return v.map((x) => (x as { ar?: string; en?: string; public?: boolean })).map((x) => `${(ar ? x.ar : x.en) || x.ar || x.en}${x.public === false ? (ar ? " (داخلي)" : " (internal)") : ""}`).join(ar ? "، " : ", ");
    if (Array.isArray(v)) return ar ? `${v.length} عناصر` : `${v.length} items`;
    return typeof v === "object" ? Object.entries(v).map(([k, x]) => `${word(k, lang)}: ${word(String(x ?? ""), lang)}`).join(ar ? "، " : ", ") : String(v);
  };
  const rows = list.map(({ e, name }): LogRow => {
    const d = e.data as Record<string, unknown>;
    const before = (d.before ?? {}) as Record<string, unknown>, after = (d.after ?? {}) as Record<string, unknown>;
    // Rows from before the change log kept the values under other names.
    const old: Record<string, unknown> = {}, now: Record<string, unknown> = {};
    if (e.action === "request_status" && d.to) { old.status = d.from; now.status = d.to; }
    if (e.action.startsWith("request_") && e.action !== "request_status" && typeof d.to === "number") { old.assignedTo = d.from; now.assignedTo = d.to; }
    const wa = e.action === "wa_admin_listing_price" && !d.after;
    if (wa) { if (d.rentTo) { old.rentPrice = d.rentFrom; now.rentPrice = d.rentTo; } if (d.saleTo) { old.salePrice = d.saleFrom; now.salePrice = d.saleTo; } }
    if (e.action === "wa_admin_listing_status" && !d.after) { old.status = d.from; now.status = d.to; }
    const was = { ...old, ...before }, is = { ...now, ...after };
    const created = !d.before && !Object.keys(old).length;
    const lines = Object.keys(is).map((k) => ({ field: fieldLabel(k, lang), from: created ? "" : text(k, was[k]), to: text(k, is[k]) }));
    const amount = d.amount != null && !lines.length ? text("amount", d.amount) : "";
    const due = d.due ? dateTime(String(d.due), lang) : "";
    const extra = [d.type && word(String(d.type), lang), d.result && word(String(d.result), lang), d.scope && word(String(d.scope), lang), d.customer, d.name].filter((x) => typeof x === "string" && x);
    // A package change already shows old → new; its English summary is only for changes without fields.
    const note = [...extra, due, amount, e.entity === "plan" || e.entity === "channel" || e.entity === "price" || e.entity === "money" ? (/^Undone:/.test(String(d.text ?? "")) ? (ar ? "تراجع عن تغيير سابق" : "Undid an earlier change") : lines.length ? "" : d.text) : d.text ?? d.title,
      typeof d.customers === "number" ? (ar ? `أُرسل إلى ${d.customers} من العملاء` : `Sent to ${d.customers} customer${d.customers === 1 ? "" : "s"}`) : "", d.input ? JSON.stringify(d.input) : ""].filter(Boolean).join(" · ");
    return { id: e.id, at: e.at, who: name ?? (e.byName || ""), via: e.via, label: actionLabel(e.action, lang), ...(item.get(`${e.entity}:${e.entityId}`) ?? { item: "", href: null }), lines, note, said: e.said ?? "" };
  });
  return { rows, next: raw.length > limit ? list[list.length - 1].e.id : null };
}

/** The name and page of each logged item: the property's code, the customer's name, the order's number… */
async function itemNames(rows: (typeof auditLog.$inferSelect)[], lang: AdminLang) {
  const out = new Map<string, { item: string; href: string | null }>();
  const ar = lang === "ar";
  const ids = (entity: string) => [...new Set(rows.filter((r) => r.entity === entity && /^\d+$/.test(r.entityId ?? "")).map((r) => Number(r.entityId)))];
  const put = (entity: string, id: number | string, item: string, href: string | null = null) => out.set(`${entity}:${id}`, { item, href });
  const some = async <T>(entity: string, load: (list: number[]) => Promise<T[]>, use: (row: T) => void) => { const list = ids(entity); if (list.length) (await load(list)).forEach(use); };
  await Promise.all([
    some("property", (l) => db.select({ id: properties.id, code: properties.code, kind: properties.kind }).from(properties).where(inArray(properties.id, l)), (p) => put("property", p.id, `${p.code} · ${word(p.kind, lang)}`, `/admin/properties/${p.id}`)),
    some("project", (l) => db.select({ id: projects.id, en: projects.nameEn, a: projects.nameAr }).from(projects).where(inArray(projects.id, l)), (p) => put("project", p.id, (ar && p.a) || p.en, `/admin/projects/${p.id}`)),
    some("contact", (l) => db.select({ id: contacts.id, name: contacts.name }).from(contacts).where(inArray(contacts.id, l)), (c) => put("contact", c.id, c.name, `/admin/customers/${c.id}`)),
    some("request", (l) => db.select({ id: requests.id, number: requests.number, name: contacts.name }).from(requests).innerJoin(contacts, eq(requests.contactId, contacts.id)).where(inArray(requests.id, l)), (r) => put("request", r.id, `${r.number} · ${r.name}`, `/admin/requests/${r.id}`)),
    some("activity", (l) => db.select({ id: activities.id, name: contacts.name, code: properties.code }).from(activities).innerJoin(contacts, eq(activities.contactId, contacts.id)).leftJoin(properties, eq(activities.propertyId, properties.id)).where(inArray(activities.id, l)), (a) => put("activity", a.id, [a.name, a.code].filter(Boolean).join(" · "), "/admin/calendar")),
    some("invoice", (l) => db.select({ id: invoices.id, number: invoices.number }).from(invoices).where(inArray(invoices.id, l)), (i) => put("invoice", i.id, i.number, `/admin/invoices/${i.id}`)),
    some("job", (l) => db.select({ id: serviceJobs.id, number: serviceJobs.number, title: serviceJobs.title }).from(serviceJobs).where(inArray(serviceJobs.id, l)), (j) => put("job", j.id, `${j.number} · ${j.title}`, `/admin/jobs/${j.id}`)),
    some("agreement", (l) => db.select({ id: agreements.id, number: agreements.number }).from(agreements).where(inArray(agreements.id, l)), (a) => put("agreement", a.id, a.number, `/admin/agreements/${a.id}`)),
    some("user", (l) => db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, l)), (u) => put("user", u.id, u.name, "/admin/users")),
    some("employee", (l) => db.select({ id: employees.id, name: employees.name }).from(employees).where(inArray(employees.id, l)), (e) => put("employee", e.id, e.name, `/admin/hr/employees/${e.id}`)),
    some("area", (l) => db.select({ id: areas.id, a: areas.nameAr, en: areas.nameEn }).from(areas).where(inArray(areas.id, l)), (a) => put("area", a.id, ar ? a.a : a.en, `/admin/site/areas/${a.id}`)),
    some("page", (l) => db.select({ id: pages.id, a: pages.titleAr, en: pages.titleEn }).from(pages).where(inArray(pages.id, l)), (p) => put("page", p.id, ar ? p.a : p.en, `/admin/site/pages/${p.id}`)),
    some("kb_article", (l) => db.select({ id: kbArticles.id, title: kbArticles.title }).from(kbArticles).where(inArray(kbArticles.id, l)), (k) => put("kb_article", k.id, k.title, `/admin/kb/${k.id}`)),
    some("plan_order", (l) => db.select({ id: planOrders.id, number: planOrders.number }).from(planOrders).where(inArray(planOrders.id, l)), (o) => put("plan_order", o.id, o.number, `/admin/plans/orders/${o.id}`)),
    some("agent_source", (l) => db.select({ id: agentSources.id, name: agentSources.name }).from(agentSources).where(inArray(agentSources.id, l)), (s) => put("agent_source", s.id, s.name, "/admin/agents/sources")),
    some("agent_question", (l) => db.select({ id: agentQuestions.id, q: agentQuestions.question }).from(agentQuestions).where(inArray(agentQuestions.id, l)), (q) => put("agent_question", q.id, q.q.slice(0, 120), "/admin/whatsapp/questions")),
  ]);
  if (rows.some((r) => ["plan", "price", "channel", "terms"].includes(r.entity))) {
    const [plans, channels] = await Promise.all([db.select().from(marketingPlans), db.select().from(planChannels)]);
    const plan = (key: string) => { const p = plans.find((x) => x.key === key); return p ? (ar ? p.nameAr : p.nameEn) : key; };
    for (const r of rows) {
      const key = r.entityId ?? "";
      if (r.entity === "plan") put("plan", key, plan(key), "/admin/plans?tab=plans");
      if (r.entity === "channel") { const c = channels.find((x) => x.key === key); put("channel", key, c ? (ar ? c.nameAr : c.nameEn) : key, "/admin/plans?tab=channels"); }
      if (r.entity === "price") { const [p, purpose, days] = key.split(":"); put("price", key, `${plan(p)} · ${word(purpose, lang)} · ${days} ${ar ? "يوم" : "days"}`, "/admin/plans?tab=prices"); }
      if (r.entity === "terms") put("terms", key, `${ar ? "اتفاقية" : "Agreement"} · ${word(key, lang)}`, "/admin/plans?tab=terms");
    }
  }
  return out;
}
