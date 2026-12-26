// Marketing orders from property owners: short form → agreement → payment → property details → our check → 24-hour match
// with our own customers → production → live → reports → end or renewal (client brief V5).
// The price, the agreement version and the package contents are copied into the order: later changes never touch it.
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  activities, areas, consents, contacts, expenses, invoices, marketListings, matches, OPEN_STATUSES, ORDER_STAGES, type OrderStage, PLAN_KEYS, PLAN_PURPOSES,
  planChannels, type PlanKey, planOrderEvents, planOrders, planOrderTasks, type PlanPurpose, planReports, planTerms, properties, requests, viewingFeedback,
} from "@/db/schema";

import { guessArea } from "./agent-web";
import { audit, auditChange } from "./auth";
import { planLink } from "./doc-link";
import { FORM_OPTIONS, type IntakeError, submitForm } from "./intake";
import { defaultVatRate, invoiceDesign } from "./invoice-design";
import { matchSupply } from "./matching";
import { sendMessage } from "./messages";
import { notify } from "./notify";
import { areaForText } from "./oman-places";
import { locationName, PLAN_LOCATIONS } from "./plan-locations";
import { approvedTerms, calcPrice, internalPlans, publicPlans, publishedPrice, refreshSite } from "./plans";
import { feedbackLines } from "./viewing-feedback";
import { recordOut, sendText, waReady, windowOpen } from "./whatsapp";

export type Order = typeof planOrders.$inferSelect;
type Lang = "ar" | "en";
const DAY = 86_400_000;
const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const slugs = PLAN_LOCATIONS.map((l) => l[0]) as unknown as [string, ...string[]];
export const PLAN_PROPERTY_TYPES = FORM_OPTIONS["Aqar Opportunity Intake"].property_type.filter((t) => t !== "Project");

export const STAGE_NAMES: Record<OrderStage, { ar: string; en: string }> = {
  new: { ar: "طلب جديد", en: "New order" }, awaiting_payment: { ar: "بانتظار الدفع", en: "Waiting for payment" },
  details: { ar: "بانتظار تفاصيل العقار", en: "Waiting for property details" }, review: { ar: "مراجعة التفاصيل", en: "Checking the details" },
  matching: { ar: "البحث بين عملائنا (24 ساعة)", en: "Checking our customers (24 hours)" }, production: { ar: "التصوير والتجهيز", en: "Filming and preparation" },
  live: { ar: "الحملة تعمل", en: "Campaign running" }, paused: { ar: "متوقف مؤقتا", en: "Paused" }, done: { ar: "مكتمل", en: "Completed" }, cancelled: { ar: "ملغى", en: "Cancelled" },
};
/** Where an order may go from each stage. Payment is recorded from the invoice, never by moving the stage. */
export const NEXT: Record<OrderStage, OrderStage[]> = {
  new: ["cancelled"], awaiting_payment: ["cancelled"], details: ["paused", "cancelled"], review: ["matching", "details", "paused", "cancelled"],
  matching: ["production", "paused", "done", "cancelled"], production: ["live", "paused", "done", "cancelled"], live: ["paused", "done", "cancelled"],
  paused: ["details", "review", "matching", "production", "live", "done", "cancelled"], done: [], cancelled: [],
};

// ---- Small helpers ---------------------------------------------------------------------------------------------------
export async function orderById(id: number) {
  const [row] = await db.select().from(planOrders).where(eq(planOrders.id, id));
  return row ?? null;
}
export async function addOrderEvent(orderId: number, kind: string, body = "", opts: { public?: boolean; by?: string; data?: Record<string, unknown> } = {}) {
  await db.insert(planOrderEvents).values({ orderId, kind, body: body.slice(0, 4000), public: opts.public ?? false, byName: opts.by ?? "", data: opts.data ?? {} });
  // The change log gets every step of an order; the price and the stage write their own line with more detail.
  if (kind !== "price_set" && kind !== "stage") await audit(`plan_order_${kind}`, "plan_order", orderId, { text: body.slice(0, 300), by: opts.by ?? "" });
}
const staff = (order: Pick<Order, "id" | "number">, kind: string, text: string, key?: string) =>
  notify({ app: "crm", roles: ["admin", "manager"] }, { kind, title: `${order.number} · ${text}`, href: `/admin/plans/orders/${order.id}`, key });
async function tellAdminToo(text: string) {
  const { tellAdminText } = await import("./wa-agent");
  await tellAdminText(text).catch(() => null);
}

/** Tells the owner on WhatsApp when their 24-hour window is open, and by email. Returns true when a message really went out. */
export async function tellOwner(order: Order, text: string, template: "plan_paid" | "plan_update" | "plan_available", key: string) {
  const [c] = await db.select().from(contacts).where(eq(contacts.id, order.contactId));
  if (!c) return false;
  const link = planLink(order.id);
  let sent = false;
  const open = !!c.phone && (await waReady().catch(() => false)) && (await windowOpen(c.id));
  if (open) {
    const body = `${text}\n${link}`;
    const result = await sendText(c.phone!, body);
    await recordOut(c.id, c.phone!, body, result, null, { bot: true });
    sent = result.ok;
  }
  await sendMessage({ key: `${key}:${order.id}`, template, contactId: c.id, requestId: order.requestId, purpose: "transactional", noWhatsApp: open,
    vars: { number: order.number, update: text, link } }).catch((e) => console.error("order message failed:", (e as Error).message));
  if (!sent) {
    const { outbox } = await import("@/db/schema");
    const rows = await db.select({ status: outbox.status }).from(outbox).where(inArray(outbox.key, [`${key}:${order.id}`, `${key}:${order.id}:wa`]));
    sent = rows.some((r) => r.status === "sent");
  }
  return sent;
}

// ---- 1. The short form -----------------------------------------------------------------------------------------------
const ORDER = z.object({
  plan: z.enum(PLAN_KEYS), purpose: z.enum(PLAN_PURPOSES), days: z.coerce.number().refine((d) => [30, 60, 90].includes(d)),
  property_type: z.enum(PLAN_PROPERTY_TYPES as unknown as [string, ...string[]]), location: z.enum(slugs),
  location_other: z.string().trim().max(120).optional(), asking_price: z.coerce.number().positive().max(100_000_000),
  description: z.string().trim().max(2000).optional(), email: z.string().trim().toLowerCase().email().max(160),
  ownership_declaration: z.literal(true), privacy_accepted: z.literal(true), terms_id: z.coerce.number().int().optional(), marketing_consent: z.boolean().optional(),
  language: z.enum(["ar", "en"]).default("ar"),
});
/** The website form (design handoff, 23 Dec 2026) asks less: the owner reads the agreement, declares ownership and accepts the price later, on the order page. */
const WEBSITE_ORDER = ORDER.extend({
  asking_price: ORDER.shape.asking_price.optional(), email: z.union([z.literal(""), ORDER.shape.email]).optional(),
  ownership_declaration: z.undefined(), privacy_accepted: z.undefined(), terms_id: z.undefined(),
});
export type WebsiteWishes = { governorate: string; platforms: string };
const MSG = {
  ar: { required: "هذا الحقل مطلوب.", invalid: "يرجى مراجعة الحقول.", closed: "هذه الباقة غير متاحة حاليا.", terms: "يرجى قراءة الاتفاقية السارية والموافقة عليها.", email: "يرجى إدخال بريد إلكتروني صحيح." },
  en: { required: "This field is required.", invalid: "Please check the fields.", closed: "This package is not available right now.", terms: "Please read and accept the current agreement.", email: "Please enter a valid email." },
};
export type OrderResult = { order_number: string; request_number: string; stage: OrderStage; order_url: string; total: number | null; payment_url: string | null };

/** The public order form (website, API). Nothing is taken from the browser about the price: it is read from the approved prices. */
export async function createOrder(payload: Record<string, unknown>, ip?: string, website?: WebsiteWishes): Promise<{ ok: true; data: OrderResult } | { ok: false; error: IntakeError }> {
  const lang: Lang = payload.language === "en" ? "en" : "ar";
  const m = MSG[lang];
  const parsed = (website ? WEBSITE_ORDER : ORDER).safeParse(payload);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) { const k = String(i.path[0]); fields[k] ??= k === "email" ? m.email : m.required; }
    return { ok: false, error: { status: 400, code: "validation_error", message: m.invalid, fields } };
  }
  const d = parsed.data;
  const key = typeof payload.idempotency_key === "string" ? payload.idempotency_key.slice(0, 100) : "";
  if (key.length < 8) return { ok: false, error: { status: 400, code: "validation_error", message: m.invalid, fields: { idempotency_key: m.required } } };
  if (key) {
    const [old] = await db.select().from(planOrders).where(eq(planOrders.idempotencyKey, key));
    if (old) return { ok: true, data: await resultOf(old) };
  }
  if (d.location === "other" && !d.location_other) return { ok: false, error: { status: 400, code: "validation_error", message: m.invalid, fields: { location_other: m.required } } };
  const plan = (await publicPlans(d.language)).find((p) => p.key === d.plan);
  if (!plan) return { ok: false, error: { status: 409, code: "plan_unavailable", message: m.closed } };
  const terms = await approvedTerms(d.purpose);
  // Once an agreement is in force, the exact current version must be accepted.
  if (terms && !website && d.terms_id !== terms.id) return { ok: false, error: { status: 400, code: "terms_required", message: m.terms, fields: { terms_id: m.terms } } };

  const place = d.location === "other" ? d.location_other! : locationName(d.location, "ar");
  const areaRows = await db.select({ id: areas.id, nameEn: areas.nameEn, nameAr: areas.nameAr }).from(areas);
  const area = d.location === "other" ? null : guessArea(`${locationName(d.location, "ar")} ${locationName(d.location, "en")}`, areaRows);
  const sent = await submitForm("property", {
    full_name: payload.full_name, phone: payload.phone, email: d.email, language: d.language, idempotency_key: key, captcha_token: payload.captcha_token,
    source_channel: payload.source_channel, landing_page: payload.landing_page, referrer: payload.referrer, utm_source: payload.utm_source,
    utm_medium: payload.utm_medium, utm_campaign: payload.utm_campaign, utm_content: payload.utm_content,
    request_type: d.purpose === "sale" ? "Sell" : "Let", property_type: d.property_type, governorate: website?.governorate ?? "muscat", ...(area ? { area: String(area.id) } : {}),
    location_details: place, asking_price: d.asking_price, accuracy_declaration: true,
    description: [d.description, website && `المنصات المطلوبة: ${website.platforms}`].filter(Boolean).join("\n"),
  }, ip);
  if (!sent.ok) return sent;
  const [request] = await db.select().from(requests).where(eq(requests.number, sent.data.request_number));
  const now = new Date();
  const [order] = await db.insert(planOrders).values({
    number: sql`'AQ-O-' || lpad(nextval('plan_order_number_seq')::text, 4, '0')`, contactId: request.contactId, requestId: request.id,
    planKey: d.plan, purpose: d.purpose, days: d.days, language: d.language, termsId: website ? null : terms?.id ?? null, idempotencyKey: key,
    snapshot: { name: plan.name, features: plan.features, paid: names(plan.paid, d.purpose), published_on: names(plan.published_on, d.purpose), at: now.toISOString() },
    consents: website ? { accuracy: now.toISOString() } : { ownership_declaration: now.toISOString(), privacy: now.toISOString(), ...(terms ? { terms: now.toISOString(), terms_version: terms.version } : {}), marketing: !!d.marketing_consent },
    brief: { full_name: String(payload.full_name ?? "").trim(), property_type: d.property_type, location: d.location, location_name: place, asking_price: d.asking_price, description: d.description ?? "", ...(website ? { platforms: website.platforms } : {}) },
  }).onConflictDoNothing({ target: planOrders.idempotencyKey }).returning();
  if (!order) { // the same form sent twice at the same moment
    const [old] = await db.select().from(planOrders).where(eq(planOrders.idempotencyKey, key));
    return { ok: true, data: await resultOf(old) };
  }
  if (d.marketing_consent) await db.insert(consents).values({ contactId: request.contactId, purpose: "marketing", channel: "all", granted: true, source: "website_form", evidence: `${order.number} order form` });
  await addOrderEvent(order.id, "created", "", { public: true });
  await staff(order, "plan_order", `${plan.name} · ${d.days} · ${STAGE_NAMES.new.en}`, `plan_order:${order.id}`);
  await tellAdminToo(`طلب تسويق جديد ${order.number}: الباقة ${plan.name}، ${d.purpose === "sale" ? "بيع" : "تأجير"}، ${d.days} يوم، ${place}.`);
  const total = await publishedPrice(d.plan, d.purpose, d.days);
  if (total != null && terms && !website) await lockPrice(order, total);
  return { ok: true, data: await resultOf((await orderById(order.id))!) };
}
export const names = (list: { name: string; only?: PlanPurpose }[], purpose: PlanPurpose) => list.filter((c) => !c.only || c.only === purpose).map((c) => c.name);

async function resultOf(order: Order): Promise<OrderResult> {
  const [r] = order.requestId ? await db.select({ n: requests.number }).from(requests).where(eq(requests.id, order.requestId)) : [];
  const pay = order.stage === "awaiting_payment" && order.invoiceId;
  const { docLink } = await import("./doc-link");
  return { order_number: order.number, request_number: r?.n ?? "", stage: order.stage, order_url: planLink(order.id), total: order.total, payment_url: pay ? docLink(order.invoiceId!) : null };
}

// ---- 2. Price, agreement and payment ----------------------------------------------------------------------------------
/** The price the owner is offered now: the one staff agreed for this order, else today's published price (never for a renewal). */
export async function offeredPrice(order: Order) {
  return order.total ?? (order.renewalOf ? null : await publishedPrice(order.planKey, order.purpose, order.days));
}

/** What the calculator says for this order today (internal). A renewal has no production in it. */
export async function orderCalc(order: Pick<Order, "planKey" | "purpose" | "days" | "renewalOf">) {
  const { plans, channels, money } = await internalPlans();
  const plan = plans.find((p) => p.key === order.planKey);
  return plan ? calcPrice(plan, channels, money, order.purpose, order.days, { production: !order.renewalOf }) : null;
}

/** Fixes the price in the order and makes its invoice. Only once: a second call returns the invoice already made. */
async function lockPrice(order: Order, total: number) {
  const design = await invoiceDesign();
  const vat = defaultVatRate(design);
  // The price shown is the final total, so any VAT is inside it.
  const subtotal = vat ? r3(total / (1 + vat / 100)) : total;
  const s = order.snapshot as { name?: string };
  const calc = await orderCalc(order);
  const budget = calc && !calc.missing.length ? r3(calc.marketing * (order.days / 30)) : null;
  const p = order.purpose === "sale" ? { ar: "بيع", en: "Sale" } : { ar: "تأجير", en: "Rent" };
  await db.transaction(async (tx) => {
    const [mine] = await tx.update(planOrders).set({ total, budget, stage: "awaiting_payment", stageAt: new Date(), updatedAt: new Date() })
      .where(and(eq(planOrders.id, order.id), isNull(planOrders.invoiceId), eq(planOrders.stage, "new"))).returning();
    if (!mine) return;
    const today = new Date(Date.now() + 4 * 3_600_000);
    const [inv] = await tx.insert(invoices).values({ kind: "invoice", status: "sent", contactId: order.contactId, requestId: order.requestId, propertyId: order.propertyId,
      number: sql`'INV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('invoice_number_seq')::text, 5, '0')`, issueDate: today.toISOString().slice(0, 10),
      dueDate: new Date(today.getTime() + design.dueDays * DAY).toISOString().slice(0, 10), notes: order.number,
      lines: [{ description: `${order.language === "ar" ? `${order.renewalOf ? "تجديد تسويق" : "باقة تسويق"} ${s.name ?? order.planKey} · ${p.ar} · ${order.days} يوم` : `${order.renewalOf ? "Marketing renewal" : "Marketing package"} ${s.name ?? order.planKey} · ${p.en} · ${order.days} days`} (${order.number})`, qty: 1, unitPrice: subtotal }],
      subtotal, vatRate: vat, vatTotal: r3(total - subtotal), total }).returning({ id: invoices.id });
    await tx.update(planOrders).set({ invoiceId: inv.id }).where(eq(planOrders.id, order.id));
    await tx.insert(planOrderEvents).values({ orderId: order.id, kind: "price", public: true, data: { total } });
  });
}

/** An offer from us is open until the day written on it (Muscat time). */
export const offerEnded = (order: Pick<Order, "proposal">, now = new Date()) => !!order.proposal && order.proposal.validUntil < new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);

/** The owner accepts the price and the agreement on their order page (when they were not ready at the time of the form). */
export async function acceptOffer(orderId: number, termsId: number, seenTotal: number, declared = false) {
  const order = await orderById(orderId);
  if (!order || order.stage !== "new") return { ok: false as const, error: "not_open" };
  if (offerEnded(order)) return { ok: false as const, error: "ended" };
  // Our own offer: the owner never filled the order form, so ownership and privacy are declared here.
  if (!order.consents.ownership_declaration && !declared) return { ok: false as const, error: "declare" };
  const [total, terms] = [await offeredPrice(order), await approvedTerms(order.purpose)];
  if (total == null || !terms) return { ok: false as const, error: "not_ready" };
  // What they agreed to must be what is on offer at this moment.
  if (terms.id !== termsId || Math.abs(seenTotal - total) > 0.0005) return { ok: false as const, error: "changed" };
  const now = new Date().toISOString();
  await db.update(planOrders).set({ termsId: terms.id, consents: { ...order.consents, ...(order.consents.ownership_declaration ? {} : { ownership_declaration: now, privacy: now }), terms: now, terms_version: terms.version } }).where(eq(planOrders.id, order.id));
  await lockPrice(order, total);
  await audit("plan_order_accepted", "plan_order", order.id, { text: `${total} OMR · agreement version ${terms.version}` });
  return { ok: true as const };
}

/** A price agreed for one order (custom offer or renewal). Not possible once the invoice exists. */
export async function setOrderPrice(orderId: number, total: number, by: string) {
  const order = await orderById(orderId);
  if (!order) return { ok: false as const, error: "no such order" };
  if (order.stage !== "new") return { ok: false as const, error: "the price of this order is already fixed" };
  if (!(Number.isFinite(total) && total > 0 && total < 1_000_000)) return { ok: false as const, error: "the price must be a positive number" };
  await db.update(planOrders).set({ total: r3(total), updatedAt: new Date() }).where(eq(planOrders.id, orderId));
  await addOrderEvent(orderId, "price_set", `${r3(total)} OMR`, { by });
  await audit("plan_order_price", "plan_order", orderId, { before: { total: order.total }, after: { total: r3(total) }, by });
  return { ok: true as const, terms_ready: !!(await approvedTerms(order.purpose)) };
}

/** Called when an invoice becomes fully paid: the order moves on once, however many times it is called. */
export async function orderPaid(invoiceId: number) {
  const [order] = await db.update(planOrders).set({ stage: "details", stageAt: new Date(), paidAt: new Date(), updatedAt: new Date() })
    .where(and(eq(planOrders.invoiceId, invoiceId), eq(planOrders.stage, "awaiting_payment"))).returning();
  if (!order) return;
  await addOrderEvent(order.id, "paid", "", { public: true, data: { total: order.total } });
  await staff(order, "plan_paid", "paid · waiting for the property details", `plan_paid:${order.id}`);
  // A renewal of a live listing already has its details.
  if (order.renewalOf && order.details) {
    await db.update(planOrders).set({ stage: "review", stageAt: new Date() }).where(eq(planOrders.id, order.id));
    return;
  }
  await tellOwner(order, order.language === "ar"
    ? `شكراً لاختيارك عقار! تم استلام دفعتك للطلب رقم ${order.number}. أكمل مواصفات عقارك وشروطه في الرابط الآمن حتى نبدأ تجهيز وتسويق عقارك.`
    : `Thank you for choosing AQAR! We received your payment for order ${order.number}. Please complete your property details and terms at this secure link so we can start preparing and marketing it.`, "plan_paid", "plan_paid");
}

// ---- 3. Details after payment -----------------------------------------------------------------------------------------
const txt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const int = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().min(0).max(200).optional());
const DETAILS = z.object({
  address: z.string().trim().min(3).max(300), map_link: z.union([z.literal(""), z.string().trim().url().startsWith("https://").max(500)]).optional(),
  size_sqm: z.coerce.number().positive().max(10_000_000), bedrooms: int, bathrooms: int, floor: int, parking: int,
  furnished: txt(40), finishes: txt(500), facilities: txt(500), available_from: txt(20), asking_price: z.coerce.number().positive().max(100_000_000),
  // Rent: cheques, advance, deposit, contract length, services. Sale: payment, mortgage or restrictions, who may own it, financing.
  cheques: txt(200), advance: txt(200), deposit: txt(200), contract_period: txt(200), services_included: txt(300),
  payment_method: txt(200), mortgage: txt(300), ownership_eligibility: txt(200), financing: txt(200),
  viewing_times: z.string().trim().min(2).max(300), shown_by: txt(200), maintenance_contact: txt(200), negotiation: txt(300), creative_notes: txt(2000),
});
export const DETAIL_FIELDS = Object.keys(DETAILS.shape);
export async function saveDetails(orderId: number, input: Record<string, unknown>) {
  const order = await orderById(orderId);
  if (!order || !["details", "review"].includes(order.stage)) return { ok: false as const, error: "not_open" };
  const parsed = DETAILS.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid", fields: [...new Set(parsed.error.issues.map((i) => String(i.path[0])))] };
  await db.update(planOrders).set({ details: parsed.data, detailsAt: new Date(), updatedAt: new Date(), ...(order.stage === "details" ? { stage: "review" as const, stageAt: new Date() } : {}) })
    .where(eq(planOrders.id, orderId));
  await addOrderEvent(orderId, "details", "", { public: true, ...(order.details ? { data: { before: order.details } } : {}) });
  await staff(order, "plan_details", "property details sent: check them and the ownership proof");
  return { ok: true as const };
}

// ---- 4. Price advice: guidance from comparable ads, the owner decides --------------------------------------------------
/** Ads seen in the last 90 days for the same area, type and purpose (and rooms when known). Real rows only. */
export async function comparables(order: Order) {
  const d = (order.details ?? {}) as { bedrooms?: number };
  const b = order.brief as { property_type?: string; location?: string; location_name?: string };
  const [p] = order.propertyId ? await db.select({ areaId: properties.areaId }).from(properties).where(eq(properties.id, order.propertyId)) : [];
  const areaRows = await db.select({ id: areas.id, nameEn: areas.nameEn, nameAr: areas.nameAr }).from(areas);
  const areaId = p?.areaId ?? guessArea(`${b.location_name ?? ""} ${b.location ? locationName(b.location, "en") : ""}`, areaRows)?.id;
  if (!areaId || !b.property_type) return { count: 0, low: null, high: null, middle: null };
  const rows = await db.select({ price: marketListings.price }).from(marketListings).where(and(eq(marketListings.areaId, areaId), eq(marketListings.purpose, order.purpose),
    eq(marketListings.kind, b.property_type), gte(marketListings.lastSeenAt, new Date(Date.now() - 90 * DAY)), isNotNull(marketListings.price),
    ...(d.bedrooms ? [eq(marketListings.bedrooms, d.bedrooms)] : [])));
  const prices = rows.map((r) => Number(r.price)).filter((x) => x > 0).sort((x, y) => x - y);
  if (!prices.length) return { count: 0, low: null, high: null, middle: null };
  const middle = prices.length % 2 ? prices[(prices.length - 1) / 2] : (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2;
  return { count: prices.length, low: prices[0], high: prices[prices.length - 1], middle: r3(middle) };
}
export async function sendPriceAdvice(orderId: number, low: number, high: number, note: string, by: string) {
  const order = await orderById(orderId);
  if (!order || ["new", "awaiting_payment", "done", "cancelled"].includes(order.stage)) return { ok: false as const, error: "not possible at this stage" };
  if (!(low > 0 && high >= low)) return { ok: false as const, error: "give a range, lowest first" };
  await db.update(planOrders).set({ priceAdvice: { low: r3(low), high: r3(high), note: note.slice(0, 500), sentAt: new Date().toISOString() }, updatedAt: new Date() }).where(eq(planOrders.id, orderId));
  await addOrderEvent(orderId, "price_advice", `${r3(low)}–${r3(high)} OMR`, { public: true, by });
  const told = await tellOwner(order, order.language === "ar" ? `جهزنا لك توصية سعر استرشادية لعقارك في الطلب ${order.number}. القرار لك: تختار السعر المقترح أو تستمر بسعرك.`
    : `We prepared price guidance for your property in order ${order.number}. It is your decision: take the suggested price or keep yours.`, "plan_update", `plan_advice:${Date.now()}`);
  return { ok: true as const, told };
}
/** The owner changes their own asking price during the campaign: the listing follows, and staff update the ads. */
export async function changeAskingPrice(orderId: number, price: number) {
  const order = await orderById(orderId);
  if (!order || !["matching", "production", "live", "paused"].includes(order.stage)) return { ok: false as const, error: "not_open" };
  if (!(Number.isFinite(price) && price > 0 && price <= 100_000_000)) return { ok: false as const, error: "invalid" };
  const details = (order.details ?? {}) as Record<string, unknown>;
  const before = Number(details.asking_price) || null;
  if (before === r3(price)) return { ok: true as const };
  await db.update(planOrders).set({ details: { ...details, asking_price: r3(price) }, updatedAt: new Date() }).where(eq(planOrders.id, orderId));
  if (order.propertyId) {
    await db.update(properties).set({ ...(order.purpose === "sale" ? { salePrice: r3(price) } : { rentPrice: r3(price) }), updatedAt: new Date() }).where(eq(properties.id, order.propertyId));
    await matchSupply({ propertyIds: [order.propertyId] }); await refreshSite();
  }
  await addOrderEvent(orderId, "owner_price", `${r3(price)} OMR`, { public: true, data: { before } });
  await staff(order, "plan_price", `owner changed the price${before ? ` from ${before}` : ""} to ${r3(price)} OMR: update the ads`);
  await tellAdminToo(`الطلب ${order.number}: المالك غيّر سعر العقار${before ? ` من ${before}` : ""} إلى ${r3(price)} ر.ع. تحدث السعر في الموقع، ويبقى تحديث الإعلانات.`);
  return { ok: true as const };
}
/** The owner's decision is recorded; the price only changes when they chose one inside the suggested range. */
export async function choosePrice(orderId: number, choice: "suggested" | "keep", price?: number) {
  const order = await orderById(orderId);
  const a = order?.priceAdvice;
  if (!order || !a || a.choice) return { ok: false as const, error: "not_open" };
  if (choice === "suggested" && !(price && price >= a.low && price <= a.high)) return { ok: false as const, error: "invalid" };
  const details = (order.details ?? {}) as Record<string, unknown>;
  await db.update(planOrders).set({ priceAdvice: { ...a, choice, ...(choice === "suggested" ? { chosen: r3(price!) } : {}), chosenAt: new Date().toISOString() },
    ...(choice === "suggested" ? { details: { ...details, asking_price: r3(price!) } } : {}), updatedAt: new Date() }).where(eq(planOrders.id, orderId));
  if (choice === "suggested" && order.propertyId) {
    await db.update(properties).set({ ...(order.purpose === "sale" ? { salePrice: r3(price!) } : { rentPrice: r3(price!) }), updatedAt: new Date() }).where(eq(properties.id, order.propertyId));
    await matchSupply({ propertyIds: [order.propertyId] }); await refreshSite();
  }
  await addOrderEvent(orderId, "price_choice", choice === "suggested" ? `${r3(price!)} OMR` : "", { public: true, data: { choice, before: details.asking_price ?? null } });
  await staff(order, "plan_price", choice === "suggested" ? `owner chose ${r3(price!)} OMR` : "owner keeps their price");
  return { ok: true as const };
}

// ---- 5. Moving the order ---------------------------------------------------------------------------------------------
/** The listing for this order: made once from the details, as a draft staff complete and publish. */
async function ensureProperty(order: Order) {
  if (order.propertyId) return order.propertyId;
  const d = (order.details ?? {}) as Record<string, string | number | undefined>;
  const b = order.brief as { property_type?: string; location?: string; location_name?: string; asking_price?: number };
  const [owner] = await db.select().from(contacts).where(eq(contacts.id, order.contactId));
  const areaRows = await db.select({ id: areas.id, nameEn: areas.nameEn, nameAr: areas.nameAr }).from(areas);
  const areaId = b.location === "other" ? null : await areaForText(`${b.location_name ?? ""} ${b.location ? locationName(b.location, "en") : ""}`, areaRows, guessArea);
  const price = Number(d.asking_price ?? b.asking_price) || null;
  const n = (v: unknown) => (typeof v === "number" ? v : null);
  const [p] = await db.insert(properties).values({ code: sql`'AQ-' || lpad(nextval('property_code_seq')::text, 5, '0')`, kind: b.property_type ?? "Other", purpose: order.purpose,
    ...(order.purpose === "sale" ? { salePrice: price } : { rentPrice: price }), bedrooms: n(d.bedrooms), bathrooms: n(d.bathrooms), floor: n(d.floor), sizeSqm: n(d.size_sqm),
    furnished: d.furnished ? String(d.furnished) : null, areaId, ownerName: owner?.name ?? null, ownerPhone: owner?.phone ?? null,
    title: `${b.property_type ?? "Property"} · ${order.number}`, status: "available", public: false, verified: false }).returning({ id: properties.id });
  await db.update(planOrders).set({ propertyId: p.id }).where(eq(planOrders.id, order.id));
  return p.id;
}
/** Our open customer requests that fit this property, at most 10% over their budget. */
export async function fittingCustomers(propertyId: number) {
  const rows = await db.select({ m: matches, r: requests, c: contacts }).from(matches).innerJoin(requests, eq(matches.requestId, requests.id)).innerJoin(contacts, eq(requests.contactId, contacts.id))
    .where(and(eq(matches.propertyId, propertyId), inArray(matches.status, ["suggested", "approved", "sent"]), inArray(requests.status, [...OPEN_STATUSES])));
  return rows.filter(({ m }) => !m.warnings.some((w) => w.startsWith("over_budget:") && Number(w.split(":")[1]) > 10))
    .map(({ m, r, c }) => ({ requestId: r.id, number: r.number, name: c.name, budget: r.budgetMax, status: m.status, score: m.score }));
}

/** The work list a person ticks off: production items and one start (or stop) per platform of this package and purpose. */
async function addTasks(order: Order, kind: "start" | "stop" | "produce") {
  const channels = (await db.select().from(planChannels).where(eq(planChannels.active, true)))
    .filter((c) => (c.purpose === "both" || c.purpose === order.purpose) && ["paid", "listing", "organic"].includes(c.modes[order.planKey] ?? "none"));
  let rows: (typeof planOrderTasks.$inferInsert)[];
  if (kind === "produce") {
    rows = [["shoot", "تصوير العقار", "Film the property"], ["edit", "المونتاج والتصميم", "Edit the video and design"], ["check", "مراجعة داخلية قبل النشر", "Internal check before publishing"], ["listing", "إكمال ونشر العقار في الموقع", "Complete and publish the listing on the website"]]
      .map(([k, ar, en]) => ({ orderId: order.id, kind, channelKey: k, titleAr: ar, titleEn: en }));
  } else if (kind === "start") {
    rows = channels.map((c) => ({ orderId: order.id, kind, channelKey: c.key, titleAr: `تشغيل: ${c.nameAr}`, titleEn: `Start: ${c.nameEn}` }));
  } else {
    // Only what was really started needs stopping.
    const started = await db.select().from(planOrderTasks).where(and(eq(planOrderTasks.orderId, order.id), eq(planOrderTasks.kind, "start"), isNotNull(planOrderTasks.doneAt)));
    rows = started.map((t) => ({ orderId: order.id, kind, channelKey: t.channelKey, ref: t.ref, titleAr: t.titleAr.replace("تشغيل", "إيقاف"), titleEn: t.titleEn.replace("Start", "Stop") }));
  }
  if (rows.length) await db.insert(planOrderTasks).values(rows).onConflictDoNothing();
  return rows.length;
}

export async function moveOrder(orderId: number, to: OrderStage, by: string, reason = "", outcome?: "sold" | "rented"): Promise<{ ok: true; note?: string } | { ok: false; error: string }> {
  const order = await orderById(orderId);
  if (!order) return { ok: false, error: "no such order" };
  if (!(ORDER_STAGES as readonly string[]).includes(to)) return { ok: false, error: "no such stage" };
  if (!NEXT[order.stage].includes(to)) {
    return { ok: false, error: `${order.number} is at "${order.stage}"; from there it can go to: ${NEXT[order.stage].join(", ") || "nothing, it is finished"}${["new", "awaiting_payment"].includes(order.stage) ? ". It moves on by itself when the invoice is paid" : ""}` };
  }
  const now = new Date();
  const set: Partial<typeof planOrders.$inferInsert> = { stage: to, stageAt: now, updatedAt: now };
  let note: string | undefined;
  if (["matching", "production", "live"].includes(to) && !order.details) return { ok: false, error: "the owner has not sent the property details yet" };
  if (to === "matching") set.matchUntil = new Date(now.getTime() + DAY);
  if (to === "live") {
    if (!order.liveAt) { set.liveAt = now; set.endsAt = new Date(now.getTime() + order.days * DAY); set.availableConfirmedAt = now; } // the period starts when the campaign starts
    else if (order.stage === "paused" && order.endsAt) set.endsAt = new Date(order.endsAt.getTime() + (now.getTime() - order.stageAt.getTime())); // paused days are given back
  }
  if (to === "done" || to === "cancelled") { set.closedAt = now; set.closeReason = [outcome, reason.trim()].filter(Boolean).join(" · ").slice(0, 500) || null; }
  const [moved] = await db.update(planOrders).set(set).where(and(eq(planOrders.id, orderId), eq(planOrders.stage, order.stage))).returning();
  if (!moved) return { ok: false, error: "the order was just changed by someone else, look again" };
  if (to === "matching") {
    const propertyId = await ensureProperty(moved);
    await matchSupply({ propertyIds: [propertyId] }); await refreshSite();
    note = `${(await fittingCustomers(propertyId)).length} of our customers fit`;
  }
  if (to === "production") await addTasks(moved, "produce");
  if (to === "live") await addTasks(moved, "start");
  if (to === "done" || to === "cancelled") {
    const n = await addTasks(moved, "stop");
    if (to === "done" && outcome && moved.propertyId) {
      await db.update(properties).set({ status: outcome, updatedAt: now }).where(eq(properties.id, moved.propertyId));
      await matchSupply({ propertyIds: [moved.propertyId] }); await refreshSite(); // it is no longer suggested to anyone
    }
    if (n) note = `${n} platforms to stop: tick each one after it is really stopped`;
    if (to === "cancelled" && moved.invoiceId) {
      // An unpaid invoice is cancelled with the order; money already received is a decision for a person.
      const [gone] = await db.update(invoices).set({ status: "cancelled", updatedAt: now }).where(and(eq(invoices.id, moved.invoiceId), eq(invoices.status, "sent"))).returning();
      if (!gone) note = [note, "money was received for this order: decide about it in Invoices"].filter(Boolean).join(". ");
    }
  }
  if (to === "done" && moved.propertyId) {
    const v = await cancelGoneViewings(moved);
    if (v) note = [note, v].filter(Boolean).join(". ");
  }
  await addOrderEvent(orderId, "stage", [outcome, reason].filter(Boolean).join(" · "), { public: true, by, data: { from: order.stage, to } });
  await audit("plan_order_stage", "plan_order", orderId, { before: { stage: order.stage }, after: { stage: to }, text: [outcome, reason].filter(Boolean).join(" · "), by });
  if (["live", "done", "production"].includes(to)) {
    await tellOwner(moved, order.language === "ar" ? `طلبك ${order.number}: ${STAGE_NAMES[to].ar}.` : `Your order ${order.number}: ${STAGE_NAMES[to].en}.`, "plan_update", `plan_stage:${to}`);
  }
  return { ok: true, note };
}

/** People with a booked viewing of a property that was sold or rented: the viewing is cancelled and they are told, or staff are asked to call. */
async function cancelGoneViewings(order: Order) {
  const [p] = await db.select().from(properties).where(eq(properties.id, order.propertyId!));
  if (!p || (p.status !== "sold" && p.status !== "rented")) return "";
  const rows = await db.select({ a: activities, c: contacts, lang: requests.language }).from(activities).innerJoin(contacts, eq(activities.contactId, contacts.id)).leftJoin(requests, eq(activities.requestId, requests.id))
    .where(and(eq(activities.propertyId, p.id), eq(activities.type, "viewing"), eq(activities.done, false), gte(activities.dueAt, new Date())));
  const call: string[] = [];
  for (const { a, c, lang } of rows) {
    await db.update(activities).set({ done: true, result: "cancelled" }).where(eq(activities.id, a.id));
    let told = false;
    if (c.phone && (await waReady().catch(() => false)) && (await windowOpen(c.id))) {
      const body = lang === "en" ? `Sorry, property ${p.code} is no longer available, so we cancelled your viewing. Would you like us to suggest similar options?`
        : `نعتذر منك، العقار ${p.code} ما عاد متاح، فألغينا موعد المعاينة. تحب نقترح لك خيارات مشابهة؟`;
      const result = await sendText(c.phone, body);
      await recordOut(c.id, c.phone, body, result, null, { bot: true });
      told = result.ok;
    }
    if (!told) call.push(c.name);
  }
  if (call.length) await staff(order, "plan_viewings", `viewings cancelled, call to tell them: ${call.join(", ")}`, `plan_viewings:${order.id}`);
  return rows.length ? `${rows.length} viewings cancelled${call.length ? `, call to tell: ${call.join(", ")}` : ", customers told on WhatsApp"}` : "";
}

/** The finished files (without AQAR's branding): the owner is told and can download them for 3 months. */
export async function sendFiles(orderId: number, url: string, by: string) {
  const order = await orderById(orderId);
  if (!order || ["new", "awaiting_payment", "cancelled"].includes(order.stage)) return { ok: false as const, error: "not possible at this stage" };
  if (!/^https:\/\/[^\s]{4,500}$/.test(url)) return { ok: false as const, error: "give a link that starts with https://" };
  await db.update(planOrders).set({ filesUrl: url, filesAt: new Date(), updatedAt: new Date() }).where(eq(planOrders.id, orderId));
  await addOrderEvent(orderId, "files_ready", "", { public: true, by });
  await tellOwner(order, order.language === "ar" ? `ملفات عقارك النهائية في الطلب ${order.number} جاهزة. تستطيع تحميلها من صفحة طلبك خلال 3 أشهر.`
    : `The final files for your order ${order.number} are ready. You can download them from your order page for 3 months.`, "plan_update", `plan_files:${Date.now()}`);
  return { ok: true as const };
}
export const filesOpenUntil = (o: Pick<Order, "filesAt">) => { if (!o.filesAt) return null; const d = new Date(o.filesAt); d.setMonth(d.getMonth() + 3); return d; };

/** Money of one order, for staff only: what came in, what the ads should cost, and what was really spent (Expenses). */
export async function orderMoney(order: Order) {
  const [spent, [inv]] = await Promise.all([
    db.select().from(expenses).where(eq(expenses.planOrderId, order.id)).orderBy(expenses.id),
    order.invoiceId ? db.select().from(invoices).where(eq(invoices.id, order.invoiceId)) : Promise.resolve([]),
  ]);
  const cost = r3(spent.reduce((n, x) => n + x.amount, 0));
  const income = order.paidAt && inv ? r3(inv.total - inv.vatTotal) : 0;
  return { spent, cost, income, budget: order.budget, left: r3(income - cost) };
}
export async function addOrderCost(orderId: number, input: { description: string; amount: number; category: "marketing" | "photography" | "other"; spentOn: string; paidFrom: "bank" | "petty_cash" | "card" }, userId: number, by: string) {
  const order = await orderById(orderId);
  if (!order || !(input.amount > 0 && input.amount < 1_000_000) || !input.description.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(input.spentOn)) return { ok: false as const, error: "give what it was for, the amount and the date" };
  const [row] = await db.insert(expenses).values({ ...input, amount: r3(input.amount), description: `${order.number}: ${input.description.trim().slice(0, 250)}`, planOrderId: orderId, createdBy: userId }).returning();
  await audit("expense_added", "expense", row.id, { amount: row.amount, order: order.number, by }, userId);
  return { ok: true as const };
}
/** The numbers above the order list. */
export async function ordersOverview() {
  const rows = await db.select().from(planOrders);
  const paid = rows.filter((o) => o.paidAt);
  const [[money], [cost]] = await Promise.all([
    db.select({ n: sql<number>`coalesce(sum(${invoices.total} - ${invoices.vatTotal}), 0)::float` }).from(planOrders).innerJoin(invoices, eq(planOrders.invoiceId, invoices.id)).where(isNotNull(planOrders.paidAt)),
    db.select({ n: sql<number>`coalesce(sum(${expenses.amount}), 0)::float` }).from(expenses).where(isNotNull(expenses.planOrderId)),
  ]);
  return { paid: paid.length, live: rows.filter((o) => o.stage === "live").length, matching: rows.filter((o) => o.stage === "matching").length,
    income: r3(money.n), budget: r3(paid.reduce((n, o) => n + (o.budget ?? 0), 0)), cost: r3(cost.n) };
}

/** Staff tick a job, note the campaign number, or write why it is not done yet and when to look again. */
export async function tickTask(taskId: number, done: boolean, by: string, more: { ref?: string; note?: string; checkOn?: string } = {}) {
  const [t] = await db.update(planOrderTasks).set({ doneAt: done ? new Date() : null, doneBy: done ? by : null,
    ...(more.ref !== undefined ? { ref: more.ref.slice(0, 200) || null } : {}), ...(more.note !== undefined ? { note: more.note.slice(0, 500) || null } : {}),
    ...(more.checkOn !== undefined ? { checkOn: !done && /^\d{4}-\d{2}-\d{2}$/.test(more.checkOn) ? more.checkOn : null } : {}) }).where(eq(planOrderTasks.id, taskId)).returning();
  if (t) await addOrderEvent(t.orderId, "task", [`${done ? "✓" : "✗"} ${t.titleEn}`, t.ref, t.note, t.checkOn && `check again ${t.checkOn}`].filter(Boolean).join(" · "), { by });
  return t ?? null;
}

// ---- 6. Availability, reports, renewal ---------------------------------------------------------------------------------
/** The owner says whether the property is still available, or that it was sold or rented (order page, WhatsApp). Staff confirm the closing. */
export async function confirmAvailable(orderId: number, available: boolean, why?: "sold" | "rented") {
  const order = await orderById(orderId);
  if (!order || !["live", "paused", "production", "matching"].includes(order.stage)) return { ok: false as const };
  await db.update(planOrders).set({ availableConfirmedAt: available ? new Date() : order.availableConfirmedAt, availableAskedAt: null, updatedAt: new Date() }).where(eq(planOrders.id, orderId));
  await addOrderEvent(orderId, available ? "available" : "not_available", why ?? "", { public: true });
  if (available) {
    if (order.propertyId) await unhide(order);
  } else {
    if (order.propertyId) { await db.update(properties).set({ status: "hidden", updatedAt: new Date() }).where(and(eq(properties.id, order.propertyId), eq(properties.status, "available"))); await matchSupply({ propertyIds: [order.propertyId] }); await refreshSite(); }
    await staff(order, "plan_unavailable", `owner says it ${why ? `was ${why}` : "is no longer available"}: close the order and stop the ads`);
    await tellAdminToo(`الطلب ${order.number}: المالك يقول العقار ${why === "sold" ? "تم بيعه" : why === "rented" ? "تم تأجيره" : "لم يعد متاحا"}. أوقفنا عرضه، ويبقى إيقاف الإعلانات وإغلاق الطلب.`);
  }
  return { ok: true as const };
}
const HIDDEN = "hidden_unconfirmed";
async function unhide(order: Order) {
  const [last] = await db.select().from(planOrderEvents).where(and(eq(planOrderEvents.orderId, order.id), inArray(planOrderEvents.kind, [HIDDEN, "shown_again", "not_available"]))).orderBy(desc(planOrderEvents.id)).limit(1);
  if (!last || last.kind === "shown_again") return;
  await db.update(properties).set({ status: "available", updatedAt: new Date() }).where(and(eq(properties.id, order.propertyId!), eq(properties.status, "hidden")));
  await matchSupply({ propertyIds: [order.propertyId!] }); await refreshSite();
  await addOrderEvent(order.id, "shown_again");
}

/** Enquiries and viewings for the order's property in a period, counted from our own records. */
export async function countsFor(order: Order, from: Date, to: Date) {
  if (!order.propertyId) return { enquiries: 0, qualified: 0, viewings: 0, said: [] as { ar: string; en: string }[] };
  const mine = and(eq(requests.interestPropertyId, order.propertyId), gte(requests.createdAt, from), lt(requests.createdAt, to));
  const [[asked], [good], [seen], said] = await Promise.all([
    db.select({ n: count() }).from(requests).where(mine),
    db.select({ n: count() }).from(requests).where(and(mine, inArray(requests.status, ["working", "viewing", "offer", "won"]))), // our team talked to them and it is a real need
    db.select({ n: count() }).from(activities).where(and(eq(activities.propertyId, order.propertyId), eq(activities.type, "viewing"), eq(activities.done, true),
      sql`coalesce(${activities.result}, '') not in ('cancelled', 'no_show')`, gte(activities.dueAt, from), lt(activities.dueAt, to))),
    db.select().from(viewingFeedback).where(and(eq(viewingFeedback.propertyId, order.propertyId), gte(viewingFeedback.answeredAt, from), lt(viewingFeedback.answeredAt, to))).orderBy(viewingFeedback.answeredAt), // what visitors said, without who they are
  ]);
  return { enquiries: asked.n, qualified: good.n, viewings: seen.n, said: said.map((f) => ({ ar: feedbackLines(f, "ar").join("، "), en: feedbackLines(f, "en").join(", ") })).filter((x) => x.ar) };
}

/** A renewal is a new order for marketing only, on the same property. Its price is set by staff; nothing renews by itself. */
export async function renewOrder(orderId: number, days: number) {
  const order = await orderById(orderId);
  if (!order || !["live", "done"].includes(order.stage) || ![30, 60, 90].includes(days)) return { ok: false as const, error: "not_open" };
  if (order.propertyId) {
    const [p] = await db.select({ status: properties.status }).from(properties).where(eq(properties.id, order.propertyId));
    if (p && p.status !== "available") return { ok: false as const, error: "unavailable" };
  }
  const [open] = await db.select().from(planOrders).where(and(eq(planOrders.renewalOf, orderId), ne(planOrders.stage, "cancelled"))).limit(1);
  if (open) return { ok: true as const, order: open };
  const [row] = await db.insert(planOrders).values({ number: sql`'AQ-O-' || lpad(nextval('plan_order_number_seq')::text, 4, '0')`, contactId: order.contactId, requestId: order.requestId,
    propertyId: order.propertyId, renewalOf: order.id, planKey: order.planKey, purpose: order.purpose, days, language: order.language, snapshot: order.snapshot,
    consents: { ownership_declaration: order.consents.ownership_declaration, privacy: order.consents.privacy }, brief: order.brief, details: order.details, detailsAt: order.detailsAt }).returning();
  await addOrderEvent(row.id, "created", "", { public: true, data: { renewal_of: order.number } });
  await staff(row, "plan_order", `renewal of ${order.number}, ${days} days: set the price`, `plan_order:${row.id}`);
  return { ok: true as const, order: row };
}

export async function saveReport(orderId: number, from: string, to: string, channels: (typeof planReports.$inferInsert)["channels"], note: string, publish: boolean, by: string) {
  const order = await orderById(orderId);
  if (!order || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return { ok: false as const, error: "check the dates" };
  const [old] = await db.select().from(planReports).where(and(eq(planReports.orderId, orderId), eq(planReports.fromDate, from)));
  await db.insert(planReports).values({ orderId, fromDate: from, toDate: to, channels, note: note.slice(0, 2000), published: publish })
    .onConflictDoUpdate({ target: [planReports.orderId, planReports.fromDate], set: { toDate: to, channels, note: note.slice(0, 2000), published: publish } });
  await auditChange("plan_order_report_saved", "plan_order", orderId, old, { toDate: to, channels, note: note.slice(0, 2000), published: publish }, null, { by, text: `${from} → ${to}` });
  let told: boolean | undefined;
  if (publish && !old?.published) {
    await addOrderEvent(orderId, "report", `${from} → ${to}`, { public: true, by });
    told = await tellOwner(order, order.language === "ar" ? `تقرير تسويق عقارك في الطلب ${order.number} جاهز.` : `The marketing report for your order ${order.number} is ready.`, "plan_update", `plan_report:${from}`);
  }
  return { ok: true as const, told };
}

/** Once a day (cron): the end of the 24-hour match, availability checks, reports due and the end of the period. Touches plan orders only. */
export async function runPlanOrders(now = new Date()) {
  const done = { matched: 0, asked: 0, hidden: 0, reports: 0, ended: 0, closed: 0, renew: 0, stops: 0 };
  const day = now.toISOString().slice(0, 10);
  const waiting = await db.select().from(planOrders).where(and(eq(planOrders.stage, "matching"), lt(planOrders.matchUntil, now)));
  for (const o of waiting) {
    const fits = o.propertyId ? await fittingCustomers(o.propertyId) : [];
    if (fits.length) await staff(o, "plan_match", `${fits.length} of our customers fit: talk to them, or start filming`, `plan_match:${o.id}`);
    else { await moveOrder(o.id, "production", "System", "no matching customer in 24 hours"); done.matched++; await staff(o, "plan_match", "nobody in our list fits: filming can start", `plan_match:${o.id}`); }
  }
  // An ad that should have stopped is never forgotten: staff hear about it every day until it is ticked (or until the day they chose).
  const open = await db.select({ t: planOrderTasks, o: planOrders }).from(planOrderTasks).innerJoin(planOrders, eq(planOrderTasks.orderId, planOrders.id))
    .where(and(eq(planOrderTasks.kind, "stop"), isNull(planOrderTasks.doneAt), lt(planOrderTasks.createdAt, new Date(now.getTime() - DAY / 2))));
  for (const id of new Set(open.filter(({ t }) => !t.checkOn || t.checkOn <= day).map(({ o }) => o.id))) {
    const mine = open.filter(({ t, o }) => o.id === id && (!t.checkOn || t.checkOn <= day));
    await staff(mine[0].o, "plan_stop", `still not stopped: ${mine.map(({ t }) => t.titleEn.replace("Stop: ", "") + (t.ref ? ` (${t.ref})` : "")).join(", ")}`, `plan_stop:${id}:${day}`);
    done.stops++;
  }
  const live = await db.select({ o: planOrders, status: properties.status }).from(planOrders).leftJoin(properties, eq(planOrders.propertyId, properties.id)).where(eq(planOrders.stage, "live"));
  for (const { o, status } of live) {
    // Sold or rented: close the campaign, with a stop task for every platform that was started.
    if (status === "sold" || status === "rented") {
      const r = await moveOrder(o.id, "done", "System", status);
      if (r.ok) { done.closed++; await staff(o, "plan_done", `${status}: stop the ads on every platform`, `plan_done:${o.id}`); }
      continue;
    }
    if (o.endsAt && o.endsAt <= now) {
      const r = await moveOrder(o.id, "done", "System", "period ended");
      if (r.ok) { done.ended++; await staff(o, "plan_done", "the period ended: stop the ads and send the closing report", `plan_done:${o.id}`); }
      continue;
    }
    // The renewal link goes out once, 5 days before the end. Nothing renews by itself.
    if (o.endsAt && status === "available" && o.endsAt.getTime() - now.getTime() <= 5 * DAY) {
      const [had] = await db.select({ id: planOrderEvents.id }).from(planOrderEvents).where(and(eq(planOrderEvents.orderId, o.id), eq(planOrderEvents.kind, "renew_offer"))).limit(1);
      if (!had) {
        const told = await tellOwner(o, o.language === "ar" ? `مدة تسويق عقارك في الطلب ${o.number} تنتهي قريبا. إذا تحب تكمل، تقدر تطلب التجديد من صفحة طلبك: تسويق فقط بدون إنتاج جديد، ولا يوجد تجديد تلقائي.`
          : `The marketing period of your order ${o.number} ends soon. If you would like to continue, you can ask to renew on your order page: marketing only, no new filming, and nothing renews by itself.`, "plan_update", "plan_renew");
        await addOrderEvent(o.id, "renew_offer", told ? "" : "no message could be sent: call the owner");
        done.renew++;
      }
    }
    const liveDays = Math.floor((now.getTime() - (o.liveAt?.getTime() ?? now.getTime())) / DAY);
    if (liveDays >= 30 && liveDays % 30 === 0) { await staff(o, "plan_report", `report for the last 30 days is due`, `plan_report:${o.id}:${liveDays}`); done.reports++; }
    // Still available? 7 days after going live, then every 7 days for rent and 14 for sale.
    if (o.availableAskedAt) {
      if (now.getTime() - o.availableAskedAt.getTime() >= 2 * DAY && status === "available" && o.propertyId) {
        await db.update(properties).set({ status: "hidden", updatedAt: now }).where(eq(properties.id, o.propertyId));
        await matchSupply({ propertyIds: [o.propertyId] }); await refreshSite();
        await addOrderEvent(o.id, HIDDEN);
        await staff(o, "plan_unconfirmed", "owner has not confirmed availability for 48 hours: it is hidden until they do. Call them", `plan_unconfirmed:${o.id}:${o.availableAskedAt.toISOString().slice(0, 10)}`);
        done.hidden++;
      }
      continue;
    }
    const firstCheck = !(o.availableConfirmedAt && o.liveAt && o.availableConfirmedAt.getTime() > o.liveAt.getTime() + 60_000);
    const every = firstCheck || o.purpose === "rent" ? 7 : 14;
    if (now.getTime() - (o.availableConfirmedAt ?? o.liveAt ?? now).getTime() >= every * DAY) {
      const told = await tellOwner(o, o.language === "ar" ? `هل عقارك في الطلب ${o.number} ما زال متاحا؟ أكّد لنا من الرابط حتى نستمر في عرضه.` : `Is the property in your order ${o.number} still available? Please confirm with this link so we keep offering it.`, "plan_available", `plan_available:${day}`);
      // The 48 hours only count when the question really reached the owner; otherwise a person calls.
      if (told) { await db.update(planOrders).set({ availableAskedAt: now }).where(eq(planOrders.id, o.id)); done.asked++; }
      else await staff(o, "plan_available", "ask the owner by phone if it is still available (no message could be sent)", `plan_available:${o.id}:${day.slice(0, 8)}${Math.floor(Number(day.slice(8)) / 7)}`);
    }
  }
  return done;
}

// ---- Lists for staff ----------------------------------------------------------------------------------------------------
export async function listOrders(opts: { stage?: OrderStage; open?: boolean; limit?: number; /** only what staff offered */ proposals?: boolean; /** everything except offers nobody accepted */ campaigns?: boolean } = {}) {
  return db.select({ o: planOrders, name: contacts.name, code: properties.code }).from(planOrders).innerJoin(contacts, eq(planOrders.contactId, contacts.id))
    .leftJoin(properties, eq(planOrders.propertyId, properties.id))
    .where(opts.proposals ? isNotNull(planOrders.proposal) : opts.campaigns ? sql`(${planOrders.proposal} is null or ${planOrders.stage} <> 'new') and (${planOrders.proposal} is null or ${planOrders.paidAt} is not null or ${planOrders.stage} <> 'cancelled')`
      : opts.stage ? eq(planOrders.stage, opts.stage) : opts.open ? sql`${planOrders.stage} not in ('done', 'cancelled')` : undefined)
    .orderBy(desc(planOrders.id)).limit(opts.limit ?? 100);
}
export async function orderByNumber(raw: string) {
  const digits = raw.replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).match(/\d+/)?.[0];
  if (!digits) return null;
  const [row] = await db.select().from(planOrders).where(eq(planOrders.number, `AQ-O-${digits.replace(/^0+/, "").padStart(4, "0")}`));
  return row ?? null;
}
export async function orderPage(id: number) {
  const order = await orderById(id);
  if (!order) return null;
  const [[contact], events, tasks, reports, [terms], [property], [invoice]] = await Promise.all([
    db.select().from(contacts).where(eq(contacts.id, order.contactId)),
    db.select().from(planOrderEvents).where(eq(planOrderEvents.orderId, id)).orderBy(desc(planOrderEvents.id)),
    db.select().from(planOrderTasks).where(eq(planOrderTasks.orderId, id)).orderBy(planOrderTasks.id),
    db.select().from(planReports).where(eq(planReports.orderId, id)).orderBy(desc(planReports.fromDate)),
    order.termsId ? db.select().from(planTerms).where(eq(planTerms.id, order.termsId)) : Promise.resolve([]),
    order.propertyId ? db.select().from(properties).where(eq(properties.id, order.propertyId)) : Promise.resolve([]),
    order.invoiceId ? db.select().from(invoices).where(eq(invoices.id, order.invoiceId)) : Promise.resolve([]),
  ]);
  return { order, contact, events, tasks, reports, terms: terms ?? null, property: property ?? null, invoice: invoice ?? null };
}
export type { PlanKey };
