import { NextResponse, type NextRequest } from "next/server";

import { submitMarketRequest } from "@/lib/market-request";
import { clientIp, readJson, reject, sameOrigin } from "@/lib/request";

/** The website's "Market my property" form. Prices never come from the browser. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return reject(403, "not_permitted", "Cross-site requests are not allowed.");
  const body = await readJson(request);
  if (!body) return reject(400, "invalid_request", "Invalid request body.");
  try {
    const result = await submitMarketRequest(body, clientIp(request));
    if (result.ok) return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    const { status, ...error } = result.error;
    return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("market request failed:", (error as Error).message);
    return reject(503, "backend_unavailable", "The service is temporarily unavailable.");
  }
}
