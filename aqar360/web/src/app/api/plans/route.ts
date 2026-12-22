import { NextResponse, type NextRequest } from "next/server";

import { siteUrl } from "@/lib/config";
import { enabledGateways } from "@/lib/payments";
import { PLAN_LOCATIONS } from "@/lib/plan-locations";
import { PLAN_PROPERTY_TYPES } from "@/lib/plan-orders";
import { approvedTerms, PLAN_DAYS, PLAN_PURPOSES, publicPlans } from "@/lib/plans";

export const dynamic = "force-dynamic";

/** Everything the packages page needs, in one call: only what customers may see (see aqar360/docs/plans-api.md). */
export async function GET(request: NextRequest) {
  const lang = request.nextUrl.searchParams.get("lang") === "en" ? "en" : "ar";
  try {
    const [plans, sale, rent, gateways] = await Promise.all([publicPlans(lang), approvedTerms("sale"), approvedTerms("rent"), enabledGateways()]);
    const terms = (t: typeof sale) => t && { id: t.id, version: t.version, title: t.title, url: `${siteUrl}/${lang}/market-my-property/agreement/${t.purpose}` };
    return NextResponse.json({ ok: true, data: { plans, purposes: PLAN_PURPOSES, days: PLAN_DAYS, property_types: PLAN_PROPERTY_TYPES,
      locations: PLAN_LOCATIONS.map(([value, ar, en]) => ({ value, label: lang === "ar" ? ar : en })), agreements: { sale: terms(sale), rent: terms(rent) },
      online_payment: gateways.length > 0 } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("plans api:", (error as Error).message);
    return NextResponse.json({ ok: false, error: { code: "backend_unavailable", message: "The service is temporarily unavailable." } }, { status: 503 });
  }
}
