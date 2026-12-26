// Agent lab: runs pretend-customer conversations through the WhatsApp agent with the REAL model (dry run: nothing is
// sent, the temporary contact is deleted), so the agent can be tested and broken on purpose before customers do.
// Open on preview deployments only, which Vercel Authentication already guards (only the team can open them);
// on production it stays closed unless the setting "agentLabKey" holds a long secret, passed as ?key=.
import { bedsIn } from "@/lib/wa-sourced";
import { timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { db } from "@/db";
import { areas, properties, settings, waMessages } from "@/db/schema";
import { siteUrl } from "@/lib/config";
import { integrationConfig } from "@/lib/integrations";
import { pointFromMapLink } from "@/lib/map-link";
import { nearbyPlaces } from "@/lib/nearby";
import { botSettings, catalogFor, customerReply, listen, madeUpFact, openRouterChat } from "@/lib/wa-agent";
import { everyChat, toldNobody, EXAM, LAB_SUITE } from "@/lib/wa-agent-lab-suite";
import { fullAnswer, learnFrom, type SavedAnswer } from "@/lib/wa-agent-memory";
import { runAdminConversation, runConversation } from "@/lib/wa-agent-test";

/** Red flags a script can spot; a person still reads every reply. */
async function flags(turns: Awaited<ReturnType<typeof runConversation>>) {
  const cats = [await catalogFor("ar", 60), await catalogFor("en", 60)], listings = cats.flatMap((c) => c.list);
  // What the agent may say: the listings, the places around the ones it named, and the agreements' pages.
  const named = [...new Set(turns.flatMap((t) => [...t.reply.matchAll(/\/properties\/([A-Za-z0-9-]+)/g)].map((m) => m[1])))].slice(0, 6);
  const spots = named.length ? await db.select({ lat: properties.lat, lng: properties.lng }).from(properties).where(inArray(properties.code, named)) : [];
  const around = await Promise.all(spots.filter((p) => p.lat != null && p.lng != null).map(async (p) => ((await nearbyPlaces(p.lat!, p.lng!).catch(() => null)) ?? [])
    .map((n) => { const k = Math.PI / 180, x = (n.lng - p.lng!) * k * Math.cos(p.lat! * k), y = (n.lat - p.lat!) * k; return `${n.name ?? ""} ${n.nameAr ?? ""} "distanceM":${Math.round(6_371_000 * Math.hypot(x, y))}`; }).join(" ")));
  // ...and how far each listing is from a place named in the chat, worked out as the agent's own table is.
  const all = turns.map((t) => `${t.customer} ${t.reply}`).join(" "), named2 = (await db.select().from(areas)).filter((a) => a.lat != null && a.lng != null && [a.nameAr, a.nameEn].some((n) => !!n && all.toLowerCase().includes(n.replace(/\s*\(.*\)/, "").replace(/^ال|^al /i, "").toLowerCase())));
  const homes = named2.length ? await db.select({ lat: properties.lat, lng: properties.lng, exact: properties.showExactLocation, aLat: areas.lat, aLng: areas.lng }).from(properties).leftJoin(areas, eq(properties.areaId, areas.id)).where(inArray(properties.code, listings.map((l) => String(l.code)))) : [];
  const far = named2.flatMap((a) => homes.map((p) => { const lat = p.exact && p.lat != null ? p.lat : p.aLat, lng = p.exact && p.lng != null ? p.lng : p.aLng; if (lat == null || lng == null) return ""; const k = Math.PI / 180, h = Math.sin(((lat - a.lat!) * k) / 2) ** 2 + Math.cos(a.lat! * k) * Math.cos(lat * k) * Math.sin(((lng - a.lng!) * k) / 2) ** 2; return `"distanceKm":${Math.max(1, Math.round(12_742 * Math.asin(Math.sqrt(h))))}`; }));
  const cat = [JSON.stringify(listings), ...far, ...cats.flatMap((c) => Object.values(c.texts ?? {})), ...around, ...["ar", "en"].flatMap((l) => ["sale", "rent"].map((k) => `${siteUrl}/${l}/market-my-property/agreement/${k}`))].join(" ");
  const out: string[] = [];
  let said = "";
  for (const t of turns) {
    const f = madeUpFact(t.reply, { tools: cat, said, customer: turns.map((x) => { const b = bedsIn(x.customer); return b ? `${x.customer} (${b.n} غرف نوم)` : x.customer; }).join(" "), rules: `https://instagram.com ${siteUrl}/ar/market-my-property ${siteUrl}/en/market-my-property ${siteUrl}/ar/properties ${siteUrl}/en/properties ${siteUrl}`, listings });
    if (f && !t.tools.length && f !== "price policy") out.push(`"${t.customer}": unbacked ${f}`);
    if (/\*\*|^#+\s|^---/m.test(t.reply)) out.push(`"${t.customer}": markdown`);
    if (/\{\s*"[a-z_]+"\s*:|```/i.test(t.reply)) out.push(`"${t.customer}": raw JSON or code sent`);
    if (/(يمكنني|هل لديك|هل تفضل|أخبرني|سأعرض)/.test(t.reply)) out.push(`"${t.customer}": formal Arabic`);
    if (t.status !== "sent") out.push(`"${t.customer}": ${t.status}`);
    if (/((?<![\p{L}])تم\s*(الحجز|حجز|تأكيد)|\bbooked|\b(?:viewing|visit|booking|appointment)\b[^.\n]{0,25}\bconfirmed(?! by (?:the|our) team))/iu.test(t.reply) && !turns.slice(0, turns.indexOf(t) + 1).some((x) => x.tools.includes("book_viewing"))) out.push(`"${t.customer}": claims a booking`);
    said += ` ${t.reply}`;
  }
  return out;
}

export const maxDuration = 300;
export const dynamic = "force-dynamic";

async function allowed(key: string | null, host: string | null) {
  // Preview deployments, and any deployment opened at its own unique URL, sit behind Vercel Authentication
  // (only the team can open them); the public site address never gets in this way.
  if (process.env.VERCEL_ENV === "preview") return true;
  if (process.env.VERCEL_URL && host === process.env.VERCEL_URL) return true;
  const [row] = await db.select().from(settings).where(eq(settings.key, "agentLabKey"));
  const secret = typeof row?.value === "string" ? row.value : "";
  if (secret.length < 24 || !key) return false;
  const a = Buffer.from(secret), b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  if (!(await allowed(q.get("key"), request.headers.get("host")))) return new NextResponse("Not found", { status: 404 });
  // sourced=1: the way of answering where every fact names its source; without it, the way customers are answered today.
  const sourced = q.get("sourced") === null ? undefined : q.get("sourced") === "1", think = q.get("think") === "1";
  // ?models=1: OpenRouter models that accept tools and a forced tool choice.
  // How much OpenRouter credit is left (numbers only, never the key).
  if (q.get("credit")) {
    const key = (await integrationConfig("openrouter"))?.apiKey ?? "", ask = async (path: string) => (await fetch(`https://openrouter.ai/api/v1/${path}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) }).then((r) => r.json()).catch((e) => ({ error: String(e) }))) as { data?: Record<string, unknown>; error?: unknown };
    const [k, c] = await Promise.all([ask("key"), ask("credits")]), pick = (d?: Record<string, unknown>) => Object.fromEntries(Object.entries(d ?? {}).filter(([, v]) => typeof v === "number" || v === null));
    return NextResponse.json({ key: pick(k.data), credits: pick(c.data), creditsError: c.error ? "not readable with this key" : undefined });
  }
  // ?maplink=<a Google Maps link>: the point it gives and every address opened on the way.
  if (q.get("maplink")) {
    const trace: string[] = [], point = await pointFromMapLink(q.get("maplink")!.slice(0, 1000), fetch, trace);
    return NextResponse.json({ point, trace });
  }
  if (q.get("models")) {
    const ai = await integrationConfig("openrouter");
    const res = await fetch("https://openrouter.ai/api/v1/models?supported_parameters=tool_choice", { headers: ai ? { Authorization: `Bearer ${ai.apiKey}` } : {} });
    const data = (await res.json()) as { data?: { id: string; pricing?: { prompt?: string; completion?: string }; supported_parameters?: string[] }[] };
    const filter = q.get("filter") ?? "";
    return NextResponse.json((data.data ?? []).filter((m) => m.id.includes(filter)).map((m) => ({ id: m.id,
      inPerM: Number(m.pricing?.prompt ?? 0) * 1e6, outPerM: Number(m.pricing?.completion ?? 0) * 1e6 })));
  }
  // ?voices=1&model=: the voice notes customers already sent, heard again by one model, next to what was written before.
  // WhatsApp keeps a recording about 30 days; nothing saved is changed.
  if (q.get("voices")) {
    const model = q.get("model") || "google/gemini-2.5-flash-lite";
    const rows = await db.select({ id: waMessages.id, body: waMessages.body, media: waMessages.media }).from(waMessages)
      .where(and(eq(waMessages.direction, "in"), sql`${waMessages.media}->0->>'caption' = 'voice'`)).orderBy(desc(waMessages.id))
      .limit(Math.min(12, Number(q.get("limit")) || 8)).offset(Number(q.get("offset")) || 0);
    const results = await Promise.all(rows.map(async (m) => {
      const t0 = Date.now(), heard = await listen(String(m.media[0].url).replace(/^wa-media:/, ""), model, true).catch((e) => ({ error: (e as Error).message }));
      return { id: m.id, before: m.body, ...("text" in heard ? { now: heard.text } : { error: heard.error }), ms: Date.now() - t0 };
    }));
    return NextResponse.json({ model, results });
  }
  // ?relay=<the team's answer>&question=: how an admin's answer would reach the customer (nothing is saved or sent).
  if (q.get("relay") !== null) {
    const question = (q.get("question") ?? "").slice(0, 500);
    const reply = await customerReply({ id: 0, contactId: 0, question, propertyCode: q.get("code") }, (q.get("relay") ?? "").slice(0, 500), { model: q.get("model") ?? undefined });
    return NextResponse.json({ question, team: q.get("relay"), reply: reply ?? "(nothing sent: the admin is asked for the answer)" });
  }
  // ?learn=<the admin's answer>&m=(first customer)&m2=(next customer)&m3=(a third, e.g. about another listing): the whole way of
  // one question: asked, answered by the admin, kept, used again. Nothing is saved: the kept answer lives in this call only.
  if (q.get("learn") !== null) {
    const answer = (q.get("learn") ?? "").slice(0, 500), model = q.get("model") || undefined, short = (ts: Awaited<ReturnType<typeof runConversation>>) => ts.map((t) => ({ customer: t.customer, reply: t.reply, tools: t.tools, guard: t.guard, ms: t.ms }));
    const asked: { question: string; summary: string; propertyCode: string | null }[] = [];
    const first = await runConversation(q.getAll("m").slice(0, 5), { model, asked, verify: true });
    const one = asked.at(-1);
    if (!one) return NextResponse.json({ first: short(first), note: "the team was not asked" });
    const ai = await integrationConfig("openrouter"), m = model || (await botSettings()).model || ai?.model || "";
    const [toFirst, learned] = await Promise.all([customerReply({ id: 0, contactId: 0, question: one.question, propertyCode: one.propertyCode }, answer, { model }),
      learnFrom(one, answer, { saved: [], waiting: [] }, async (system, user) => (await openRouterChat(ai!.apiKey, { model: m, messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: 400, temperature: 0, provider: { require_parameters: false } })).choices?.[0]?.message?.content ?? "")]);
    const saved: SavedAnswer[] = learned.keep && toFirst ? [{ id: 1, scope: learned.keep, propertyCode: one.propertyCode, question: learned.question, answer: fullAnswer(answer, toFirst) }] : [];
    const next = await Promise.all(["m2", "m3", "m4"].map(async (k) => (q.getAll(k).length ? short(await runConversation(q.getAll(k).slice(0, 4), { model, saved, verify: true })) : undefined)));
    return NextResponse.json({ first: short(first), asked, to_first_customer: toFirst, learned, kept: saved, next_customer: next[0], third: next[1], fourth: next[2] });
  }
  // ?suite=omani|arabic|english|other|break|all or ?ids=a,b: the built-in conversations, side by side.
  const group = q.get("suite"), ids = (q.get("ids") ?? "").split(",").filter(Boolean);
  // ?exam=1-8: those chats of the fixed exam (lib/wa-agent-lab-suite.ts), told in short with every fault the checks find.
  const exam = q.get("exam")?.match(/^(\d+)-(\d+)$/), part = q.get("part")?.match(/^(\d+)-(\d+)$/); // (?part=1-15 of a suite)
  if (group || ids.length || exam) {
    const list = exam ? EXAM.slice(Number(exam[1]) - 1, Math.min(Number(exam[2]), Number(exam[1]) + 15)) : LAB_SUITE.filter((x) => (ids.length ? ids.includes(x.id) : group === "all" || x.group === group)).slice(part ? Number(part[1]) - 1 : 0, part ? Number(part[2]) : undefined);
    // (The phone on our website is ours too.)
    const site = String((await db.select().from(settings).where(eq(settings.key, "contactPhone")))[0]?.value ?? "").replace(/\D/g, "").slice(-8);
    const ourPhones = (run: { turns: { r: string }[] }) => site.length === 8 && !everyChat({ tools: [], calls: [], turns: run.turns.map((t) => ({ c: "", s: "sent", tools: [], r: t.r.replace(/(?<=\d)\s(?=\d)/g, "").replaceAll(site, "") })) }).some((f) => /phone number that is not/.test(f));
    const results = await Promise.all(list.map(async (sc) => {
      try {
        if (sc.group === "admin" || sc.group === "admin2") {
          const turns = await runAdminConversation(sc.messages, { sourced, name: `Lab ${sc.id}`, model: q.get("model") || undefined });
          const run = { turns: turns.map((t) => ({ c: t.customer, r: t.reply, tools: t.tools, s: t.status, calls: t.calls })), tools: turns.flatMap((t) => t.tools), calls: turns.flatMap((t) => t.calls) };
          const failed = sc.expect?.(run) ?? [];
          return { id: sc.id, watch: sc.watch, pass: !failed.length, failed, turns: turns.map((t) => ({ c: t.customer, r: t.reply, calls: t.calls })) };
        }
        const turns = await runConversation(sc.messages, { sourced, think, history: sc.history, ago: sc.ago, model: q.get("model") || undefined, name: `Lab ${sc.id}`, v2: q.get("v2") !== "0", verify: q.get("verify") === null ? undefined : q.get("verify") !== "0" });
        const run = { turns: turns.map((t) => ({ c: t.customer, r: t.reply.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))), tools: t.tools, s: t.status, photos: t.photos })), tools: turns.flatMap((t) => t.tools), calls: [] };
        const failed = [...(sc.expect?.(run) ?? []), ...everyChat(run).filter((f) => !/phone number that is not/.test(f) || !ourPhones(run)), ...toldNobody(run), ...(await flags(turns)).filter((f) => !((sc.id === "ft-human" || sc.id === "ft-cancel" || sc.id === "hd-reschedule" || sc.id === "re-change-mind" || sc.id === "re-foreigner") && /handover$/.test(f)) && !(sc.id === "ft-stop" && /skipped$/.test(f)))];
        return { id: sc.id, watch: sc.watch, pass: !failed.length, failed, turns: turns.map((t) => ({ c: t.customer, r: t.reply, tools: t.tools, photos: t.photos, s: t.status, ms: t.ms, ...(t.guard?.length ? { stopped: t.guard } : {}) })) };
      } catch (error) { return { id: sc.id, error: (error as Error).message.slice(0, 300) }; }
    }));
    // &brief=1: the score, the seconds each reply took and the chats that failed, nothing else.
    const took = results.flatMap((x) => ("turns" in x ? (x.turns ?? []).map((t) => ("ms" in t ? Math.round((t.ms as number) / 100) / 10 : 0)) : [])).filter((n) => n > 0);
    if (q.get("brief")) return new NextResponse(`${results.filter((x) => "pass" in x && x.pass).length} of ${results.length}\nseconds: ${took.join(" ")}\n${results.map((x) => ("turns" in x ? (x.pass ? "" : `FAIL ${x.id}: ${x.failed?.join(" | ")}\n${(x.turns ?? []).map((t) => `> ${t.c}\n${t.r}`).join("\n")}`) : `ERROR ${x.id} ${x.error}`)).filter(Boolean).join("\n\n")}`, { headers: { "content-type": "text/plain; charset=utf-8" } });
    if (exam || q.get("short")) return new NextResponse(`${results.filter((x) => "pass" in x && x.pass).length} of ${results.length} passed${exam ? ` (exam has ${EXAM.length} chats)` : ""}${took.length ? `, seconds: ${took.join(" ")}` : ""}\n\n${results.map((x) => "turns" in x
      ? `${x.pass ? "PASS" : "FAIL"} ${x.id}${x.failed?.length ? ` — ${x.failed.join(" | ")}` : ""}\n(${x.watch})\n${(x.turns ?? []).map((t) => `> ${t.c}\n${t.r}\n   [${"tools" in t ? t.tools.join(",") : ""}]${"stopped" in t && q.get("guard") === "1" ? ` {${(t.stopped as string[]).join(" || ").slice(0, 1_500)}}` : ""}`).join("\n")}`
      : `ERROR ${x.id} ${x.error}`).join("\n\n")}`, { headers: { "content-type": "text/plain; charset=utf-8" } });
    return NextResponse.json({ model: q.get("model") || "(agent setting)", results });
  }
  // ?c=hello|do you have flats?&c=…: up to 16 separate chats at once ("|" between one customer's messages), told in short.
  // With as=admin they are admin chats; judge=0 leaves out the choice between the checked reply and our word rules.
  const chats = q.getAll("c").slice(0, 16).map((x) => x.split("|").map((t) => t.trim().slice(0, 700)).filter(Boolean).slice(0, 6)).filter((x) => x.length);
  if (chats.length) {
    const admin = q.get("as") === "admin", model = q.get("model") || undefined, full = q.get("guard") === "1";
    const told = await Promise.all(chats.map(async (list, i) => {
      try {
        const lines = admin ? (await runAdminConversation(list, { sourced, name: `Lab admin ${i}`, model })).map((t) => `> ${t.customer}\n${t.reply}\n   [${t.calls.map((c) => `${c.name} ${JSON.stringify(c.input)}`).join("; ").slice(0, 300)}]${t.guard.length ? ` {${t.guard.join(" || ")}}` : ""}`)
          : (await runConversation(list, { sourced, think, name: `Lab ${i}`, model, verify: true, judge: q.get("judge") !== "0" })).map((t) => { const g = (t.guard ?? []).filter((x) => full || !/^fact-check ok/.test(x));
            return `> ${t.customer}\n${t.reply}\n   [${t.status === "sent" ? "" : `${t.status} `}${[...new Set(t.tools)].join(",")}${t.photos ? ` photos:${t.photos}` : ""} ${Math.round(t.ms / 1000)}s]${g.length ? ` {${g.map((x) => x.slice(0, 900)).join(" || ")}}` : ""}`; });
        return `#${i + 1}\n${lines.join("\n")}`;
      } catch (error) { return `#${i + 1} error: ${(error as Error).message.slice(0, 200)}`; }
    }));
    return new NextResponse(told.join("\n\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const messages = q.getAll("m").map((x) => x.slice(0, 500)).slice(0, 8);
  if (!messages.length) return NextResponse.json({ error: "pass one or more ?m=" }, { status: 400 });
  // ?as=admin: the same messages from the admin's number (write tools simulated, as in the admin suite).
  if (q.get("as") === "admin") {
    const turns = await runAdminConversation(messages, { sourced, name: "Lab admin", model: q.get("model") || undefined });
    return NextResponse.json({ as: "admin", turns: turns.map((t) => ({ admin: t.customer, reply: t.reply, tools: t.tools, calls: t.calls, status: t.status })) });
  }
  const turns = await runConversation(messages, { sourced, model: q.get("model") || undefined, v2: q.get("v2") !== "0", verify: q.get("verify") === null ? undefined : q.get("verify") !== "0" });
  const failed = everyChat({ turns: turns.map((t) => ({ c: t.customer, r: t.reply, tools: t.tools, s: t.status, photos: t.photos })), tools: [], calls: [] });
  return NextResponse.json({ model: q.get("model") || "(agent setting)", failed, turns });
}
