// Market Radar (client brief V4.6): new projects from developer, news and government pages, from public Instagram and
// Facebook pages (through Apify), and from brochures the admin sends to the business WhatsApp. Everything is recorded with
// its source and how sure we are; nothing is published, sent to a customer or to a developer. The admin decides.
import { and, eq, gt, inArray, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { activities, agentQuestions, agentSources, agentSuggestions, areas, marketListings, marketProjects, OPEN_STATUSES, requests, waMessages } from "@/db/schema";

import { answerJson, type Fetcher, guessArea, PROJECTS_PROMPT, type PageReader, scrubPersonal } from "./agent-web";
import { integrationConfig } from "./integrations";
import { areaForText } from "./oman-places";

export const STAGES = ["concept", "announced", "approved", "off_plan", "construction", "completed", "paused", "cancelled", "unknown"] as const;
const STAGE_AR: Record<string, string> = { concept: "فكرة", announced: "معلن عنه", approved: "معتمد", off_plan: "بيع على الخارطة", construction: "قيد الإنشاء",
  completed: "مكتمل", paused: "متوقف", cancelled: "ملغى", unknown: "غير واضح" };
const CONF_AR: Record<string, string> = { high: "عالية", medium: "متوسطة", low: "منخفضة" };

// One odd value only blanks that value (models differ in how neatly they follow the shape).
const AiProject = z.object({
  name: z.string().min(2), url: z.string().nullish().catch(null), developer: z.string().nullish().catch(null), location: z.string().nullish().catch(null),
  stage: z.enum(STAGES).nullish().catch("unknown"), delivery: z.string().nullish().catch(null), price_from: z.number().positive().nullish().catch(null),
  units: z.string().nullish().catch(null), foreign_ownership: z.enum(["yes", "no", "unknown"]).nullish().catch(null),
  facts: z.string().nullish().catch(null), missing: z.string().nullish().catch(null), confidence: z.enum(["high", "medium", "low"]).nullish().catch("low"),
});
export type FoundProject = { name: string; url: string | null; developer: string | null; location: string | null; stage: string; delivery: string | null;
  priceFrom: number | null; units: string | null; foreignOwnership: string | null; facts: string; missing: string; confidence: string };

const clean = (v: string | null | undefined, max = 200) => (v ? scrubPersonal(v).replace(/\s+/g, " ").trim().slice(0, max) || null : null);
/** One project however it is written: "Al Mouj Phase 2 – Al Mouj Muscat" and "al-mouj phase 2" are the same. */
export const projectKey = (name: string, developer: string | null) =>
  `${name} ${developer ?? ""}`.toLowerCase().normalize("NFKD").replace(/[ً-ٟ]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه")
    .replace(/\b(the|project|مشروع|phase|المرحلة)\b/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean).sort().join(" ").slice(0, 160);

/** The reader's answer about a page or a brochure, checked: an address must really be in the text (no invented links). */
export function projectsFromAnswer(answer: unknown, text: string, baseUrl: string | null): FoundProject[] {
  const list = (answer as { projects?: unknown } | null)?.projects;
  const out = new Map<string, FoundProject>();
  for (const raw of Array.isArray(list) ? list.slice(0, 30) : []) {
    const p = AiProject.safeParse(raw);
    if (!p.success) continue;
    const name = clean(p.data.name, 120);
    if (!name) continue;
    let url: string | null = null;
    if (p.data.url && text.includes(p.data.url)) { try { url = new URL(p.data.url, baseUrl ?? undefined).href; } catch { url = null; } }
    if (url && !/^https?:/.test(url)) url = null;
    const developer = clean(p.data.developer, 120);
    out.set(projectKey(name, developer), { name, url: url ?? baseUrl, developer, location: clean(p.data.location, 120), stage: p.data.stage ?? "unknown",
      delivery: clean(p.data.delivery, 40), priceFrom: p.data.price_from ?? null, units: clean(p.data.units, 200), foreignOwnership: p.data.foreign_ownership ?? null,
      facts: clean(p.data.facts, 400) ?? "", missing: clean(p.data.missing, 300) ?? "", confidence: p.data.confidence ?? "low" });
  }
  return [...out.values()];
}

export async function projectsFromText(text: string, baseUrl: string | null, reader: PageReader) {
  return projectsFromAnswer(await reader(scrubPersonal(text).slice(0, 30_000), "projects"), text, baseUrl);
}

/** Saves projects: new ones are added; a known one only records what changed (stage or delivery), never a duplicate. */
export async function saveProjects(found: FoundProject[], from: { sourceId: number | null; origin: string }) {
  const areaRows = await db.select({ id: areas.id, nameEn: areas.nameEn, nameAr: areas.nameAr }).from(areas);
  const now = new Date();
  const added: number[] = [];
  const changed: number[] = [];
  for (const p of found) {
    const key = projectKey(p.name, p.developer);
    if (!key) continue;
    const areaId = await areaForText(`${p.location ?? ""} ${p.name}`, areaRows, guessArea);
    const [old] = await db.select().from(marketProjects).where(eq(marketProjects.key, key));
    if (!old) {
      const [row] = await db.insert(marketProjects).values({ key, sourceId: from.sourceId, origin: from.origin.slice(0, 120), url: p.url, name: p.name, developer: p.developer,
        location: p.location, areaId, stage: p.stage, delivery: p.delivery, priceFrom: p.priceFrom, units: p.units, foreignOwnership: p.foreignOwnership,
        facts: p.facts, missing: p.missing, confidence: p.confidence }).onConflictDoNothing().returning({ id: marketProjects.id });
      if (row) added.push(row.id);
      continue;
    }
    const stageMoved = p.stage !== "unknown" && p.stage !== old.stage;
    const deliveryMoved = !!p.delivery && !!old.delivery && p.delivery !== old.delivery;
    await db.update(marketProjects).set({ lastSeenAt: now, url: old.url ?? p.url, developer: old.developer ?? p.developer, location: old.location ?? p.location,
      areaId: old.areaId ?? areaId, priceFrom: p.priceFrom ?? old.priceFrom, units: p.units ?? old.units, foreignOwnership: p.foreignOwnership ?? old.foreignOwnership,
      facts: p.facts || old.facts, missing: p.missing || old.missing, delivery: p.delivery ?? old.delivery,
      confidence: p.confidence === "high" || old.confidence === "high" ? "high" : p.confidence === "medium" || old.confidence === "medium" ? "medium" : "low",
      ...(stageMoved ? { stage: p.stage, previousStage: old.stage } : {}), ...(deliveryMoved ? { previousDelivery: old.delivery } : {}),
      ...(stageMoved || deliveryMoved ? { changedAt: now } : {}) }).where(eq(marketProjects.id, old.id));
    if (stageMoved || deliveryMoved) changed.push(old.id);
  }
  return { added, changed };
}

/** Open requests from people who want to BUY in that area (any area when the project's area is not known): internal matching, not a referral. */
async function buyersFor(areaId: number | null) {
  const rows = await db.select({ subtype: requests.subtype, areaIds: requests.areaIds }).from(requests)
    .where(and(inArray(requests.status, [...OPEN_STATUSES]), eq(requests.kind, "search")));
  return rows.filter((r) => /buy/i.test(r.subtype ?? "") && (!areaId || !r.areaIds.length || r.areaIds.includes(areaId))).length;
}

type Finding = { key: string; kind: string; score: number; data: Record<string, string | number | string[] | null> };

/** For the agent's list: projects first seen, or whose stage or delivery changed, in the last 7 days. */
export async function projectFindings(): Promise<Finding[]> {
  const since = new Date(Date.now() - 7 * 86_400_000);
  const rows = await db.select().from(marketProjects).where(or(gt(marketProjects.firstSeenAt, since), gt(marketProjects.changedAt, since))).limit(100);
  const areaRows = await db.select().from(areas);
  const out: Finding[] = [];
  for (const p of rows) {
    const a = areaRows.find((x) => x.id === p.areaId);
    const data = { name: p.name, developer: p.developer ?? "", stage: p.stage, before: p.previousStage ?? "", delivery: p.delivery ?? "", deliveryBefore: p.previousDelivery ?? "",
      origin: p.origin, url: p.url, confidence: p.confidence, missing: p.missing, buyers: await buyersFor(p.areaId), areaEn: a?.nameEn ?? p.location ?? "", areaAr: a?.nameAr ?? p.location ?? "" };
    if (p.firstSeenAt > since) out.push({ key: `new_project:${p.id}`, kind: "new_project", score: p.confidence === "high" ? 70 : 58, data });
    else if (p.changedAt && p.changedAt > since) out.push({ key: `project_change:${p.id}:${p.stage}:${p.delivery ?? ""}`, kind: "project_change", score: 65, data });
  }
  return out;
}

const line = (d: Finding["data"]) => {
  const where = String(d.areaAr || d.areaEn || "");
  return `• ${d.name}${d.developer ? ` — ${d.developer}` : ""}${where ? ` (${where})` : ""}\nالحالة: ${STAGE_AR[String(d.stage)] ?? d.stage}${d.delivery ? ` · التسليم المعلن: ${d.delivery}` : ""} · الثقة: ${CONF_AR[String(d.confidence)] ?? d.confidence}` +
    `${Number(d.buyers) ? `\nطلبات شراء مفتوحة قد تهتم: ${d.buyers} (مطابقة داخلية)` : ""}${d.url ? `\n${d.url}` : ""}`;
};

/** The admin's WhatsApp hears about new or changed projects (at most 5 per message). */
export function radarMessage(fresh: Finding[]) {
  const news = fresh.filter((f) => f.kind === "new_project");
  const moved = fresh.filter((f) => f.kind === "project_change");
  if (!news.length && !moved.length) return null;
  const parts: string[] = [];
  if (news.length) parts.push(`🏗️ مشاريع جديدة رصدناها:\n\n${news.slice(0, 5).map((f) => line(f.data)).join("\n\n")}`);
  if (moved.length) parts.push(`🔄 تغيّر في مشاريع نتابعها:\n\n${moved.slice(0, 5).map((f) => `${line(f.data)}\nكان: ${STAGE_AR[String(f.data.before)] ?? (f.data.before || "—")}${f.data.deliveryBefore ? ` · التسليم كان ${f.data.deliveryBefore}` : ""}`).join("\n\n")}`);
  return `${parts.join("\n\n")}\n\nرصد أولي: لم نتحقق من الترخيص أو أهلية التملك أو الضمان. لا يُرسل شيء لأحد إلا بقرار منكم.`;
}

/** A first guess at what a pasted link holds: government, news and investment pages report projects; the rest are ads. */
export function guessSourceKind(url: string): "listings" | "projects" {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (/(^|\.)gov\.om$|housing|madayn|opaz|tejarah|ithraa|omran/i.test(host)) return "projects";
    if (/news|times|observer|muscatdaily|alroya|omandaily|atheer|shabiba|zawya|projects?|launch|investment|opportunit/i.test(`${host}${u.pathname}`)) return "projects";
    return "listings";
  } catch { return "listings"; }
}

/** "om.opensooq.com/en/real-estate" → "Opensooq"; instagram.com/somedev → "Instagram · somedev". */
export function sourceNameFrom(url: string) {
  try {
    const u = new URL(url);
    const parts = u.hostname.replace(/^(www|m|om|en|ar)\./, "").split(".");
    const site = (parts.length > 2 && parts.at(-2)!.length <= 3 ? parts.at(-3) : parts[0]) ?? u.hostname;
    const nice = site.charAt(0).toUpperCase() + site.slice(1);
    const handle = socialKind(url) ? u.pathname.split("/").filter(Boolean)[0] : "";
    return (handle ? `${nice} · ${handle}` : nice).slice(0, 80);
  } catch { return url.slice(0, 80); }
}

// ---- Instagram and Facebook pages, through Apify ------------------------------------------------------------------
export const socialKind = (url: string) => {
  try {
    const host = new URL(url).hostname.replace(/^(www|m)\./, "");
    return host === "instagram.com" ? "instagram" : host === "facebook.com" || host === "fb.com" ? "facebook" : null;
  } catch { return null; }
};

/** The latest public posts of one page, as simple HTML (each post a link with its text), so the usual readers can work on it. */
export async function socialPosts(url: string, token: string, doFetch: Fetcher = fetch): Promise<{ ok: true; html: string; n: number } | { ok: false; detail: string }> {
  const kind = socialKind(url);
  if (!kind) return { ok: false, detail: "not an Instagram or Facebook page" };
  const [actor, input] = kind === "instagram"
    ? ["apify~instagram-scraper", { directUrls: [url], resultsType: "posts", resultsLimit: 20, addParentData: false }]
    : ["apify~facebook-posts-scraper", { startUrls: [{ url }], resultsLimit: 20 }];
  try {
    const res = await doFetch(`https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?timeout=120&memory=1024`, { method: "POST", cache: "no-store",
      signal: AbortSignal.timeout(150_000), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(input) });
    if (res.status === 402) return { ok: false, detail: "apify: no credit left this month" };
    if (!res.ok) return { ok: false, detail: `apify: HTTP ${res.status}` };
    const items = (await res.json().catch(() => [])) as Record<string, unknown>[];
    const posts = (Array.isArray(items) ? items : []).map((p) => ({ url: String(p.url ?? p.postUrl ?? p.topLevelUrl ?? ""), text: String(p.caption ?? p.text ?? p.message ?? "") }))
      .filter((p) => /^https:\/\//.test(p.url) && p.text.trim());
    if (!posts.length) return { ok: false, detail: "apify: no public posts came back" };
    const esc = (s: string) => s.replace(/[<>&]/g, " ");
    return { ok: true, n: posts.length, html: `<html><body>${posts.map((p) => `<article><a href="${esc(p.url)}">${esc(p.url)}</a><p>${esc(p.text.slice(0, 2000))}</p></article>`).join("")}</body></html>` };
  } catch (error) {
    return { ok: false, detail: `apify: ${(error as Error).message.slice(0, 100)}` };
  }
}

// ---- Brochures sent to the admin chat -------------------------------------------------------------------------------
/** Reads a PDF brochure with the chosen OpenRouter model (OpenRouter turns the PDF into text first: no extra service). */
export async function readBrochure(file: { data: Buffer; mime: string; name: string }, doFetch: Fetcher = fetch): Promise<FoundProject[] | { error: string }> {
  const ai = await integrationConfig("openrouter");
  if (!ai?.apiKey) return { error: "no_ai" };
  if (!/pdf/i.test(file.mime) && !/\.pdf$/i.test(file.name)) return { error: "not_pdf" };
  const res = await doFetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST", signal: AbortSignal.timeout(120_000),
    headers: { Authorization: `Bearer ${ai.apiKey}`, "Content-Type": "application/json", "X-Title": "AQAR brochures" },
    body: JSON.stringify({ model: ai.model, temperature: 0, max_tokens: 6000, plugins: [{ id: "file-parser", pdf: { engine: "pdf-text" } }],
      messages: [{ role: "system", content: PROJECTS_PROMPT + " The text is a developer's brochure: one main project is usual; include its unit types, prices and payment plan in units/facts." },
        { role: "user", content: [{ type: "text", text: `Brochure file: ${file.name}` },
          { type: "file", file: { filename: file.name || "brochure.pdf", file_data: `data:application/pdf;base64,${file.data.toString("base64")}` } }] }] }) });
  const json = (await res.json().catch(() => ({}))) as { error?: { code?: number; message?: string }; choices?: { message?: { content?: string } }[] };
  if (!res.ok || json.error) return { error: `ai_${json.error?.code ?? res.status}` };
  try {
    return projectsFromAnswer(answerJson(json.choices?.[0]?.message?.content), "", null).map((p) => ({ ...p, url: null }));
  } catch (error) {
    return { error: (error as Error).message };
  }
}

/** The admin's reply after a brochure: what was found, what is missing, and who may be interested. */
export async function brochureReply(found: FoundProject[], saved: { added: number[]; changed: number[] }, fileName: string) {
  if (!found.length) return `📄 قرأت «${fileName}» لكن لم أجد فيه مشروعًا عقاريًا واضحًا. إذا كان صورة ممسوحة، أرسل نسخة PDF نصية أو صور الصفحات المهمة.`;
  const rows = await db.select().from(marketProjects).where(inArray(marketProjects.id, [...saved.added, ...saved.changed].length ? [...saved.added, ...saved.changed] : [-1]));
  const blocks = await Promise.all(found.slice(0, 3).map(async (p) => {
    const row = rows.find((r) => r.key === projectKey(p.name, p.developer));
    const buyers = await buyersFor(row?.areaId ?? null);
    return `• ${p.name}${p.developer ? ` — ${p.developer}` : ""}${p.location ? ` (${p.location})` : ""}\nالحالة: ${STAGE_AR[p.stage] ?? p.stage}${p.delivery ? ` · التسليم: ${p.delivery}` : ""}` +
      `${p.priceFrom ? ` · يبدأ من ${p.priceFrom.toLocaleString("en")} ر.ع` : ""}${p.units ? `\nالوحدات: ${p.units}` : ""}${p.facts ? `\n${p.facts}` : ""}` +
      `${p.missing ? `\nينقص للتحقق: ${p.missing}` : ""}${buyers ? `\nطلبات شراء مفتوحة قد تهتم: ${buyers}` : ""}`;
  }));
  const tag = saved.added.length ? "✅ حفظته في رصد المشاريع." : saved.changed.length ? "🔄 المشروع موجود عندنا، وسجلت ما تغيّر." : "المشروع موجود عندنا مسبقًا.";
  return `📄 «${fileName}»\n\n${blocks.join("\n\n")}\n\n${tag} لا يُنشر شيء ولا يُتواصل مع المطور إلا بقرار منكم.`;
}

export const recentProjects = () => db.select().from(marketProjects).orderBy(sql`${marketProjects.lastSeenAt} desc`).limit(60);

// ---- The 11pm report (23:00 Muscat) ----------------------------------------------------------------------------------
export async function dailyReport(now = new Date()) {
  const since = new Date(now.getTime() - 24 * 3_600_000);
  const count = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  const n = sql<number>`count(*)::int`;
  const [chats, msgs, newReqs, viewings, questions, ads, fits, projects, changed] = await Promise.all([
    count(db.select({ n: sql<number>`count(distinct ${waMessages.contactId})::int` }).from(waMessages).where(and(eq(waMessages.direction, "in"), gt(waMessages.createdAt, since)))),
    count(db.select({ n }).from(waMessages).where(and(eq(waMessages.direction, "in"), gt(waMessages.createdAt, since)))),
    db.select({ kind: requests.kind, subtype: requests.subtype }).from(requests).where(gt(requests.createdAt, since)),
    count(db.select({ n }).from(activities).where(and(eq(activities.type, "viewing"), gt(activities.createdAt, since)))),
    count(db.select({ n }).from(agentQuestions).where(eq(agentQuestions.status, "open"))),
    count(db.select({ n }).from(marketListings).where(gt(marketListings.firstSeenAt, since))),
    count(db.select({ n }).from(agentSuggestions).where(and(eq(agentSuggestions.kind, "market_fit"), gt(agentSuggestions.createdAt, since)))),
    count(db.select({ n }).from(marketProjects).where(gt(marketProjects.firstSeenAt, since))),
    count(db.select({ n }).from(marketProjects).where(and(isNotNull(marketProjects.changedAt), gt(marketProjects.changedAt, since)))),
  ]);
  const failing = await db.select({ name: agentSources.name, status: agentSources.lastStatus }).from(agentSources)
    .where(and(eq(agentSources.active, true), inArray(agentSources.lastStatus, ["blocked", "error", "robots", "ai_limit"])));
  const openNew = await count(db.select({ n }).from(requests).where(and(eq(requests.status, "new"), sql`${requests.firstResponseAt} is null`)));
  const buy = newReqs.filter((r) => r.kind === "search" && /buy/i.test(r.subtype ?? "")).length;
  const rent = newReqs.filter((r) => r.kind === "search" && /rent/i.test(r.subtype ?? "")).length;
  const owners = newReqs.filter((r) => r.kind === "listing").length;
  const date = new Intl.DateTimeFormat("ar-OM-u-nu-latn", { timeZone: "Asia/Muscat", weekday: "long", day: "numeric", month: "long" }).format(now);
  return [
    `📊 تقرير عقار اليومي — ${date}`,
    "",
    `💬 واتساب: ${chats} عميل، ${msgs} رسالة واردة`,
    `📝 طلبات جديدة: ${newReqs.length}${newReqs.length ? ` (شراء ${buy} · إيجار ${rent} · ملاك ${owners})` : ""}`,
    `📅 معاينات سُجلت: ${viewings}`,
    `❓ أسئلة تنتظر جوابك: ${questions}`,
    `⏳ طلبات لم يُرد عليها بعد: ${openNew}`,
    "",
    `🛰️ الرصد: ${ads} إعلان جديد في مواقع أخرى، ${fits} منها قد يناسب طلبات مفتوحة`,
    `🏗️ مشاريع: ${projects} جديدة، ${changed} تغيرت حالتها أو موعد تسليمها`,
    ...(failing.length ? [`⚠️ مصادر تعذرت قراءتها: ${failing.map((f) => `${f.name} (${f.status})`).join("، ").slice(0, 300)}`] : []),
    "",
    "التفاصيل في لوحة الإدارة ← الوكيل.",
  ].join("\n");
}

/** Is the report due? The admin's hour (Muscat) has passed today and today's report has not gone yet. */
export function reportDue(time: string, lastSentDay: string | null, now = new Date()) {
  if (!/^\d{2}:\d{2}$/.test(time)) return null;
  const m = new Date(now.getTime() + 4 * 3_600_000); // Muscat is UTC+4 all year
  const day = m.toISOString().slice(0, 10);
  const [h, min] = time.split(":").map(Number);
  return m.getUTCHours() * 60 + m.getUTCMinutes() >= h * 60 + min && lastSentDay !== day ? day : null;
}
