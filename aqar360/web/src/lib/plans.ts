// Marketing plans for property owners (client brief V5): what customers may see, and what stays inside.
//
// publicPlans() is the ONLY source for the website, the public API and the customer agent. It returns names, visible
// features, visible platforms and approved (published) totals, nothing else. Production prices, supplier fees, the
// exchange rate, percentages and notes are read only by the admin pages and the admin's own WhatsApp chat.
// Every change goes through a function here, is written to plan_changes with the values before and after, and can be undone.
import { type Dictionary, getDictionary } from "@/i18n/dictionaries";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  CHANNEL_MODES, type ChannelMode, marketingPlans, PLAN_DAYS, PLAN_KEYS, PLAN_PURPOSES, planChanges, planChannels, type PlanFeature,
  type PlanKey, planPrices, type PlanPurpose, planTerms, settings,
} from "@/db/schema";

import { changes, stable } from "./actor";
import { audit } from "./auth";

export { PLAN_DAYS, PLAN_KEYS, PLAN_PURPOSES };
type Lang = "ar" | "en";
export type Who = { via: "admin" | "whatsapp"; name?: string; userId?: number; /** changes with the same batch are undone together */ batch?: string };
export type Plan = typeof marketingPlans.$inferSelect;
export type Channel = typeof planChannels.$inferSelect;
export type Price = typeof planPrices.$inferSelect;
const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

/** The website sections, forms and menus read cached content: a change must show at once. Outside Next (tests) this is a no-op. */
export async function refreshSite() {
  try {
    const { revalidateTag } = await import("next/cache");
    revalidateTag("aqar-content");
  } catch { /* not inside a request */ }
}

// ---- What customers see ------------------------------------------------------------------------------------------
export type PublicPlan = {
  key: PlanKey; name: string; tagline: string; features: string[];
  /** Platforms with paid promotion, and those where the listing is published. `only` = just for sale (or rent). */
  paid: { key: string; name: string; only?: PlanPurpose }[];
  published_on: { key: string; name: string; only?: PlanPurpose }[];
  /** Approved totals only; an empty list means "the price is shown once it is approved for your property". */
  prices: { purpose: PlanPurpose; days: number; total: number }[];
};

export async function publicPlans(lang: Lang): Promise<PublicPlan[]> {
  const [plans, channels, prices] = await Promise.all([
    db.select().from(marketingPlans).where(eq(marketingPlans.public, true)).orderBy(asc(marketingPlans.sort)),
    db.select().from(planChannels).where(and(eq(planChannels.public, true), eq(planChannels.active, true))).orderBy(asc(planChannels.sort)),
    db.select().from(planPrices).where(eq(planPrices.published, true)).orderBy(asc(planPrices.days)),
  ]);
  const on = (key: PlanKey, modes: ChannelMode[]) => channels.filter((c) => modes.includes(c.modes[key] ?? "none"))
    .map((c) => ({ key: c.key, name: lang === "ar" ? c.nameAr : c.nameEn, ...(c.purpose === "both" ? {} : { only: c.purpose }) }));
  return plans.map((p) => ({
    key: p.key, name: lang === "ar" ? p.nameAr : p.nameEn, tagline: lang === "ar" ? p.taglineAr : p.taglineEn,
    features: p.features.filter((f) => f.public).map((f) => (lang === "ar" ? f.ar : f.en)),
    paid: on(p.key, ["paid"]), published_on: on(p.key, ["listing", "organic"]),
    prices: prices.filter((x) => x.planKey === p.key).map((x) => ({ purpose: x.purpose, days: x.days, total: x.total })),
  }));
}

/** The approved total a customer pays, or null when it is not published. */
export async function publishedPrice(plan: PlanKey, purpose: PlanPurpose, days: number) {
  const [row] = await db.select({ total: planPrices.total }).from(planPrices).innerJoin(marketingPlans, eq(marketingPlans.key, planPrices.planKey))
    .where(and(eq(planPrices.planKey, plan), eq(planPrices.purpose, purpose), eq(planPrices.days, days), eq(planPrices.published, true), eq(marketingPlans.public, true)));
  return row?.total ?? null;
}

/** The agreement in force for a purpose; null while it is still a draft (drafts never reach customers). */
export async function approvedTerms(purpose: PlanPurpose) {
  const [row] = await db.select().from(planTerms).where(and(eq(planTerms.purpose, purpose), eq(planTerms.status, "approved")))
    .orderBy(desc(planTerms.version)).limit(1);
  return row ?? null;
}

// ---- Internal prices ---------------------------------------------------------------------------------------------
export type PlanMoney = { usdRate: number | null; usdMarkupPct: number | null; managementPct: number | null;
  /** What the card provider keeps from each payment: a percentage, a fixed amount and the tax on that fee. */
  payPct: number | null; payFixed: number | null; payVatPct: number | null };
const MONEY_KEY = "planMoney";
export async function planMoney(): Promise<PlanMoney> {
  const [row] = await db.select().from(settings).where(eq(settings.key, MONEY_KEY));
  const v = (row?.value ?? {}) as Partial<PlanMoney>;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
  return { usdRate: n(v.usdRate), usdMarkupPct: n(v.usdMarkupPct), managementPct: n(v.managementPct), payPct: n(v.payPct), payFixed: n(v.payFixed), payVatPct: n(v.payVatPct) };
}

export type Calc = {
  total: number | null; // null when something needed is not entered yet
  production: number | null; marketing: number; management: number; fees: number;
  lines: { key: string; name: string; perMonth: number }[];
  missing: string[]; // needed before there is a total
  notIncluded: string[]; // platforms whose fee is not entered: the total does not cover them
};

/** One platform for 30 days, in OMR with its VAT. null = the fee is not entered. */
export function channelCost(c: Channel, mode: ChannelMode, purpose: PlanPurpose, money: PlanMoney): number | null {
  const promo = mode === "paid" ? (purpose === "sale" ? c.saleFee : c.rentFee) : 0;
  if (mode === "paid" ? promo == null && c.listingFee == null : c.listingFee == null) return null;
  let amount = (c.listingFee ?? 0) + (promo ?? 0);
  if (!c.vatIncluded) amount *= 1 + c.vatRate / 100;
  if (c.currency === "USD") {
    if (money.usdRate == null) return null;
    amount *= money.usdRate * (1 + (money.usdMarkupPct ?? 0) / 100);
  }
  return amount;
}

/** Production once + (platforms per 30 days + our management share) × months. Rounded only at the end. */
export function calcPrice(plan: Plan, channels: Channel[], money: PlanMoney, purpose: PlanPurpose, days: number, opts: { production?: boolean } = {}): Calc {
  const missing: string[] = [], notIncluded: string[] = [];
  const withProduction = opts.production !== false;
  if (withProduction && plan.productionPrice == null) missing.push(`production price of ${plan.nameEn}`);
  if (money.managementPct == null) missing.push("management %");
  const used = channels.filter((c) => c.active && (c.purpose === "both" || c.purpose === purpose));
  if (used.some((c) => c.currency === "USD" && (c.modes[plan.key] ?? "none") === "paid")) {
    if (money.usdRate == null) missing.push("USD rate");
    if (money.usdMarkupPct == null) missing.push("USD markup %");
  }
  const lines: Calc["lines"] = [];
  for (const c of used) {
    const mode = c.modes[plan.key] ?? "none";
    if (mode !== "paid" && mode !== "listing") continue;
    const cost = channelCost(c, mode, purpose, money);
    if (cost == null) {
      if (mode === "paid") { if (c.currency !== "USD" || money.usdRate != null) missing.push(`${c.nameEn} fee`); } else notIncluded.push(c.nameEn);
      continue;
    }
    lines.push({ key: c.key, name: c.nameEn, perMonth: cost });
  }
  const marketing = lines.reduce((sum, l) => sum + l.perMonth, 0);
  const management = marketing * ((money.managementPct ?? 0) / 100);
  const production = withProduction ? plan.productionPrice : 0;
  const cost = (production ?? 0) + (marketing + management) * (days / 30);
  // The card fee is taken from the whole amount paid, so the total is solved for: after the fee, the cost is still covered.
  const feeVat = 1 + (money.payVatPct ?? 0) / 100, share = ((money.payPct ?? 0) / 100) * feeVat;
  if (money.payPct == null && money.payFixed == null) notIncluded.push("card payment fee");
  const full = share < 1 ? (cost + (money.payFixed ?? 0) * feeVat) / (1 - share) : cost;
  const total = missing.length ? null : r3(full);
  return { total, production, marketing: r3(marketing), management: r3(management), fees: r3(full - cost), lines: lines.map((l) => ({ ...l, perMonth: r3(l.perMonth) })), missing, notIncluded };
}

/** Everything about the plans, for the admin only. */
export async function internalPlans() {
  const [plans, channels, prices, money] = await Promise.all([
    db.select().from(marketingPlans).orderBy(asc(marketingPlans.sort)), db.select().from(planChannels).orderBy(asc(planChannels.sort)),
    db.select().from(planPrices), planMoney(),
  ]);
  return { plans, channels, prices, money };
}

export type PriceRow = { plan: PlanKey; planName: string; purpose: PlanPurpose; days: number; calculated: number | null; total: number | null; published: boolean; approvedBy: string | null };
/** All 18 prices: what the calculator says now, what was set, and whether customers see it. */
export async function priceTable(): Promise<PriceRow[]> {
  const { plans, channels, prices, money } = await internalPlans();
  return plans.flatMap((p) => PLAN_PURPOSES.flatMap((purpose) => PLAN_DAYS.map((days) => {
    const row = prices.find((x) => x.planKey === p.key && x.purpose === purpose && x.days === days);
    return { plan: p.key, planName: p.nameEn, purpose, days, calculated: calcPrice(p, channels, money, purpose, days).total,
      total: row?.total ?? null, published: row?.published ?? false, approvedBy: row?.approvedBy ?? null };
  })));
}

/** Published prices that are now below what the package costs to deliver. */
export const belowCost = (rows: PriceRow[]) => rows.filter((r) => r.published && r.total != null && r.calculated != null && r.total < r.calculated - 0.0005);

// ---- Changes (admin page and admin WhatsApp) -----------------------------------------------------------------------
export type ChangeResult = { ok: true; id: number; summary: string; now?: Record<string, unknown> } | { ok: false; error: string };
type Json = Record<string, unknown>;

async function log(entity: typeof planChanges.$inferInsert["entity"], key: string, summary: string, before: Json | null, after: Json | null, who: Who): Promise<ChangeResult> {
  const [row] = await db.insert(planChanges).values({ entity, entityKey: key, summary: summary.slice(0, 500), before, after, via: who.via, byName: (who.name ?? "").slice(0, 120), batch: who.batch ?? null }).returning();
  await audit(`plan_${entity}_changed`, entity, key, { change: row.id, text: summary.slice(0, 500), ...(before || after ? changes(before, after ?? {}) : {}) }, who.userId ?? null);
  await refreshSite();
  return { ok: true, id: row.id, summary, now: after ?? undefined };
}
const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const amount = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1_000_000 ? r3(v) : undefined);
const same = (a: unknown, b: unknown) => stable(a ?? null) === stable(b ?? null);
/** Keeps only the fields that really change. */
function diff(row: Json, patch: Json) {
  const before: Json = {}, after: Json = {};
  for (const [k, v] of Object.entries(patch)) if (v !== undefined && !same(row[k], v)) { before[k] = row[k] ?? null; after[k] = v; }
  return Object.keys(after).length ? { before, after } : null;
}
const show = (v: unknown) => (v == null || v === "" ? "empty" : typeof v === "boolean" ? (v ? "yes" : "no") : typeof v === "object" ? JSON.stringify(v) : String(v));
const describe = (d: { before: Json; after: Json }) => Object.keys(d.after).map((k) => (k === "features" ? "features updated" : `${k}: ${show(d.before[k])} → ${show(d.after[k])}`)).join("; ");

async function patchPlan(plan: Plan, patch: Partial<Plan>, who: Who, summary?: string): Promise<ChangeResult> {
  const d = diff(plan, patch as Json);
  if (!d) return { ok: false, error: "nothing changes: it already has that value" };
  if (typeof d.after.nameAr === "string" && !d.after.nameAr) return { ok: false, error: "the Arabic name cannot be empty" };
  if (typeof d.after.nameEn === "string" && !d.after.nameEn) return { ok: false, error: "the English name cannot be empty" };
  await db.update(marketingPlans).set({ ...(d.after as Partial<Plan>), updatedAt: new Date() }).where(eq(marketingPlans.id, plan.id));
  return log("plan", plan.key, summary ?? `${plan.nameEn}: ${describe(d)}`, d.before, d.after, who);
}
export async function planByKey(key: string) {
  const [plan] = await db.select().from(marketingPlans).where(eq(marketingPlans.key, key as PlanKey));
  return plan ?? null;
}

export type PlanPatch = { nameAr?: string; nameEn?: string; taglineAr?: string; taglineEn?: string; public?: boolean; internalNote?: string; productionPrice?: number | null };
export async function editPlan(key: string, patch: PlanPatch, who: Who): Promise<ChangeResult> {
  const plan = await planByKey(key);
  if (!plan) return { ok: false, error: `no package "${key}" (basic, advanced, premium)` };
  if (patch.productionPrice != null && amount(patch.productionPrice) === undefined) return { ok: false, error: "production price must be a positive number" };
  return patchPlan(plan, {
    ...(patch.nameAr !== undefined ? { nameAr: clean(patch.nameAr, 80) } : {}), ...(patch.nameEn !== undefined ? { nameEn: clean(patch.nameEn, 80) } : {}),
    ...(patch.taglineAr !== undefined ? { taglineAr: clean(patch.taglineAr, 200) } : {}), ...(patch.taglineEn !== undefined ? { taglineEn: clean(patch.taglineEn, 200) } : {}),
    ...(patch.public !== undefined ? { public: patch.public } : {}), ...(patch.internalNote !== undefined ? { internalNote: String(patch.internalNote).trim().slice(0, 2000) } : {}),
    ...(patch.productionPrice !== undefined ? { productionPrice: patch.productionPrice === null ? null : amount(patch.productionPrice)! } : {}),
  }, who);
}

export type FeatureEdit = { action: "add" | "remove" | "show" | "hide" | "edit"; feature?: string; ar?: string; en?: string; public?: boolean };
const norm = (v: string) => v.toLowerCase().replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
/** One line of "what you get". `feature` = its number (1, 2, …), its id, or part of its text. */
export async function editFeature(key: string, edit: FeatureEdit, who: Who): Promise<ChangeResult> {
  const plan = await planByKey(key);
  if (!plan) return { ok: false, error: `no package "${key}" (basic, advanced, premium)` };
  const list = plan.features.map((f) => ({ ...f }));
  if (edit.action === "add") {
    const ar = clean(edit.ar, 160), en = clean(edit.en, 160);
    if (!ar || !en) return { ok: false, error: "a new line needs its Arabic and English text" };
    if (list.length >= 20) return { ok: false, error: "at most 20 lines per package" };
    if (list.some((f) => norm(f.ar) === norm(ar) || norm(f.en) === norm(en))) return { ok: false, error: "that line is already in the package" };
    const feature: PlanFeature = { id: `f${Date.now().toString(36)}`, ar, en, public: edit.public !== false };
    return patchPlan(plan, { features: [...list, feature] }, who, `${plan.nameEn}: added "${en}"${feature.public ? "" : " (internal)"}`);
  }
  const wanted = norm(String(edit.feature ?? ""));
  if (!wanted) return { ok: false, error: "which line? give its number or its text" };
  const byText = list.filter((f) => norm(f.ar).includes(wanted) || norm(f.en).includes(wanted));
  const at = /^\d+$/.test(wanted) ? Number(wanted) - 1 : list.some((f) => f.id === wanted) ? list.findIndex((f) => f.id === wanted)
    : byText.length === 1 ? list.indexOf(byText[0]) : -1;
  if (!(at >= 0 && at < list.length)) {
    return { ok: false, error: `${byText.length > 1 ? "more than one line fits" : "no such line"}. Lines: ${list.map((f, i) => `${i + 1}. ${f.en} / ${f.ar}`).join(" | ")}` };
  }
  const f = list[at];
  if (edit.action === "remove") return patchPlan(plan, { features: list.filter((_, i) => i !== at) }, who, `${plan.nameEn}: removed "${f.en}"`);
  if (edit.action === "edit") {
    const ar = clean(edit.ar, 160), en = clean(edit.en, 160);
    if (!ar && !en) return { ok: false, error: "give the new Arabic and/or English text" };
    list[at] = { ...f, ...(ar ? { ar } : {}), ...(en ? { en } : {}) };
    return patchPlan(plan, { features: list }, who, `${plan.nameEn}: "${f.en}" → "${list[at].en}"`);
  }
  list[at] = { ...f, public: edit.action === "show" };
  return patchPlan(plan, { features: list }, who, `${plan.nameEn}: "${f.en}" is now ${edit.action === "show" ? "visible to customers" : "internal"}`);
}
/** The whole list at once (admin page). */
export async function setFeatures(key: string, features: { id?: string; ar: string; en: string; public: boolean }[], who: Who): Promise<ChangeResult> {
  const plan = await planByKey(key);
  if (!plan) return { ok: false, error: "no such package" };
  const list = features.map((f, i) => ({ id: f.id || `f${Date.now().toString(36)}${i}`, ar: clean(f.ar, 160), en: clean(f.en, 160), public: f.public })).filter((f) => f.ar || f.en)
    .map((f) => ({ ...f, ar: f.ar || f.en, en: f.en || f.ar })).slice(0, 20);
  return patchPlan(plan, { features: list }, who);
}

// Platforms
export type ChannelPatch = { nameAr?: string; nameEn?: string; public?: boolean; active?: boolean; purpose?: "both" | PlanPurpose;
  modes?: Partial<Record<PlanKey, ChannelMode>>; currency?: "OMR" | "USD"; listingFee?: number | null; saleFee?: number | null; rentFee?: number | null;
  vatRate?: number; vatIncluded?: boolean; internalNote?: string };
const CHANNEL_ALIASES: [RegExp, string][] = [[/insta|face|meta|انست|فيس|ميتا/i, "meta"], [/sooq|souq|السوق/i, "opensooq"], [/snap|سناب/i, "snapchat"], [/you ?tube|يوتيوب/i, "youtube"],
  [/google|جوجل|قوقل/i, "google"], [/oman ?real|عمان ريل|عُمان ريل/i, "omanreal"], [/tik|تيك/i, "tiktok"], [/dubizzle|olx|دوبيزل/i, "dubizzle"], [/linked|لينكد/i, "linkedin"],
  [/^(x|twitter|اكس|إكس|تويتر)$/i, "x"], [/^(aqar|عقار|website|الموقع|موقع عقار)$/i, "aqar"]];
export async function channelByName(name: string) {
  const text = name.trim();
  const all = await db.select().from(planChannels);
  return all.find((c) => c.key === text.toLowerCase()) ?? all.find((c) => norm(c.nameEn) === norm(text) || norm(c.nameAr) === norm(text))
    ?? all.find((c) => c.key === CHANNEL_ALIASES.find(([re]) => re.test(text))?.[1]) ?? null;
}
function channelFields(patch: ChannelPatch, current: Partial<Channel>): { ok: true; set: Json } | { ok: false; error: string } {
  const set: Json = {};
  for (const k of ["listingFee", "saleFee", "rentFee"] as const) {
    if (patch[k] === undefined) continue;
    if (patch[k] === null) { set[k] = null; continue; }
    const v = amount(patch[k]);
    if (v === undefined) return { ok: false, error: `${k} must be a positive number` };
    set[k] = v;
  }
  if (patch.vatRate !== undefined) {
    if (!(patch.vatRate >= 0 && patch.vatRate <= 100)) return { ok: false, error: "VAT must be between 0 and 100" };
    set.vatRate = patch.vatRate;
  }
  if (patch.modes) {
    const modes = { ...(current.modes ?? {}) };
    for (const [k, v] of Object.entries(patch.modes) as [PlanKey, ChannelMode][]) {
      if (!PLAN_KEYS.includes(k) || !CHANNEL_MODES.includes(v)) return { ok: false, error: "unknown package or mode" };
      if (v === "none") delete modes[k]; else modes[k] = v;
    }
    set.modes = modes;
  }
  if (patch.nameAr !== undefined && clean(patch.nameAr, 80)) set.nameAr = clean(patch.nameAr, 80);
  if (patch.nameEn !== undefined && clean(patch.nameEn, 80)) set.nameEn = clean(patch.nameEn, 80);
  if (patch.purpose && ["both", "sale", "rent"].includes(patch.purpose)) set.purpose = patch.purpose;
  if (patch.currency && ["OMR", "USD"].includes(patch.currency)) set.currency = patch.currency;
  if (patch.internalNote !== undefined) set.internalNote = String(patch.internalNote).trim().slice(0, 2000);
  for (const k of ["public", "active", "vatIncluded"] as const) if (patch[k] !== undefined) set[k] = patch[k];
  return { ok: true, set };
}
export async function editChannel(name: string, patch: ChannelPatch, who: Who): Promise<ChangeResult> {
  const channel = await channelByName(name);
  if (!channel) return { ok: false, error: `no platform "${name}"` };
  const f = channelFields(patch, channel);
  if (!f.ok) return f;
  const d = diff(channel, f.set);
  if (!d) return { ok: false, error: "nothing changes: it already has that value" };
  await db.update(planChannels).set({ ...(d.after as Partial<Channel>), updatedAt: new Date() }).where(eq(planChannels.id, channel.id));
  return log("channel", channel.key, `${channel.nameEn}: ${describe(d)}`, d.before, d.after, who);
}
export async function addChannel(nameAr: string, nameEn: string, patch: ChannelPatch, who: Who): Promise<ChangeResult> {
  const ar = clean(nameAr, 80), en = clean(nameEn, 80);
  if (!ar || !en) return { ok: false, error: "a new platform needs its Arabic and English name" };
  if (await channelByName(en) ?? await channelByName(ar)) return { ok: false, error: "that platform is already in the list" };
  const f = channelFields(patch, {});
  if (!f.ok) return f;
  const key = (en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `p${Date.now().toString(36)}`).slice(0, 40);
  const [{ next }] = await db.select({ next: sql<number>`coalesce(max(${planChannels.sort}), 0)::int + 1` }).from(planChannels);
  // A new platform is internal until the admin says customers may see it.
  await db.insert(planChannels).values({ public: false, ...(f.set as Partial<Channel>), key, nameAr: ar, nameEn: en, sort: next });
  return log("channel", key, `New platform ${en}`, null, { nameAr: ar, nameEn: en, ...f.set }, who);
}

// Prices
const PURPOSE_NAME = { sale: "sale", rent: "rent" };
export type PriceEdit = { plan: string; purpose: PlanPurpose | "both"; days: number | "all"; total?: number; useCalculated?: boolean; publish?: boolean };
/** Sets, approves, publishes or hides prices. Old orders keep the price they were made with. */
export async function setPrice(edit: PriceEdit, who: Who): Promise<{ ok: true; changes: ChangeResult[]; warnings: string[] } | { ok: false; error: string }> {
  const { plans, channels, prices, money } = await internalPlans();
  const plan = plans.find((p) => p.key === edit.plan);
  if (!plan) return { ok: false, error: `no package "${edit.plan}" (basic, advanced, premium)` };
  const purposes = edit.purpose === "both" ? [...PLAN_PURPOSES] : PLAN_PURPOSES.filter((p) => p === edit.purpose);
  const daysList = edit.days === "all" ? [...PLAN_DAYS] : PLAN_DAYS.filter((d) => d === edit.days);
  if (!purposes.length || !daysList.length) return { ok: false, error: "purpose must be sale, rent or both, and days 30, 60, 90 or all" };
  if (edit.total !== undefined && !(amount(edit.total)! > 0)) return { ok: false, error: "the price must be a positive number" };
  if (edit.total === undefined && !edit.useCalculated && edit.publish === undefined) return { ok: false, error: "give a price, use the calculated one, or say publish or hide" };
  const todo: { purpose: PlanPurpose; days: number; row?: Price; total: number; calculated: number | null }[] = [];
  // Everything is checked before anything is written.
  for (const purpose of purposes) for (const days of daysList) {
    const row = prices.find((x) => x.planKey === plan.key && x.purpose === purpose && x.days === days);
    const calc = calcPrice(plan, channels, money, purpose, days);
    if (edit.useCalculated && calc.total == null) return { ok: false, error: `the calculator cannot give a price yet, missing: ${calc.missing.join(", ")}` };
    const total = edit.useCalculated ? calc.total! : edit.total !== undefined ? amount(edit.total)! : row?.total;
    if (total == null) return { ok: false, error: `${plan.nameEn} ${PURPOSE_NAME[purpose]} ${days} days has no price yet: set one first` };
    todo.push({ purpose, days, row, total, calculated: calc.total });
  }
  const changes: ChangeResult[] = [], warnings: string[] = [];
  for (const t of todo) {
    const published = edit.publish ?? t.row?.published ?? false;
    const label = `${plan.nameEn} ${PURPOSE_NAME[t.purpose]} ${t.days} days`;
    const d = diff((t.row ?? {}) as Json, { total: t.total, published });
    if (!d) continue;
    const approved = published ? { approvedBy: who.name || (who.via === "whatsapp" ? "Admin (WhatsApp)" : "Admin"), approvedAt: new Date() } : { approvedBy: null, approvedAt: null };
    await db.insert(planPrices).values({ planKey: plan.key, purpose: t.purpose, days: t.days, total: t.total, published, ...approved })
      .onConflictDoUpdate({ target: [planPrices.planKey, planPrices.purpose, planPrices.days], set: { total: t.total, published, ...approved, updatedAt: new Date() } });
    const parts = [...("total" in d.after ? [`${t.row ? `${t.row.total} → ` : ""}${t.total} OMR`] : []), ...("published" in d.after || !t.row ? [published ? "customers can see it" : "hidden from customers"] : [])];
    changes.push(await log("price", `${plan.key}:${t.purpose}:${t.days}`, `${label}: ${parts.join(", ")}`, t.row ? { total: t.row.total, published: t.row.published } : null, { total: t.total, published }, who));
    if (published && !plan.public) warnings.push(`${plan.nameEn} itself is hidden, so customers do not see this price yet`);
    if (published && t.calculated != null && t.total < t.calculated - 0.0005) warnings.push(`${label}: ${t.total} OMR is below the calculated cost of ${t.calculated} OMR`);
  }
  if (!changes.length) return { ok: false, error: "nothing changes: it already has that price and visibility" };
  return { ok: true, changes, warnings: [...new Set(warnings)] };
}

/** USD rate, markup and our management share (internal). */
export async function setMoney(patch: Partial<Record<keyof PlanMoney, number | null>>, who: Who): Promise<ChangeResult> {
  const now = await planMoney();
  for (const v of Object.values(patch)) if (v != null && !(Number.isFinite(v) && v >= 0 && v <= 1000)) return { ok: false, error: "must be a positive number" };
  const d = diff(now, patch as Json);
  if (!d) return { ok: false, error: "nothing changes: it already has that value" };
  const value = { ...now, ...d.after };
  await db.insert(settings).values({ key: MONEY_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  return log("money", MONEY_KEY, describe(d), d.before, d.after, who);
}

// Agreements
export async function termsList() {
  return db.select().from(planTerms).orderBy(asc(planTerms.purpose), desc(planTerms.version));
}
/** Saves a new version as a draft: an approved agreement is never edited, because orders point to the text they accepted. */
export async function addTerms(purpose: PlanPurpose, title: string, body: string, who: Who): Promise<ChangeResult> {
  const text = body.replace(/\r/g, "").trim();
  if (text.length < 200) return { ok: false, error: "the agreement text is too short" };
  const [{ next }] = await db.select({ next: sql<number>`coalesce(max(${planTerms.version}), 0)::int + 1` }).from(planTerms).where(eq(planTerms.purpose, purpose));
  const [row] = await db.insert(planTerms).values({ purpose, version: next, title: clean(title, 200) || "Agreement", body: text.slice(0, 200_000) }).returning();
  return log("terms", purpose, `${purpose} agreement version ${next} saved as a draft`, null, { draft: row.id }, who);
}
export async function approveTerms(id: number, who: Who): Promise<ChangeResult> {
  const [row] = await db.select().from(planTerms).where(eq(planTerms.id, id));
  if (!row) return { ok: false, error: "no such agreement" };
  if (row.status === "approved") return { ok: false, error: "this version is already in force" };
  const old = await approvedTerms(row.purpose);
  await setTermsInForce(row.purpose, id, who.name ?? "");
  return log("terms", row.purpose, `${row.purpose} agreement version ${row.version} is now in force`, { inForce: old?.id ?? null }, { inForce: id }, who);
}
async function setTermsInForce(purpose: PlanPurpose, id: number | null, by: string) {
  await db.transaction(async (tx) => {
    await tx.update(planTerms).set({ status: "retired" }).where(and(eq(planTerms.purpose, purpose), eq(planTerms.status, "approved")));
    if (id) await tx.update(planTerms).set({ status: "approved", approvedBy: by, approvedAt: new Date() }).where(eq(planTerms.id, id));
  });
}

// History and undo
export const recentChanges = (limit = 20) => db.select().from(planChanges).orderBy(desc(planChanges.id)).limit(limit);
/** Puts back the values from before a change (the last one when no id is given). */
export async function undoChange(id: number | null, who: Who): Promise<ChangeResult> {
  const [c] = id ? await db.select().from(planChanges).where(eq(planChanges.id, id))
    : await db.select().from(planChanges).where(and(isNull(planChanges.undoneAt), sql`${planChanges.summary} not like 'Undone:%'`)).orderBy(desc(planChanges.id)).limit(1);
  if (!c) return { ok: false, error: "there is no change to undo" };
  if (c.undoneAt) return { ok: false, error: "that change was already undone" };
  const [newer] = await db.select({ id: planChanges.id }).from(planChanges).where(and(eq(planChanges.entity, c.entity), eq(planChanges.entityKey, c.entityKey),
    isNull(planChanges.undoneAt), sql`${planChanges.id} > ${c.id}`, sql`${planChanges.summary} not like 'Undone:%'`,
    // Only a later change to the same fields blocks it.
    sql`exists (select 1 from jsonb_object_keys(coalesce(${planChanges.after}, '{}'::jsonb)) k where k in (select jsonb_object_keys(coalesce(${JSON.stringify(c.after ?? {})}::jsonb, '{}'::jsonb))))`)).limit(1);
  if (newer) return { ok: false, error: `it was changed again after that (change ${newer.id}): undo the later one first` };
  const before = c.before as Json | null;
  if (c.entity === "plan" && before) await db.update(marketingPlans).set({ ...(before as Partial<Plan>), updatedAt: new Date() }).where(eq(marketingPlans.key, c.entityKey as PlanKey));
  else if (c.entity === "channel") {
    if (before) await db.update(planChannels).set({ ...(before as Partial<Channel>), updatedAt: new Date() }).where(eq(planChannels.key, c.entityKey));
    else await db.delete(planChannels).where(eq(planChannels.key, c.entityKey));
  } else if (c.entity === "price") {
    const [plan, purpose, days] = c.entityKey.split(":");
    const where = and(eq(planPrices.planKey, plan as PlanKey), eq(planPrices.purpose, purpose as PlanPurpose), eq(planPrices.days, Number(days)));
    if (before) {
      const published = before.published === true;
      await db.update(planPrices).set({ total: Number(before.total), published, updatedAt: new Date(),
        ...(published ? { approvedBy: who.name || "Admin", approvedAt: new Date() } : { approvedBy: null, approvedAt: null }) }).where(where);
    } else await db.delete(planPrices).where(where);
  } else if (c.entity === "money" && before) {
    const value = { ...(await planMoney()), ...before };
    await db.insert(settings).values({ key: MONEY_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  } else if (c.entity === "terms" && before && "inForce" in before) await setTermsInForce(c.entityKey as PlanPurpose, (before.inForce as number | null) ?? null, who.name ?? "");
  else return { ok: false, error: "that kind of change cannot be undone" };
  await db.update(planChanges).set({ undoneAt: new Date() }).where(eq(planChanges.id, c.id));
  return log(c.entity, c.entityKey, `Undone: ${c.summary}`, c.after as Json | null, before, who);
}

/** Undoes the last change, together with everything changed in the same go (one WhatsApp message). */
/** `by`: only the changes that person made (several admins write on WhatsApp). */
export async function undoLast(who: Who, by?: string): Promise<{ ok: true; undone: string[] } | { ok: false; error: string }> {
  const open = and(isNull(planChanges.undoneAt), sql`${planChanges.summary} not like 'Undone:%'`, by ? eq(planChanges.byName, by.slice(0, 120)) : undefined);
  const [last] = await db.select().from(planChanges).where(open).orderBy(desc(planChanges.id)).limit(1);
  if (!last) return { ok: false, error: "there is no change to undo" };
  const group = last.batch ? await db.select().from(planChanges).where(and(open, eq(planChanges.batch, last.batch))).orderBy(desc(planChanges.id)) : [last];
  const undone: string[] = [];
  for (const c of group) {
    const r = await undoChange(c.id, who);
    if (!r.ok) return undone.length ? { ok: true, undone } : r;
    undone.push(c.summary);
  }
  return { ok: true, undone };
}

// ---- Plans in words, for the customer agent ------------------------------------------------------------------------
export const PLANS_PATH = "/market-my-property";
/** What the customer agent knows about the packages: exactly the public view, as short lines. Empty when no package is public. */
/** What the "Market my property" form lets an owner choose, and what its page answers: true for the agent too. */
function formText(lang: Lang, words: Dictionary) {
  const ar = lang === "ar", mk = words.site, list = (x: string[]) => x.join(ar ? "، " : ", ");
  return [
    `${ar ? "المدة في النموذج يختارها المالك" : "In the form the owner chooses the period"}: ${list(mk.mk.durations.map((d) => d[1]))}. ${ar
      ? "وأي مدة منها يختارها، يراجع الفريق طلبه ويرد عليه بالعرض والسعر" : "Whichever of them is chosen, the team looks at the request and comes back with the offer and price"}`,
    `${ar ? "والمنصات يختارها المالك من النموذج، وحدة أو أكثر" : "In the form the owner ticks the platforms they want, one or more"}: ${list(mk.mk.platforms.map((p) => p[1]))}`,
    `${ar ? "الباقة في النموذج اختيارية" : "Choosing a package in the form is optional"}`,
    ...mk.faq.market.map((f) => `- ${f.q} ${f.a}`),
  ];
}
export function plansText(plans: PublicPlan[], lang: Lang, site: string, /** the website's words with the admin's changes (dictionaryNow) */ words: Dictionary = getDictionary(lang)) {
  if (!plans.length) return "";
  const ar = lang === "ar";
  const P = ar ? { sale: "البيع", rent: "التأجير" } : { sale: "sale", rent: "rent" };
  const names = (list: PublicPlan["paid"]) => list.map((c) => (c.only ? `${c.name} (${ar ? `${c.only === "sale" ? "للبيع" : "للإيجار"} فقط` : `${P[c.only]} only`})` : c.name)).join(ar ? "، " : ", ");
  return [
    ...plans.map((p) => [`${p.name} (${p.key})${p.tagline ? `: ${p.tagline}` : ""}`,
      `- ${ar ? "تشمل" : "Includes"}: ${p.features.join(ar ? "، " : ", ")}`,
      ...(p.paid.length ? [`- ${ar ? "إعلانات مدفوعة على" : "Paid ads on"}: ${names(p.paid)}`] : []),
      ...(p.published_on.length ? [`- ${ar ? "ونشر على" : "Also published on"}: ${names(p.published_on)}`] : []),
      p.prices.length ? `- ${ar ? "السعر النهائي" : "Final price"}: ${p.prices.map((x) => `${P[x.purpose]} ${x.days} ${ar ? "يوم" : "days"} = ${x.total} ${ar ? "ر.ع" : "OMR"}`).join(ar ? "، " : ", ")}`
        : `- ${ar ? "السعر: غير معلن بعد، يحدده الفريق حسب العقار" : "Price: not announced yet, the team confirms it for the property"}`].join("\n")),
    ar ? "وين: عقارات محافظة مسقط فقط" : "Where: properties in Muscat Governorate only",
    `${plans.some((p) => p.prices.length) ? `${ar ? "مدد الباقات اللي لها سعر" : "Periods the packages are priced for"}: 30 / 60 / 90 ${ar ? "يوم" : "days"}. ` : ""}${ar ? "الطلب من هنا" : "Order here"}: ${site}/${lang}${PLANS_PATH}`,
    ...formText(lang, words),
  ].join("\n");
}
