"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";

import { db } from "@/db";
import { CHANNEL_MODES, type ChannelMode, type OrderStage, planChannels, PLAN_DAYS, PLAN_KEYS, PLAN_PURPOSES, planOrders, type PlanPurpose, planReports, type ReportChannel } from "@/db/schema";
import { auditChange, requireApp } from "@/lib/auth";
import { addOrderCost, moveOrder, saveReport, sendFiles, sendPriceAdvice, setOrderPrice, tickTask } from "@/lib/plan-orders";
import { createProposal, sendProposal } from "@/lib/plan-proposals";
import { addChannel, addTerms, approveTerms, type ChangeResult, editChannel, editPlan, priceTable, setFeatures, setMoney, setPrice, undoChange, type Who } from "@/lib/plans";

const EDITORS = ["admin", "manager"] as const;
async function who(): Promise<Who & { name: string; userId: number }> {
  const user = await requireApp("crm", [...EDITORS]);
  return { via: "admin", name: user.name, userId: user.id };
}
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const on = (f: FormData, k: string) => f.get(k) === "on";
/** "" → null (cleared); a number → the number; anything else → NaN, which the library refuses. */
const num = (f: FormData, k: string) => (text(f, k) === "" ? null : Number(text(f, k).replace(/,/g, "")));
const NOTHING = /^nothing changes/;
/** Back to the page the form is on: the packages page (one tab each) or the platforms page. */
function finish(tab: string, results: ({ ok: boolean; error?: string } | null)[]): never {
  const bad = results.find((r): r is { ok: false; error: string } => !!r && !r.ok && !NOTHING.test(r.error ?? ""));
  revalidatePath("/admin/plans", "layout");
  redirect(`${tab === "platforms" ? "/admin/plans/platforms?" : `/admin/plans/packages?tab=${tab}&`}${bad ? `error=${encodeURIComponent(bad.error.slice(0, 300))}` : "saved=1"}`);
}

export async function savePlan(f: FormData) {
  const w = await who();
  const key = text(f, "key");
  const n = Math.min(Number(f.get("count")) || 0, 25);
  const a = await editPlan(key, { nameAr: text(f, "nameAr"), nameEn: text(f, "nameEn"), taglineAr: text(f, "taglineAr"), taglineEn: text(f, "taglineEn"),
    public: on(f, "public"), internalNote: text(f, "internalNote"), productionPrice: num(f, "productionPrice") }, w);
  const b = await setFeatures(key, Array.from({ length: n }, (_, i) => ({ id: text(f, `f${i}_id`) || undefined, ar: text(f, `f${i}_ar`), en: text(f, `f${i}_en`), public: on(f, `f${i}_public`) })), w);
  finish((PLAN_KEYS as readonly string[]).includes(key) ? key : PLAN_KEYS[0], [a, b]);
}

export async function savePrices(f: FormData) {
  const w = await who();
  const fill = f.get("fill") === "1";
  const results: { ok: boolean; error?: string }[] = [];
  const had = await priceTable();
  for (const plan of PLAN_KEYS) for (const purpose of PLAN_PURPOSES) for (const days of PLAN_DAYS) {
    const k = `${plan}_${purpose}_${days}`;
    const total = num(f, k);
    if (total === null) {
      // Calculated prices are filled in unpublished: publishing stays a separate, deliberate tick.
      const old = had.find((r) => r.plan === plan && r.purpose === purpose && r.days === days);
      if (fill) results.push(await setPrice({ plan, purpose, days, useCalculated: true, publish: false }, w));
      else if (on(f, `${k}_pub`)) results.push({ ok: false, error: `${plan} ${purpose} ${days}: a price is needed before it can be published` });
      else if (old?.published) results.push(await setPrice({ plan, purpose, days, publish: false }, w)); // emptied: customers no longer see it
      continue;
    }
    results.push(await setPrice({ plan, purpose, days, total, publish: on(f, `${k}_pub`) }, w));
  }
  finish("prices", results);
}
export async function saveMoney(f: FormData) {
  finish("platforms", [await setMoney({ usdRate: num(f, "usdRate"), usdMarkupPct: num(f, "usdMarkupPct"), managementPct: num(f, "managementPct"),
    payPct: num(f, "payPct"), payFixed: num(f, "payFixed"), payVatPct: num(f, "payVatPct") }, await who())]);
}

const channelPatch = (f: FormData) => ({
  nameAr: text(f, "nameAr"), nameEn: text(f, "nameEn"), public: on(f, "public"), active: on(f, "active"),
  purpose: (["both", "sale", "rent"].includes(text(f, "purpose")) ? text(f, "purpose") : "both") as "both" | PlanPurpose,
  currency: text(f, "currency") === "USD" ? "USD" as const : "OMR" as const, listingFee: num(f, "listingFee"), saleFee: num(f, "saleFee"), rentFee: num(f, "rentFee"),
  vatRate: num(f, "vatRate") ?? 0, vatIncluded: on(f, "vatIncluded"), internalNote: text(f, "internalNote"),
  modes: Object.fromEntries(PLAN_KEYS.map((k) => [k, (CHANNEL_MODES as readonly string[]).includes(text(f, `mode_${k}`)) ? text(f, `mode_${k}`) as ChannelMode : "none"])),
});
export async function saveChannel(f: FormData) {
  const w = await who();
  const key = text(f, "key");
  finish("platforms", [key ? await editChannel(key, channelPatch(f), w) : await addChannel(text(f, "nameAr"), text(f, "nameEn"), channelPatch(f), w)]);
}

export async function saveTerms(f: FormData) {
  const w = await who();
  const purpose = text(f, "purpose") === "rent" ? "rent" : "sale";
  finish("terms", [await addTerms(purpose, text(f, "title"), String(f.get("body") ?? ""), w)]);
}
export async function putTermsInForce(f: FormData) {
  const w = await who();
  if (!on(f, "checked")) finish("terms", [{ ok: false, error: "tick the box first" }]);
  finish("terms", [await approveTerms(Number(f.get("id")), w)]);
}
export async function undoPlanChange(f: FormData) {
  const result: ChangeResult = await undoChange(Number(f.get("id")), await who());
  finish("history", [result]);
}

// ---- Orders -----------------------------------------------------------------------------------------------------------
function backToOrder(id: number, r: { ok: boolean; error?: string; note?: string }): never {
  revalidatePath(`/admin/plans/orders/${id}`);
  redirect(`/admin/plans/orders/${id}?${r.ok ? `saved=1${r.note ? `&note=${encodeURIComponent(r.note.slice(0, 300))}` : ""}` : `error=${encodeURIComponent((r.error ?? "").slice(0, 300))}`}`);
}
export async function moveOrderAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id"));
  backToOrder(id, await moveOrder(id, text(f, "to") as OrderStage, w.name, text(f, "reason")));
}
/** Sold or rented: one step closes everything that belongs to the order. */
export async function closeOrderAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id"));
  const outcome = text(f, "outcome") === "rented" ? "rented" : "sold";
  backToOrder(id, await moveOrder(id, "done", w.name, text(f, "how").slice(0, 60), outcome));
}
export async function filesAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id"));
  backToOrder(id, await sendFiles(id, text(f, "url"), w.name));
}
export async function costAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id"));
  const pick = <T extends string>(k: string, list: readonly T[]) => list.find((x) => x === text(f, k)) ?? list[0];
  const r = await addOrderCost(id, { description: text(f, "description"), amount: num(f, "amount") ?? NaN, spentOn: text(f, "spent_on"),
    category: pick("category", ["marketing", "photography", "other"]), paidFrom: pick("paid_from", ["bank", "card", "petty_cash"]) }, w.userId, w.name);
  revalidatePath("/admin/expenses"); revalidatePath("/admin/finance");
  backToOrder(id, r);
}
export async function orderPriceAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id"));
  backToOrder(id, await setOrderPrice(id, num(f, "total") ?? NaN, w.name));
}
export async function orderNoteAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id"));
  const internalNote = text(f, "internalNote").slice(0, 4000);
  const [had] = await db.select().from(planOrders).where(eq(planOrders.id, id));
  await db.update(planOrders).set({ internalNote, updatedAt: new Date() }).where(eq(planOrders.id, id));
  await auditChange("plan_order_note", "plan_order", id, had, { internalNote }, w.userId);
  backToOrder(id, { ok: true });
}
export async function taskAction(f: FormData) {
  const w = await who();
  const t = await tickTask(Number(f.get("task")), f.get("done") === "1", w.name, { ref: f.has("ref") ? text(f, "ref") : undefined, note: f.has("note") ? text(f, "note") : undefined, checkOn: f.has("check_on") ? text(f, "check_on") : undefined });
  backToOrder(t?.orderId ?? Number(f.get("id")), { ok: !!t, error: "no such task" });
}
export async function adviceAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id"));
  backToOrder(id, await sendPriceAdvice(id, num(f, "low") ?? NaN, num(f, "high") ?? NaN, text(f, "note"), w.name));
}
export async function reportAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id"));
  const channels = await reportNumbers(f);
  backToOrder(id, await saveReport(id, text(f, "from"), text(f, "to"), channels, text(f, "note"), on(f, "publish"), w.name));
}
async function reportNumbers(f: FormData): Promise<ReportChannel[]> {
  const keys = (await db.select({ key: planChannels.key }).from(planChannels)).map((c) => c.key);
  return keys.flatMap((key) => {
    const row: ReportChannel = { key };
    for (const m of ["reach", "views", "clicks", "messages"] as const) { const v = num(f, `${key}_${m}`); if (v !== null && Number.isInteger(v) && v >= 0) row[m] = v; }
    return Object.keys(row).length > 1 ? [row] : [];
  });
}

// ---- Reports page ------------------------------------------------------------------------------------------------------
export async function newReportAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id")), from = text(f, "from");
  const same = and(eq(planReports.orderId, id), eq(planReports.fromDate, from));
  // A new report never replaces one that exists: that one is opened for editing on purpose.
  if (!on(f, "edit")) { const [there] = await db.select({ id: planReports.id }).from(planReports).where(same); if (there) redirect(`/admin/plans/reports/new?edit=${there.id}&error=exists`); }
  const r = await saveReport(id, from, text(f, "to"), await reportNumbers(f), text(f, "note"), f.get("send") === "1", w.name);
  if (!r.ok) redirect(`/admin/plans/reports/new?order=${id}&error=${encodeURIComponent(r.error)}`);
  const [row] = await db.select({ id: planReports.id }).from(planReports).where(same);
  revalidatePath("/admin/plans", "layout");
  redirect(`/admin/plans/reports?id=${row.id}&saved=1`);
}
/** Shows a saved report on the owner's page and tells them. */
export async function sendReportAction(f: FormData) {
  const w = await who();
  const [r] = await db.select().from(planReports).where(eq(planReports.id, Number(f.get("id")) || 0));
  if (!r) redirect("/admin/plans/reports");
  const out = await saveReport(r.orderId, r.fromDate, r.toDate, r.channels, r.note, true, w.name);
  revalidatePath("/admin/plans", "layout");
  redirect(`/admin/plans/reports?id=${r.id}&${out.ok ? `sent=${out.told === false ? "link" : "1"}` : "error=1"}`);
}

// ---- Proposals ---------------------------------------------------------------------------------------------------------
export async function proposalAction(f: FormData) {
  const w = await who();
  const pick = <T extends string>(k: string, list: readonly T[]) => list.find((x) => x === text(f, k)) ?? list[0];
  const r = await createProposal({ about: text(f, "about"), name: text(f, "name"), phone: text(f, "phone"), language: pick("language", ["ar", "en"]), plan: pick("plan", PLAN_KEYS), purpose: pick("purpose", PLAN_PURPOSES),
    days: Number(f.get("days")), total: num(f, "total") ?? NaN, note: String(f.get("note") ?? ""), validDays: num(f, "validDays") ?? 7, withReport: on(f, "withReport") }, w);
  if (!r.ok) redirect(`/admin/plans/proposal?about=${encodeURIComponent(text(f, "about"))}&error=${r.error}`);
  const sent = f.get("send") === "1" ? await sendProposal(r.id, w.name) : null;
  revalidatePath("/admin/plans", "layout");
  redirect(`/admin/plans/proposal?made=${r.id}${sent?.ok ? `&sent=${sent.told ? "1" : "link"}` : ""}`);
}
export async function sendProposalAction(f: FormData) {
  const w = await who();
  const id = Number(f.get("id"));
  const sent = await sendProposal(id, w.name);
  revalidatePath("/admin/plans", "layout");
  redirect(`/admin/plans/proposal?made=${id}&sent=${sent.ok ? (sent.told ? "1" : "link") : "no"}`);
}
