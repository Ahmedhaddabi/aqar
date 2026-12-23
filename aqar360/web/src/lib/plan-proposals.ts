// A proposal: a marketing order that staff prepare for an owner. It becomes a normal order the moment the owner accepts
// the price and the agreement on their page, so payment, details, reports and renewal work exactly as for the website form.
import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { areas, contacts, PLAN_DAYS, type PlanKey, planOrders, type PlanProposal, type PlanPurpose, planReports, properties, requests, settings } from "@/db/schema";

import { audit } from "./auth";
import { normalizePhone } from "./intake";
import { addOrderEvent, names, type Order, orderById, tellOwner } from "./plan-orders";
import { publicPlans } from "./plans";

const DAY = 86_400_000;
const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const day = (n: number) => new Date(Date.now() + 4 * 3_600_000 + n * DAY).toISOString().slice(0, 10);

export type OwnerChoice = { value: string; kind: "property" | "request"; label: { ar: string; en: string }; purpose: PlanPurpose; owner: string; phone: string; report: PastReport | null };
export type PastReport = { id: number; from: string; to: string; views: number; messages: number };

/** Whose property it can be about: our listings, and owners who asked us to sell or let. */
export async function ownerChoices(): Promise<OwnerChoice[]> {
  const [props, asks, reports] = await Promise.all([
    db.select({ p: properties, a: areas }).from(properties).leftJoin(areas, eq(properties.areaId, areas.id)).where(and(isNull(properties.projectId), inArray(properties.status, ["available", "reserved", "hidden"]))).orderBy(desc(properties.updatedAt)).limit(200),
    db.select({ r: requests, c: contacts }).from(requests).innerJoin(contacts, eq(requests.contactId, contacts.id)).where(and(eq(requests.kind, "listing"), ne(requests.status, "closed"), isNotNull(contacts.phone))).orderBy(desc(requests.id)).limit(100),
    db.select({ r: planReports, propertyId: planOrders.propertyId }).from(planReports).innerJoin(planOrders, eq(planReports.orderId, planOrders.id)).where(isNotNull(planOrders.propertyId)).orderBy(desc(planReports.toDate)),
  ]);
  const past = (propertyId: number): PastReport | null => {
    const x = reports.find((r) => r.propertyId === propertyId)?.r;
    return x ? { id: x.id, from: x.fromDate, to: x.toDate, views: x.channels.reduce((n, c) => n + (c.views ?? 0), 0), messages: x.channels.reduce((n, c) => n + (c.messages ?? 0), 0) } : null;
  };
  return [
    ...props.map(({ p, a }) => ({ value: `p${p.id}`, kind: "property" as const, label: { ar: `${p.code} · ${a?.nameAr ?? p.title}`, en: `${p.code} · ${a?.nameEn ?? p.title}` }, purpose: (p.purpose === "rent" ? "rent" : "sale") as PlanPurpose,
      owner: p.ownerName ?? "", phone: p.ownerPhone ?? "", report: past(p.id) })),
    ...asks.map(({ r, c }) => ({ value: `r${r.id}`, kind: "request" as const, label: { ar: `${r.number} · ${c.name}`, en: `${r.number} · ${c.name}` }, purpose: (r.subtype === "Let" ? "rent" : "sale") as PlanPurpose, owner: c.name, phone: c.phone ?? "", report: null })),
  ];
}

export type ProposalInput = { about: string; name: string; phone: string; language: "ar" | "en"; plan: PlanKey; purpose: PlanPurpose; days: number; total: number; note: string; validDays: number; withReport: boolean };
type Made = { ok: true; id: number } | { ok: false; error: "owner" | "price" | "plan" | "property" };

export async function createProposal(input: ProposalInput, by: { name: string; userId: number }): Promise<Made> {
  const phone = normalizePhone(input.phone);
  if (input.name.trim().length < 2 || !phone) return { ok: false, error: "owner" };
  if (!(Number.isFinite(input.total) && input.total > 0 && input.total < 1_000_000)) return { ok: false, error: "price" };
  if (!(PLAN_DAYS as readonly number[]).includes(input.days)) return { ok: false, error: "plan" };
  const plan = (await publicPlans(input.language)).find((p) => p.key === input.plan);
  if (!plan) return { ok: false, error: "plan" };
  const id = Number(input.about.slice(1));
  const [prop] = input.about[0] === "p" ? await db.select({ p: properties, a: areas }).from(properties).leftJoin(areas, eq(properties.areaId, areas.id)).where(eq(properties.id, id || 0)) : [];
  const [asked] = input.about[0] === "r" ? await db.select().from(requests).where(and(eq(requests.id, id || 0), eq(requests.kind, "listing"))) : [];
  if (!prop && !asked) return { ok: false, error: "property" };

  const [known] = asked ? await db.select().from(contacts).where(eq(contacts.id, asked.contactId)) : await db.select().from(contacts).where(eq(contacts.phone, phone)).limit(1);
  const contact = known ?? (await db.insert(contacts).values({ name: input.name.trim().slice(0, 120), phone, language: input.language, source: "Proposal" }).returning())[0];
  if (!known) await audit("customer_created_by_staff", "contact", contact.id, { source: "Proposal" }, by.userId);
  const price = prop ? (input.purpose === "rent" ? prop.p.rentPrice : prop.p.salePrice) : asked?.budgetMax ?? null;
  // The owner's files and messages hang on a request, as they do for an order from the website.
  let requestId = asked?.id;
  if (!requestId) {
    const [setting] = await db.select().from(settings).where(eq(settings.key, "requestValidDays"));
    const [r] = await db.insert(requests).values({ number: sql`'REQ-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('request_number_seq')::text, 5, '0')`, kind: "listing", subtype: input.purpose === "rent" ? "Let" : "Sell",
      contactId: contact.id, propertyType: prop!.p.kind, areaIds: prop!.p.areaId ? [prop!.p.areaId] : [], budgetMax: price, notes: `Marketing proposal for ${prop!.p.code}`, language: input.language, status: "contacted",
      firstResponseAt: new Date(), assignedTo: by.userId, sourceChannel: "Proposal", details: { entered_by_staff: true }, expiresOn: sql`(current_date + ${Number(setting?.value) || 90}::int)` }).returning({ id: requests.id });
    requestId = r.id;
    await audit("request_created_by_staff", "request", requestId, { source: "Proposal" }, by.userId);
  }
  // Results of an earlier campaign may only be shown to the same owner.
  const [report] = prop && input.withReport ? await db.select({ id: planReports.id }).from(planReports).innerJoin(planOrders, eq(planReports.orderId, planOrders.id))
    .where(and(eq(planOrders.propertyId, prop.p.id), eq(planOrders.contactId, contact.id))).orderBy(desc(planReports.toDate)).limit(1) : [];
  const proposal: PlanProposal = { note: input.note.trim().slice(0, 1000), validUntil: day(Math.min(Math.max(Math.round(input.validDays) || 7, 1), 60)), by: by.name, reportId: report?.id ?? null };
  const ar = input.language === "ar";
  const [order] = await db.insert(planOrders).values({ number: sql`'AQ-O-' || lpad(nextval('plan_order_number_seq')::text, 4, '0')`, contactId: contact.id, requestId, propertyId: prop?.p.id ?? null,
    planKey: input.plan, purpose: input.purpose, days: input.days, language: input.language, total: r3(input.total), proposal,
    snapshot: { name: plan.name, features: plan.features, paid: names(plan.paid, input.purpose), published_on: names(plan.published_on, input.purpose), at: new Date().toISOString() },
    brief: { full_name: contact.name, property_type: prop?.p.kind ?? asked?.propertyType ?? "Other", location: "other", location_name: prop ? (ar ? prop.a?.nameAr : prop.a?.nameEn) ?? "" : String((asked?.details as { location_details?: string } | null)?.location_details ?? ""),
      asking_price: price ?? undefined, description: "" } }).returning();
  await addOrderEvent(order.id, "proposal", `${plan.name} · ${input.days} · ${r3(input.total)} OMR`, { by: by.name });
  return { ok: true, id: order.id };
}

/** Sends the link on WhatsApp (when the owner wrote to us in the last 24 hours) and by email. `told` says whether a message really went out. */
export async function sendProposal(orderId: number, by: string) {
  const order = await orderById(orderId);
  if (!order?.proposal || order.stage !== "new" || order.total == null) return { ok: false as const };
  const until = order.proposal.validUntil.split("-").reverse().join("/");
  const name = (order.snapshot as { name?: string }).name ?? order.planKey;
  const note = order.proposal.note ? `${order.proposal.note}\n` : "";
  const told = await tellOwner(order, order.language === "ar"
    ? `${note}جهزنا لك عرضا لتسويق عقارك: الباقة ${name}، ${order.days} يوما، ${order.total.toFixed(3)} ر.ع. العرض صالح حتى ${until}.`
    : `${note}We prepared a marketing offer for your property: ${name} package, ${order.days} days, OMR ${order.total.toFixed(3)}. It is valid until ${until}.`, "plan_update", `plan_proposal:${Date.now()}`);
  await db.update(planOrders).set({ proposal: { ...order.proposal, ...(told ? { sentAt: new Date().toISOString() } : {}), told }, updatedAt: new Date() }).where(eq(planOrders.id, orderId));
  await addOrderEvent(orderId, "proposal_sent", told ? "" : "no message could be sent: share the link yourself", { by });
  return { ok: true as const, told };
}

/** The first time the owner opens the page (not a link preview, not our own staff). */
export async function proposalSeen(order: Order, userAgent: string) {
  if (!order.proposal || order.proposal.viewedAt || order.stage !== "new" || /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack/i.test(userAgent)) return;
  await db.update(planOrders).set({ proposal: { ...order.proposal, viewedAt: new Date().toISOString() } }).where(and(eq(planOrders.id, order.id), eq(planOrders.stage, "new")));
  await addOrderEvent(order.id, "proposal_seen");
}

export async function reportById(id: number) {
  const [row] = await db.select({ r: planReports, o: planOrders, name: contacts.name, phone: contacts.phone, p: properties }).from(planReports).innerJoin(planOrders, eq(planReports.orderId, planOrders.id))
    .innerJoin(contacts, eq(planOrders.contactId, contacts.id)).leftJoin(properties, eq(planOrders.propertyId, properties.id)).where(eq(planReports.id, id));
  return row ?? null;
}
export async function listReports() {
  return db.select({ r: planReports, o: planOrders, name: contacts.name, code: properties.code }).from(planReports).innerJoin(planOrders, eq(planReports.orderId, planOrders.id))
    .innerJoin(contacts, eq(planOrders.contactId, contacts.id)).leftJoin(properties, eq(planOrders.propertyId, properties.id)).orderBy(desc(planReports.toDate), desc(planReports.id)).limit(200);
}
/** Campaigns that can have a report: they ran, or are running. */
export async function reportableOrders() {
  return db.select({ o: planOrders, name: contacts.name, code: properties.code, last: sql<string | null>`(select max(r.to_date)::text from plan_reports r where r.order_id = ${sql.raw('"plan_orders"."id"')})` }).from(planOrders).innerJoin(contacts, eq(planOrders.contactId, contacts.id)).leftJoin(properties, eq(planOrders.propertyId, properties.id))
    .where(or(isNotNull(planOrders.liveAt), eq(planOrders.stage, "live"))).orderBy(desc(planOrders.id)).limit(200);
}
