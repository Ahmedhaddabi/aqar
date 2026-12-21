// Agent lab: runs pretend-customer conversations through the WhatsApp agent with the REAL model (dry run: nothing is
// sent, the temporary contact is deleted), so the agent can be tested and broken on purpose before customers do.
// Open on preview deployments only, which Vercel Authentication already guards (only the team can open them);
// on production it stays closed unless the setting "agentLabKey" holds a long secret, passed as ?key=.
import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { db } from "@/db";
import { settings } from "@/db/schema";
import { integrationConfig } from "@/lib/integrations";
import { runConversation } from "@/lib/wa-agent-test";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

async function allowed(key: string | null) {
  if (process.env.VERCEL_ENV === "preview") return true;
  const [row] = await db.select().from(settings).where(eq(settings.key, "agentLabKey"));
  const secret = typeof row?.value === "string" ? row.value : "";
  if (secret.length < 24 || !key) return false;
  const a = Buffer.from(secret), b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  if (!(await allowed(q.get("key")))) return new NextResponse("Not found", { status: 404 });
  // ?models=1: OpenRouter models that accept tools and a forced tool choice.
  if (q.get("models")) {
    const ai = await integrationConfig("openrouter");
    const res = await fetch("https://openrouter.ai/api/v1/models?supported_parameters=tool_choice", { headers: ai ? { Authorization: `Bearer ${ai.apiKey}` } : {} });
    const data = (await res.json()) as { data?: { id: string; pricing?: { prompt?: string; completion?: string }; supported_parameters?: string[] }[] };
    const filter = q.get("filter") ?? "";
    return NextResponse.json((data.data ?? []).filter((m) => m.id.includes(filter)).map((m) => ({ id: m.id,
      inPerM: Number(m.pricing?.prompt ?? 0) * 1e6, outPerM: Number(m.pricing?.completion ?? 0) * 1e6 })));
  }
  const messages = q.getAll("m").map((x) => x.slice(0, 500)).slice(0, 8);
  if (!messages.length) return NextResponse.json({ error: "pass one or more ?m=" }, { status: 400 });
  const turns = await runConversation(messages, { model: q.get("model") || undefined });
  return NextResponse.json({ model: q.get("model") || "(agent setting)", turns });
}
