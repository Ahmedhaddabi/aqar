// "Market my property" on the website (design handoff, 23 Dec 2026): one short form. With a package and a period we have a price
// for (1, 2 or 3 months) it opens a marketing order; anything else (no package, two weeks, "until done", photos only) is a
// property request with every choice written in it, and the team prepares the offer.
import { z } from "zod";

import { GOVERNORATES, WILAYATS } from "./governorates";
import { type IntakeError, submitForm } from "./intake";
import { MARKET_DURATIONS, MARKET_PLATFORMS } from "./market-options";
import { createOrder } from "./plan-orders";
import { publicPlans } from "./plans";

const MARKET = z.object({
  purpose: z.enum(["sale", "rent"]), property_type: z.string().min(1).max(40), governorate: z.enum(GOVERNORATES.map((g) => g.slug) as [string, ...string[]]),
  wilayat: z.string().trim().max(80).optional(), asking_price: z.coerce.number().nonnegative().max(100_000_000).optional(),
  description: z.string().trim().max(1500).optional(), duration: z.enum(MARKET_DURATIONS.map((d) => d.key) as [string, ...string[]]),
  platforms: z.array(z.enum(MARKET_PLATFORMS.map((p) => p.key) as [string, ...string[]])).min(1), package: z.string().trim().max(60).optional(),
  accuracy_declaration: z.literal(true),
});
export type MarketResult = { request_number: string; status: string; self_service_token?: string; order_url?: string };

/** The FAQ on the page tells owners to write this when they want the shoot without the marketing. */
export const contentOnly = (text = "") => /\b(content|photos?|video|shoot(ing)?)( and video| & video)? only\b|(تصوير|محتوى|صور)( و ?فيديو)? فقط/i.test(text);

export async function submitMarketRequest(payload: Record<string, unknown>, ip?: string): Promise<{ ok: true; data: MarketResult } | { ok: false; error: IntakeError }> {
  const ar = payload.language !== "en";
  const parsed = MARKET.safeParse(payload);
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), ar ? "هذا الحقل مطلوب" : "This field is required."]));
    return { ok: false, error: { status: 400, code: "validation_error", message: ar ? "يرجى مراجعة الحقول" : "Please check the fields.", fields } };
  }
  const d = parsed.data;
  const duration = MARKET_DURATIONS.find((x) => x.key === d.duration)!;
  const platforms = MARKET_PLATFORMS.filter((p) => d.platforms.includes(p.key)).map((p) => p.ar).join("، ");
  const wilayat = WILAYATS[d.governorate]?.find((w) => w.en === d.wilayat)?.ar;
  const place = [wilayat, GOVERNORATES.find((g) => g.slug === d.governorate)!.ar].filter(Boolean).join("، ");
  const onlyContent = !!d.package && contentOnly(d.description);
  const plan = d.package ? (await publicPlans("ar")).find((p) => p.key === d.package) : undefined;

  if (plan && duration.days && !onlyContent) {
    const order = await createOrder({ ...payload, plan: plan.key, days: duration.days, location: "other", location_other: place, asking_price: d.asking_price || undefined,
      ownership_declaration: undefined, privacy_accepted: undefined, terms_id: undefined }, ip, { governorate: d.governorate, platforms });
    if (!order.ok) return order;
    return { ok: true, data: { request_number: order.data.order_number, status: "", order_url: order.data.order_url } };
  }
  const sent = await submitForm("property", { ...payload, request_type: onlyContent ? "Content Only" : d.purpose === "sale" ? "Sell" : "Let", location_details: wilayat,
    asking_price: d.asking_price || undefined, description: [d.description, `مدة التسويق: ${duration.ar}`, `المنصات المطلوبة: ${platforms}`,
      `باقة التصوير: ${plan?.name ?? (d.package || "بدون")}`].filter(Boolean).join("\n") }, ip);
  return sent.ok ? { ok: true, data: { ...sent.data } } : sent;
}
