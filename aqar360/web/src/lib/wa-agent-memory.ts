// What the admins told the WhatsApp agent once and it may use again: kept in the database only (never in a listing's public
// text). A customer asks something a listing does not say → the admin is asked → the answer goes to that customer, is kept for
// that property, and the next customer who asks the same thing about it gets the admin's words, without asking again.
import { and, desc, eq, inArray, isNotNull, or } from "drizzle-orm";

import { db } from "@/db";
import { agentKnowledge, agentQuestions, properties } from "@/db/schema";

import { audit, auditChange } from "./auth";
import { moreComes, nonAnswer } from "./wa-agent-truth";

export type SavedAnswer = { id: number; scope: "property" | "all"; propertyCode: string | null; question: string; answer: string; /** another price than the listing's: not told to customers */ otherPrice?: number };
type AskAI = (system: string, user: string) => Promise<string>;

const PRICE_WORD = /سعر|موافق|(?<![\p{L}])(?:ن|ي|ت|[أا])قبل|عرض|\b(?:accept|agree|offer)|[إا]يجار|تأجير|بيع|نزل|تنزل|خصم|نوفر|\b(?:price|rent|rental|asking|sale|discount|lower|reduce)\w*/iu, MONEY = /^\s*(?:ر\.?\s?ع|ريال|rial|omr|ro\b)/iu;
/** Money that is not the price: what is paid beside it, or what the place earns. */
const BESIDE = /ت[أا]مين|ضمان|عمول|رسوم|كهرب|(?<![\p{L}])(?:ال)?ماء|انترنت|إنترنت|صيان|خدمات|تنظيف|بلدي|مصعد|مواقف|موقف|دخل|عائد|مستأجر|commission|deposit|\bfees?\b|electric|water|internet|maintenance|service|insurance|\blift\b|parking|income|yield|earns|tenant/iu;
const OVER_TIME = /شهور|[أا]شهر|شهرين|سن[ةه]|سنوي|مقدم|شيك|months|year|annual|advance|cheque/iu;
/**
 * A price in these words that is not the listing's own, or null. The price of a listing is the one in the CRM and nothing else
 * (user, 26 December): "we can do 900 instead of 1,000" said to one customer never becomes a second price for everyone.
 */
export function otherPrice(text: string, listed: (string | number | null | undefined)[]): number | null {
  const own = listed.map(Number).filter((n) => n > 0);
  if (!own.length) return null;
  const t = text.replace(/https?:\S+|\bAQ-\w+/gi, " ").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/(?<=\d)[,٬](?=\d{3})/g, "");
  for (const m of t.matchAll(/(?<![\d.])\d+(?:\.\d+)?(?![\d])/g)) {
    const n = Number(m[0]), before = t.slice(Math.max(0, m.index - 40), m.index).split(/[.\n؛;،]/).at(-1)!, after = t.slice(m.index + m[0].length, m.index + m[0].length + 20);
    if (n < 50 || m[0].length > 7 || !(MONEY.test(after) || PRICE_WORD.test(before)) || /^\s*(?:م²|م2|متر|m²|m2|sqm|sq)/iu.test(after) || BESIDE.test(before) || own.includes(n)) continue;
    if (OVER_TIME.test(t) && own.some((p) => Number.isInteger(n / p) && n / p <= 36)) continue; // (2 months in advance, a year's rent)
    return n;
  }
  return null;
}

/** Every kept answer still in use, newest first. Left out: a bare promise ("I'll give you the links in a moment"), so the team is
 * asked again, and an answer with another price than the listing's (`all`: the admin's own list, which shows those too). */
export async function savedAnswers(all = false): Promise<SavedAnswer[]> {
  const rows = await db.select({ rent: properties.rentPrice, sale: properties.salePrice, id: agentKnowledge.id, scope: agentKnowledge.scope, propertyCode: agentKnowledge.propertyCode, question: agentKnowledge.question, answer: agentKnowledge.answer })
    .from(agentKnowledge).leftJoin(properties, eq(properties.code, agentKnowledge.propertyCode)).where(eq(agentKnowledge.active, true)).orderBy(desc(agentKnowledge.id)).limit(500);
  return rows.filter((a) => (!moreComes(a.answer) || /https?:/.test(a.answer)) && (all || otherPrice(a.answer, [a.rent, a.sale]) === null))
    .map(({ rent, sale, ...a }) => { const other = all ? otherPrice(a.answer, [rent, sale]) : null; return other === null ? a : { ...a, otherPrice: other }; });
}
export const forCode = (all: SavedAnswer[], code: string | null | undefined) => !code ? [] : all.filter((a) => a.scope === "property" && a.propertyCode?.toUpperCase() === code.toUpperCase());

function json(text: string): Record<string, unknown> | null {
  try { return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as Record<string, unknown>; } catch { return null; }
}
const idsIn = (v: unknown, allowed: number[]) => (Array.isArray(v) ? v.map(Number).filter((n) => allowed.includes(n)) : []);

/** About one customer's own deal, visit or call, or about the price (which belongs to the listing): never told to someone else. */
const ONE_CUSTOMER = /(موعد|معاين|زيار|حجز|عرضي|عرض سعر|[اأآ]خر سعر|خصم|تخفيض|تنزل|ينزل|اتصل|كلموني|طلبي|\b(viewing|appointment|visit|booking|my (offer|request|order)|offer|discount|negotiab\w*|last price|call me|would (they|he|the owner) (take|accept))\b)/i;

export type Learned = { keep: "property" | "all" | null; why?: "other_price" | "one_customer" | "which_property" | "no_answer"; question: string; replaces: number[]; alsoAnswers: number[] };

/** What to keep of an admin's answer. Only the question is put in clear words; the answer itself is never rewritten. */
export async function learnFrom(q: { question: string; summary?: string | null; propertyCode: string | null }, answer: string, known: { saved: SavedAnswer[]; waiting: { id: number; question: string }[] }, ask: AskAI | null): Promise<Learned> {
  const none = (why: Learned["why"]): Learned => ({ keep: null, why, question: q.question, replaces: [], alsoAnswers: [] });
  if (nonAnswer(answer)) return none("no_answer");
  const saved = q.propertyCode ? forCode(known.saved, q.propertyCode) : known.saved.filter((s) => s.scope === "all");
  const out = ask ? json(await ask(`A customer of a real estate company asked something, and the company's admin answered. Decide if the answer can be given to OTHER customers who ask the same later. Reply with one JSON object only:
{"answers": true|false, "about": "property"|"company"|"customer", "question": "...", "replaces": [], "also_answers": []}
- answers: false if the admin's words do not answer the question (a test, a greeting, "I'll check", "call me").
- about: "customer" if it concerns only this customer or this moment (their price offer or a discount, their booking, visit or call, their request, their documents, something true only today). "company" only for the company itself (office address, working hours, social media accounts, its services, its marketing packages for owners and what they cover, refunds of a package, its general policies). Everything else is "property": pets, water and electricity, furniture, a feature, who may rent or buy, how to pay, commission, deposit, lease, age, permitted activity.
- question: the question alone, short and clear on its own, in the customer's language, with exactly the same meaning; never turn it round ("are pets forbidden?" stays that) and never put the answer in it.
- replaces: ids of the KEPT answers that answered this very same question before (the new answer takes their place).
- also_answers: ids of the WAITING questions that ask this very same thing, so the same answer is right for them. When unsure leave them out.`,
  `Question: ${q.question}${q.summary ? `\nNote with it: ${q.summary.slice(0, 500)}` : ""}\nProperty: ${q.propertyCode ?? "not known"}\nAdmin's answer: ${answer}\n\nKEPT: ${JSON.stringify(saved.slice(0, 40).map((s) => ({ id: s.id, question: s.question, answer: s.answer.slice(0, 200) })))}\nWAITING: ${JSON.stringify(known.waiting.slice(0, 20))}`).catch(() => "")) : null;
  if (out?.answers === false) return none("no_answer");
  const clear = typeof out?.question === "string" && out.question.trim().length > 3 ? out.question.trim().slice(0, 300) : q.question;
  const base = { question: clear, replaces: idsIn(out?.replaces, saved.map((s) => s.id)), alsoAnswers: idsIn(out?.also_answers, known.waiting.map((w) => w.id)) };
  if (out?.about === "customer" || ONE_CUSTOMER.test(q.question)) return { ...base, keep: null, why: "one_customer", replaces: [], alsoAnswers: [] };
  if (q.propertyCode) return { ...base, keep: "property" };
  // Without a property, only what is true of the company itself may be told to everyone.
  return out?.about === "company" ? { ...base, keep: "all" } : { ...base, keep: null, why: "which_property", alsoAnswers: [] };
}

/** A bare "no" means nothing later without its question, so the full sentence the customer got (checked against it) is kept with it. */
export const fullAnswer = (answer: string, told: string | null | undefined) => {
  // "Hello Ahmed, the packages…": the greeting and the name were for that customer.
  const bare = answer.trim().replace(/^(هلا|هلو|مرحبا|أهلا|اهلا|السلام عليكم|وعليكم السلام|حياك|hi|hello|hey|dear)(?![\p{L}])[^،,.!:\n]{0,30}[،,.!:\n]\s*/iu, "");
  const a = bare.length > 3 ? bare : answer.trim();
  return told && told.trim() !== a && a.length < 30 ? `${a} (${told.trim()})`.slice(0, 2000) : a;
};

export type PriceClash = { code: string; listed: number; said: number; rent: boolean; lower: boolean };
/** The listing's own price and the other one this answer gives, or null when it gives no other. */
export async function priceClash(code: string | null | undefined, answer: string): Promise<PriceClash | null> {
  const [p] = code ? await db.select({ rent: properties.rentPrice, sale: properties.salePrice }).from(properties).where(eq(properties.code, code)) : [];
  const said = p ? otherPrice(answer, [p.rent, p.sale]) : null;
  if (said === null) return null;
  // (For sale and rent: the one it is nearer to.)
  const far = (x: number | null) => (x ? Math.abs(Math.log(said / x)) : Infinity), rent = far(p.rent) <= far(p.sale), listed = Number(rent ? p.rent : p.sale);
  return { code: code!, listed, said, rent, lower: said < listed };
}

/** "We can go down to 900": kept on the listing as the lowest price, for staff and admins only (user, 26 December). */
export async function keepLowest(c: PriceClash, by?: number | null) {
  const [p] = await db.select().from(properties).where(eq(properties.code, c.code)), set = c.rent ? { lowestRent: c.said } : { lowestSale: c.said };
  if (!p || !c.lower || Number(c.rent ? p.lowestRent : p.lowestSale) === c.said) return;
  await db.update(properties).set({ ...set, updatedAt: new Date() }).where(eq(properties.id, p.id));
  await auditChange("wa_admin_listing_edited", "property", p.id, p, set, by ?? null, { undo: { listing: p.id, was: { [Object.keys(set)[0]]: c.rent ? p.lowestRent : p.lowestSale }, now: set } });
}

/** The listings whose internal lowest price stands in these words, which are meant for a customer. */
export async function tellsLowest(text: string) {
  const rows = await db.select({ code: properties.code, rent: properties.rentPrice, sale: properties.salePrice, lowRent: properties.lowestRent, lowSale: properties.lowestSale }).from(properties)
    .where(or(isNotNull(properties.lowestRent), isNotNull(properties.lowestSale)));
  const nums = (text.replace(/https?:\S+/g, " ").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/(?<=\d)[,٬](?=\d{3})/g, "").match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  return rows.filter((r) => [r.lowRent, r.lowSale].some((x) => x && nums.includes(Number(x)) && ![r.rent, r.sale].map(Number).includes(Number(x)))).map((r) => r.code);
}

/** Keeps an answer; what it replaces, or was kept from the same question before, is switched off. */
export async function keepAnswer(a: { scope: "property" | "all"; propertyCode: string | null; question: string; answer: string; questionId?: number | null; replaces?: number[]; by?: number | null; quiet?: boolean }) {
  if (a.questionId) await db.update(agentKnowledge).set({ active: false }).where(eq(agentKnowledge.questionId, a.questionId));
  if (a.replaces?.length) await db.update(agentKnowledge).set({ active: false }).where(inArray(agentKnowledge.id, a.replaces));
  const [row] = await db.insert(agentKnowledge).values({ scope: a.scope, propertyCode: a.scope === "property" ? a.propertyCode : null, question: a.question,
    answer: a.answer, approvedBy: a.by ?? null, questionId: a.questionId ?? null }).returning();
  if (!a.quiet) await audit("agent_answer_saved", "agent_knowledge", row.id, { text: `${a.question} ← ${a.answer}`.slice(0, 400), code: row.propertyCode ?? "all" }, a.by ?? undefined);
  return row;
}

export async function forgetAnswer(id: number) {
  const [row] = await db.update(agentKnowledge).set({ active: false }).where(and(eq(agentKnowledge.id, id), eq(agentKnowledge.active, true))).returning();
  if (row) await audit("agent_knowledge_off", "agent_knowledge", row.id, { text: `${row.question} ← ${row.answer}`.slice(0, 400), code: row.propertyCode ?? "all" });
  return row ?? null;
}

/** Customers still waiting with a question about the same property (or, without one, about the company). */
export async function waitingLike(q: { id: number; propertyCode: string | null }) {
  const rows = await db.select({ id: agentQuestions.id, question: agentQuestions.question, code: agentQuestions.propertyCode }).from(agentQuestions)
    .where(eq(agentQuestions.status, "open")).orderBy(desc(agentQuestions.id)).limit(60);
  return rows.filter((r) => r.id !== q.id && (r.code ?? "").toUpperCase() === (q.propertyCode ?? "").toUpperCase()).map(({ id, question }) => ({ id, question }));
}

/**
 * The kept answer to what the customer writes now, if there is one that answers all of it. The model only picks a number;
 * which property it may be about is decided in code, so one villa's answer never goes out for another.
 */
export async function findAnswer(input: { latest: string; chat: string; listings: { code: string; what: string }[]; /** the listings this message can be about */ about: string[]; saved: SavedAnswer[] }, ask: AskAI) {
  const about = input.about.map((c) => c.toUpperCase());
  const fit = input.saved.filter((s) => s.scope === "all" || about.includes(String(s.propertyCode).toUpperCase())).slice(0, 60);
  if (!fit.length) return null;
  const out = json(await ask(`You match a customer's message with answers the company's team already gave. Reply with one JSON object only: {"id": <id or 0>, "covers_all": true|false}
- id: the KEPT answer whose question asks the very same thing as the customer's latest message, in any words or language, about the same property. 0 if none does, if it is only a similar topic, if the message is about another property, if it is no question, or if they doubt an answer or want it checked again.
- covers_all: false if the message also asks or wants something else that this answer does not cover.`,
  `Listings: ${JSON.stringify(input.listings.filter((l) => about.includes(l.code.toUpperCase())))}\nChat so far:\n${input.chat.slice(-1500)}\n\nLatest message: ${input.latest}\n\nKEPT: ${JSON.stringify(fit.map((s) => ({ id: s.id, property: s.propertyCode ?? "all", question: s.question, answer: s.answer.slice(0, 300) })))}`));
  const hit = fit.find((s) => s.id === Number(out?.id));
  return hit ? { ...hit, coversAll: out?.covers_all === true } : null;
}
