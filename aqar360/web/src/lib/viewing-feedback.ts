// After a visit: the customer is asked how it was, what they say is kept for their taste, and goes without their name into the
// monthly report of the property's owner (lib/owner-report.ts).
import { and, asc, desc, eq, gte, isNotNull, isNull, lte, notInArray, or } from "drizzle-orm";

import { db } from "@/db";
import { activities, areas, contacts, type Liked, outbox, properties, viewingFeedback, waBot, waMessages } from "@/db/schema";

import { listingName } from "./listing-message";
import { propertyLabel, sendMessage } from "./messages";
import { recordOut, sendText, waReady, windowOpen } from "./whatsapp";

const HOUR = 3_600_000, DAY = 24 * HOUR;
type Lang = "ar" | "en";
type Feedback = typeof viewingFeedback.$inferSelect;

/** "today at 9:00 am", "yesterday at…", "on Thursday 24 December at…": the visit's own time, so they know which one we mean. */
export function visitTime(at: Date, now: Date, lang: Lang): string {
  const day = (d: Date) => Math.floor((d.getTime() + 4 * HOUR) / DAY), ago = day(now) - day(at), f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang === "ar" ? "ar-OM-u-nu-latn" : "en-GB", { timeZone: "Asia/Muscat", ...o }).format(at);
  const time = f({ hour: "numeric", minute: "2-digit", hour12: true }), date = f({ weekday: "long", day: "numeric", month: "long" });
  return lang === "ar" ? `${ago === 0 ? "اليوم" : ago === 1 ? "أمس" : `يوم ${date}`} الساعة ${time}` : `${ago === 0 ? "today" : ago === 1 ? "yesterday" : `on ${date}`} at ${time}`;
}
/** Our question after a visit, in the customer's language: which visit first (they may be talking with us of another place by now), and never as if we knew they went. */
export const visitQuestion = (what: string, when: string, lang: Lang) => (lang === "ar"
  ? `هلا والله 🌷 كان عندك موعد معاينة ${what} ${when}، ونتمنى إنها كانت موفقة ونشكرك على وقتك.\nكيف شفتها؟ عجبتك، ولا في شي ما ناسبك؟ وأي ملاحظة يسعدنا نسمعها، عشان نختار لك الأنسب.\nوإذا ما قدرت تزورها، خبرني ونرتب لك موعد ثاني.`
  : `Hello 🌷 You had a viewing of ${what} ${when}. We hope it went well, and thank you for your time.\nHow did you find it? Did you like it, or was something not right for you? We'd be glad to hear any note, so we can find what suits you best.\nIf you couldn't make it, tell me and we'll arrange another time.`);

/** Asks everyone whose viewing is over (three hours to four days ago) and who was not asked yet, between 9 am and 9 pm. */
export async function askAfterViewings(now = new Date(), send?: (contactId: number, phone: string, text: string) => Promise<boolean>): Promise<number> {
  const hour = (now.getUTCHours() + 4) % 24;
  if (hour < 9 || hour >= 21 || (!send && !(await waReady()))) return 0;
  const over = await db.select({ a: activities, c: contacts, p: properties, area: areas, f: viewingFeedback, bot: waBot }).from(activities)
    .innerJoin(contacts, eq(activities.contactId, contacts.id)).innerJoin(properties, eq(activities.propertyId, properties.id)).leftJoin(areas, eq(properties.areaId, areas.id))
    .leftJoin(viewingFeedback, eq(viewingFeedback.activityId, activities.id)).leftJoin(waBot, eq(waBot.contactId, contacts.id))
    .where(and(eq(activities.type, "viewing"), gte(activities.dueAt, new Date(now.getTime() - 4 * DAY)), lte(activities.dueAt, new Date(now.getTime() - 3 * HOUR)),
      or(isNull(activities.result), notInArray(activities.result, ["cancelled", "no_show"])), or(isNull(viewingFeedback.id), and(isNull(viewingFeedback.askedAt), isNull(viewingFeedback.answeredAt)))))
    .orderBy(desc(activities.dueAt)).limit(40);
  let asked = 0;
  for (const id of new Set(over.map((x) => x.c.id))) {
    const visits = over.filter((x) => x.c.id === id);
    // None while a colleague has the chat or the customer is writing with us right now.
    if (!visits[0].c.phone || visits[0].bot?.paused) continue;
    const talk = await db.select({ at: waMessages.createdAt, body: waMessages.body }).from(waMessages).where(eq(waMessages.contactId, id)).orderBy(desc(waMessages.id)).limit(60);
    if (talk[0] && now.getTime() - talk[0].at.getTime() < 10 * 60_000) continue;
    // One question at a time: not a second while they have not answered the first, nor on the same day.
    const [before] = await db.select().from(viewingFeedback).where(and(eq(viewingFeedback.contactId, id), gte(viewingFeedback.askedAt, new Date(now.getTime() - 4 * DAY)))).orderBy(desc(viewingFeedback.askedAt)).limit(1);
    if (before && (!before.answeredAt || now.getTime() - before.askedAt!.getTime() < DAY)) continue;
    // Several visits: the place we last talked about, else the latest visit.
    const spoken = (code: string) => { const i = talk.findIndex((m) => new RegExp(`${code}(?!\\d)`, "i").test(m.body)); return i < 0 ? talk.length : i; };
    const { a, c, p, area, f, bot } = visits.reduce((x, y) => (spoken(y.p.code) < spoken(x.p.code) ? y : x));
    if (!c.phone) continue;
    const lang: Lang = (bot?.language ?? c.language) === "en" ? "en" : "ar";
    const row = f ?? (await db.insert(viewingFeedback).values({ activityId: a.id, contactId: c.id, propertyId: p.id }).onConflictDoNothing().returning())[0];
    if (!row) continue;
    const name = listingName(p, area, lang), what = lang === "ar" ? name.replace(/^(شقة|فيلا|غرفة|أرض|بناية)(?= )/u, "ال$1").replace(/\s(?:للإيجار|للبيع)(?= في|$)/u, "") : `the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
    if (send || (await windowOpen(c.id))) {
      // (Marked first: two checks at the same moment ask once.)
      const [mine] = await db.update(viewingFeedback).set({ askedAt: now }).where(and(eq(viewingFeedback.id, row.id), isNull(viewingFeedback.askedAt))).returning();
      if (!mine) continue;
      const text = visitQuestion(what, visitTime(a.dueAt!, now, lang), lang);
      const ok = send ? await send(c.id, c.phone, text) : await sendText(c.phone, text).then(async (r) => { await recordOut(c.id, c.phone!, text, r, null, { bot: true }); return r.ok; });
      if (ok) asked++;
      else await db.update(viewingFeedback).set({ askedAt: null }).where(eq(viewingFeedback.id, row.id));
    } else {
      // WhatsApp lets us write first only with an approved template; without one they are asked when they next write to us.
      const key = `viewing_feedback:${a.id}`;
      await sendMessage({ key, template: "viewing_feedback", contactId: c.id, requestId: a.requestId, purpose: "request_updates", vars: { property: await propertyLabel(p.id) } });
      const [sent] = await db.select().from(outbox).where(and(eq(outbox.key, `${key}:wa`), eq(outbox.status, "sent")));
      if (sent) { await db.update(viewingFeedback).set({ askedAt: now }).where(eq(viewingFeedback.id, row.id)); asked++; }
    }
  }
  return asked;
}

/** The visit this customer was asked about and has not told us of yet (or is still telling us of). */
export async function openFeedback(contactId: number, now = new Date()) {
  const [row] = await db.select({ f: viewingFeedback, p: properties }).from(viewingFeedback).innerJoin(properties, eq(viewingFeedback.propertyId, properties.id))
    .where(and(eq(viewingFeedback.contactId, contactId), isNotNull(viewingFeedback.askedAt), gte(viewingFeedback.askedAt, new Date(now.getTime() - 7 * DAY)),
      or(isNull(viewingFeedback.answeredAt), gte(viewingFeedback.answeredAt, new Date(now.getTime() - 30 * 60_000))))).orderBy(desc(viewingFeedback.askedAt)).limit(1);
  return row ?? null;
}
/** What they said of the places they saw, oldest first. */
export const feedbackOf = (contactId: number) => db.select({ f: viewingFeedback, code: properties.code }).from(viewingFeedback).innerJoin(properties, eq(viewingFeedback.propertyId, properties.id))
  .where(and(eq(viewingFeedback.contactId, contactId), isNotNull(viewingFeedback.answeredAt))).orderBy(asc(viewingFeedback.answeredAt));

export type Said = { about: boolean; went: boolean | null; liked: Liked | null; reasons: string; notes: string; improve: string; wants: string };
const READ = `A property company asked a customer how their visit to a property was. Read the customer's new message and answer with JSON only:
{"about": true|false, "went": true|false|null, "liked": "yes"|"no"|"partly"|null, "reasons": "", "notes": "", "improve": "", "wants": ""}
about: does the message say anything about that visit or that property? A new question, a greeting or another subject alone is false.
went: false only when they say they did not go. liked: only what they say; null when they don't say.
reasons: why they liked it or not. notes: other remarks about the property or the visit. improve: what they think should be better. wants: what they look for instead.
Each in the customer's own language, short, only from their words, "" when they said nothing of it. Never add, guess or soften. Leave out names, phone numbers and anything about who they are.`;
/** What the message says about the visit, or null when it could not be read. */
export async function readFeedback(message: string, what: string, ask: (system: string, user: string) => Promise<string>): Promise<Said | null> {
  const raw = await ask(READ, `The property: ${what}\nThe customer's new message:\n${message.slice(0, 1500)}`).catch(() => "");
  try {
    const o = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Record<string, unknown>, t = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim().slice(0, 600) : "");
    return { about: o.about === true, went: typeof o.went === "boolean" ? o.went : null, liked: ["yes", "no", "partly"].includes(String(o.liked)) ? (o.liked as Liked) : null, reasons: t("reasons"), notes: t("notes"), improve: t("improve"), wants: t("wants") };
  } catch { return null; }
}

/** Without what tells who they are: the owner reads it. */
export const nameless = (t: string, name = "") => [name, ...name.split(/\s+/)].filter((n) => n.length >= 3).reduce((x, n) => x.replace(new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "giu"), "…"), t)
  .replace(/\+?\d[\d\s-]{6,}\d/g, "…").replace(/\S+@\S+/g, "…").trim();
const join = (a: string, b: string) => (!b || a.includes(b) ? a : [a, b].filter(Boolean).join(a.includes("؛") || /[\u0600-\u06FF]/.test(b) ? "؛ " : "; ")).slice(0, 1200);
/** Keeps it: on the visit, on the calendar's viewing, and in what the agent remembers of this customer's taste. */
export async function saveFeedback(f: Feedback, code: string, said: Said, words: string, customer: string, now = new Date()): Promise<Feedback> {
  const clean = (t: string) => nameless(t, customer);
  const [row] = await db.update(viewingFeedback).set({ answeredAt: now, liked: said.liked ?? f.liked, reasons: join(f.reasons, clean(said.reasons)), notes: join(f.notes, said.went === false ? (clean(said.notes) || "لم يحضر المعاينة") : clean(said.notes)),
    improve: join(f.improve, clean(said.improve)), wants: join(f.wants, clean(said.wants)), said: join(f.said, words.slice(0, 600)) }).where(eq(viewingFeedback.id, f.id)).returning();
  const result = said.went === false ? "no_show" : row.liked === "yes" ? "interested" : row.wants ? "wants_alternatives" : row.liked === "no" ? "not_suitable" : null;
  if (result) await db.update(activities).set({ result, done: true }).where(and(eq(activities.id, f.activityId), or(isNull(activities.result), notInArray(activities.result, ["cancelled"]))));
  if (said.went !== false) {
    const taste = [`${code}: ${row.liked === "yes" ? "liked it" : row.liked === "no" ? "did not like it" : row.liked === "partly" ? "liked it in part" : "saw it"}`, row.reasons && `why: ${row.reasons}`, row.improve && `should be better: ${row.improve}`, row.wants && `looks for: ${row.wants}`].filter(Boolean).join("; ").slice(0, 400);
    const [bot] = await db.select().from(waBot).where(eq(waBot.contactId, f.contactId));
    const preferences = { ...(bot?.preferences ?? {}), taste: [...(bot?.preferences.taste ?? []).filter((x) => !x.startsWith(`${code}:`)), taste].slice(-8) };
    await db.insert(waBot).values({ contactId: f.contactId, preferences }).onConflictDoUpdate({ target: waBot.contactId, set: { preferences, updatedAt: new Date() } });
  }
  return row;
}
const LIKED: Record<Liked, [string, string]> = { yes: ["عجبه العقار 👍", "Liked it 👍"], no: ["ما ناسبه", "Not for them"], partly: ["عجبه جزئياً", "Liked it in part"] };
/** One customer's words about a visit, in lines, without who they are. */
export const feedbackLines = (f: Pick<Feedback, "liked" | "reasons" | "notes" | "improve" | "wants">, lang: Lang): string[] => {
  const ar = lang === "ar", i = ar ? 0 : 1;
  return [f.liked ? LIKED[f.liked][i] : "", f.reasons && `${ar ? "السبب" : "Why"}: ${f.reasons}`, f.notes && `${ar ? "ملاحظات" : "Notes"}: ${f.notes}`, f.improve && `${ar ? "يقترح تحسين" : "Could be better"}: ${f.improve}`, f.wants && `${ar ? "يبحث عن" : "Looks for"}: ${f.wants}`].filter(Boolean) as string[];
};
