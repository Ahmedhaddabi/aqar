// The admin's WhatsApp tools for the marketing packages: see and change what customers see (names, contents, platforms,
// prices), the internal costs behind them, undo, and follow the orders. Same functions as the admin page (lib/plans.ts),
// so a change here shows on the website and in the customer agent at once.
import { and, desc, eq, inArray, isNull, like, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLog, type ChannelMode, type OrderStage, planChanges, type PlanKey, type PlanPurpose, properties } from "@/db/schema";

import { actor } from "./actor";
import { siteUrl } from "./config";
import { listOrders, moveOrder, orderByNumber, setOrderPrice, STAGE_NAMES } from "./plan-orders";
import { addChannel, belowCost, calcPrice, type ChangeResult, editChannel, editFeature, editPlan, internalPlans, PLAN_KEYS, PLAN_PURPOSES, priceTable, publicPlans,
  setMoney, setPrice, termsList, undoLast, type Who } from "./plans";

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required });
const plan = { type: "string", enum: [...PLAN_KEYS], description: "basic = الأساسية, advanced = المتقدمة, premium = الاحترافية" };
const mode = { type: "string", enum: ["paid", "listing", "organic", "none"], description: "paid ads, listing, free (organic) post, or not included" };
export const PLAN_TOOLS = [
  { name: "show_plans", description: "The marketing packages property owners buy: what customers see now (names, contents, platforms, published prices) and, separately, what is internal (costs, calculated prices, hidden items). The only source for anything about packages.",
    parameters: obj({ detail: { type: "string", enum: ["customer_view", "prices", "costs"], description: "customer_view = contents and platforms; prices = all 18 prices; costs = what each package costs us in full, and the parts (shoot, platform fees, percentages)" } }) },
  { name: "set_plan_price", description: "Change, publish or hide the final price of a package. Give the new total in OMR, or change_pct (e.g. 10 or -5), or use_calculated. publish true = customers see it, false = hide it; leave publish out unless the admin said it.",
    parameters: obj({ plan: { type: "string", enum: [...PLAN_KEYS, "all"] }, purpose: { type: "string", enum: ["sale", "rent", "both"] }, days: { type: "string", enum: ["30", "60", "90", "all"] },
      total: { type: "number" }, change_pct: { type: "number" }, use_calculated: { type: "boolean" }, publish: { type: "boolean" } }, ["plan", "purpose", "days"]) },
  { name: "edit_plan", description: "Change a package's name or short line, show or hide the whole package, or change its internal production price. Give only what changes.",
    parameters: obj({ plan, name_ar: { type: "string" }, name_en: { type: "string" }, tagline_ar: { type: "string" }, tagline_en: { type: "string" }, visible: { type: "boolean" }, production_price: { type: "number" } }, ["plan"]) },
  { name: "edit_plan_feature", description: "One line of what a package includes: add (give both languages, translating the admin's exact words), remove, edit, show or hide. feature = its number or text from show_plans.",
    parameters: obj({ plan, action: { type: "string", enum: ["add", "remove", "edit", "show", "hide"] }, feature: { type: "string" }, text_ar: { type: "string" }, text_en: { type: "string" }, visible: { type: "boolean" } }, ["plan", "action"]) },
  { name: "edit_plan_platform", description: "An ad platform of the packages (Snapchat, OpenSooq, Google…): in which package and how, sale or rent only, show or hide it, stop using it, or its internal fee per 30 days. add true for a new platform. Give only what changes.",
    parameters: obj({ platform: { type: "string" }, add: { type: "boolean" }, name_ar: { type: "string" }, name_en: { type: "string" }, visible: { type: "boolean" }, in_use: { type: "boolean" }, for: { type: "string", enum: ["both", "sale", "rent"] },
      in_basic: mode, in_advanced: mode, in_premium: mode, currency: { type: "string", enum: ["OMR", "USD"] }, listing_fee: { type: "number" }, sale_fee: { type: "number" }, rent_fee: { type: "number" }, vat_rate: { type: "number" }, vat_included: { type: "boolean" } }, ["platform"]) },
  { name: "set_plan_costs", description: "Internal numbers behind the calculated prices: USD rate, percent added to USD costs, our management percent, and the card payment fee (percent, fixed OMR, VAT percent on that fee).",
    parameters: obj({ usd_rate: { type: "number" }, usd_markup_pct: { type: "number" }, management_pct: { type: "number" },
      card_fee_pct: { type: "number" }, card_fee_fixed: { type: "number" }, card_fee_vat_pct: { type: "number" } }) },
  { name: "undo_plan_change", description: "Undo this admin's last change: to the packages (everything from that one message), or to a listing (price, status, name, type, description, photos, place…), a project, page, customer, setting or text of the website. Never put an old value back by hand.", parameters: obj({}) },
  { name: "plan_orders", description: "Owners' package orders: open ones, one stage, or one order by its number (AQ-O-0001).",
    parameters: obj({ number: { type: "string" }, stage: { type: "string", enum: Object.keys(STAGE_NAMES) } }) },
  { name: "update_plan_order", description: "Set the agreed price of one new order, or move an order to its next stage (review, matching, production, live, paused, done, cancelled). When the property was sold or rented give outcome: it closes the order, takes the listing off, cancels its viewings and lists the ads to stop.",
    parameters: obj({ number: { type: "string" }, price: { type: "number" }, stage: { type: "string", enum: Object.keys(STAGE_NAMES) }, outcome: { type: "string", enum: ["sold", "rented"] }, reason: { type: "string" } }, ["number"]) },
];
export const PLAN_WRITES = ["set_plan_price", "edit_plan", "edit_plan_feature", "edit_plan_platform", "set_plan_costs", "undo_plan_change", "update_plan_order"];
export const PLAN_READS = ["show_plans", "plan_orders"];
export const isPlanTool = (name: string) => PLAN_WRITES.includes(name) || PLAN_READS.includes(name);

/** "Basic, sale, 30 days, 345": one package, sale or rent, the period and a number are all there, so nothing is left to ask. */
export function fullPriceOrder(text: string) {
  const t = latin(text);
  const plans = [/(أساسي|اساسي|بيسك|\bbasic\b)/i, /(متقدم|[اأ]دفانس|\badvanced\b)/i, /(احترافي|بريميوم|\bpremium\b)/i].filter((re) => re.test(t)).length;
  const purpose = /(للبيع|البيع|\bsale\b|يجار|تأجير|\brent(al)?\b)/i.test(t), days = /\b(30|60|90)\s*(يوم|days?)/i.test(t);
  return plans === 1 && purpose && days && /\d/.test(t.replace(/\b(30|60|90)\s*(يوم|days?)/gi, ""));
}

/** The admin is talking about the packages (not about a listing). */
export const PLAN_TALK = /(باق[ةه]|الباقات|باقات|(?<!(?:قواعد|تعليمات|شروط|معلومات|قوانين)\s+(?:ال)?)(ال)?(أساسي|اساسي)[ةه]|(ال)?متقدم[ةه]|(ال)?احترافي[ةه]|بريميوم|بيسك|ادفانس|أدفانس|\b(plans?|packages?|basic|advanced|premium)\b|AQ-O-?\d)/i;
const PLAN_AREA = new RegExp(`${PLAN_TALK.source}|(منص[ةه]|منصات|سناب|يوتيوب|جوجل|قوقل|السوق المفتوح|عمان ريل|تيك توك|دوبيزل|لينكد|انستا|إنستا|فيسبوك|تكلف|تكاليف|رسوم|دولار|نسبة الإدارة|نسبة الادارة|سعر الإنتاج|سعر الانتاج|طلب)|\\b(platforms?|snap(chat)?|youtube|google|opensooq|oman ?real|tiktok|dubizzle|linkedin|instagram|facebook|costs?|fees?|usd|dollar|management|production|orders?)\\b`, "i");
// (Each at the start of a word: "التسويق" and "استرجاع" are no orders.)
const PLAN_VERB = /(?<![\p{L}])(?:[وف]?[يتنأا]?|بن?|ون)(غي[ّ]?ر|عد[ّ]?ل|خل|حط|نز[ّ]?ل|ارفع|رفع|زيد|زو[ّ]?د|نق[ّ]?ص|قل[ّ]?ل|خف[ّ]?ض|انشر|نشر|ينشر|تنشر|اعرض|(?<=[يت])عرض|يظهر|تظهر|اظهر|أظهر|بي[ّ]?ن|اخف|أخف|خف[يِ]|شيل|احذف|امسح|ضيف|أضف|اضف|بد[ّ]?ل|سم[ّ]?|رج[ّ]?ع|تراجع|الغ|ألغ|شغ[ّ]?ل|وق[ّ]?ف|أوقف|اوقف|انقل|ابدأ|ابدا|ابدي|كن?سل|سو[ّ]?(?!ي?ق)|اعتمد|استخدم|صار|يصير|\b(change|set|make|update|raise|lower|increase|decrease|publish|unpublish|show|hide|add|remove|delete|rename|call|undo|revert|cancel|start|stop|move|use|put)\b)/iu;
/** "سعر الأساسية 300": a bare statement with the new number is a change; a question never is. */
const STATES = /(سعر|السعر|price|رسوم|نسب[ةه]|دولار|dollar|rate|fee|cost)[^\n]*[\d٠-٩]/i;
const QUESTION = /([؟?]|(?<![\p{L}])[وف]?(كم|بكم|ايش|شو|ويش|هل|متى)(?![\p{L}])|\b(what|how much|which|when)\b)/iu;
const YES = /^\s*(اي|إي|ايه|إيه|ايو[هاةى]|أيو[هاةى]|نعم|اوكي|أوكي|تمام|يلا|اوك|زين|ok|okay|yes|yep|sure|go ahead|publish)(?![\p{L}])/iu;
const UNDO = /(تراجع|رج[ّ]?ع|الغ|ألغ|ارجع|undo|revert|back|cancel)/i;
/** Did the admin's own message ask for a package change? A short "yes" or "make it 330" counts after a message about packages. */
export function planWriteAsked(name: string, text: string, lastBot: string) {
  if (name === "undo_plan_change") return UNDO.test(text) || (YES.test(text) && UNDO.test(lastBot));
  const about = PLAN_AREA.test(text) || PLAN_AREA.test(lastBot);
  return about && (PLAN_VERB.test(text) || YES.test(text) || (STATES.test(text) && !QUESTION.test(text)) || (/^\s*[\d٠-٩.,٬]+\s*(ريال|omr|%|٪)?\s*$/i.test(text) && /[؟?]/.test(lastBot)));
}
/** "ما نرجع المبلغ", "لا يتم تغيير…": told, not ordered. */
const SAID_NOT = /(?<![\p{L}])و?(ما\s+[نيت]\p{L}+|لا\s+(ن\p{L}+|يتم\s+\p{L}+))/giu;
/** A clear order about the packages ("add…", "remove…", "hide…"), not a question: it must end in a change, a question back, or a plain "not done". */
export const planChangeAsked = (text: string) => PLAN_TALK.test(text) && !/AQ-\d/i.test(text) && PLAN_VERB.test(text.replace(SAID_NOT, " ")) && !QUESTION.test(text);
const latin = (t: string) => t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".").replace(/(\d)[,٬](?=\d{3})/g, "$1");
const SPOKEN = [/(واحد|غرفة نوم|\bone\b)/i, /(غرفتين|حمامين|اثنين|ثنتين|\btwo\b)/i, /(ثلاث|\bthree\b)/i, /([أا]ربع|\bfour\b)/i, /(خمس|\bfive\b)/i, /((?<![\p{L}])ست(?!ود|ي)|\bsix\b)/iu, /(سبع|\bseven\b)/i, /(ثمان|\beight\b)/i];
const WORDS: [RegExp, number][] = [[/^عشرين$|^twenty$/i, 20], [/^ثلاثين$|^thirty$/i, 30], [/^[أا]ربعين$|^forty$/i, 40], [/^خمسين$|^fifty$/i, 50], [/^ستين$|^sixty$/i, 60], [/^سبعين$|^seventy$/i, 70], [/^ثمانين$|^eighty$/i, 80], [/^تسعين$|^ninety$/i, 90],
  [/^عشر[ةه]?$|^ten$/i, 10], [/^(مي[ةه]|مئ[ةه]|مائ[ةه]|hundred)$/i, 100], [/^(ميتين|مئتين|مائتين)$/i, 200], [/^ثلاثمي[ةه]$/i, 300], [/^[أا]ربعمي[ةه]$/i, 400], [/^خمسمي[ةه]$/i, 500], [/^ستمي[ةه]$/i, 600], [/^سبعمي[ةه]$/i, 700], [/^ثمانمي[ةه]$/i, 800], [/^تسعمي[ةه]$/i, 900],
  [/^([أا]لف|thousand)$/i, 1000], [/^[أا]لفين$/i, 2000], [/^خمس[ةه]?$|^five$/i, 5]];
/** Numbers written as words ("عشرين بالمية", "مية وخمسين", "fifty"). "بالمية" is the percent sign, not a hundred. */
export function wordNumbers(text: string) {
  const out: number[] = [];
  let run = 0;
  for (const raw of text.split(/[\s،,.؟?!]+/)) {
    const joined = /^و/.test(raw) && run > 0, w = raw.replace(/^(و|ب|ل)(?=.{3,})/, "");
    const n = /^بالم/.test(raw) ? undefined : (WORDS.find(([re]) => re.test(raw)) ?? WORDS.find(([re]) => re.test(w)))?.[1];
    if (n == null) { run = 0; continue; }
    out.push(n);
    run = joined && n < run ? run + n : n;
    if (run !== n) out.push(run);
  }
  return out;
}
/** Every number in the admin's own words, in digits or spelled out. */
export const saidNumbers = (text: string) => [...(latin(text).match(/\d+(?:\.\d+)?/g) ?? []).map(Number), ...wordNumbers(text)];
/** Money and percentages must be the admin's own numbers, never the model's: returns the ones they did not write. */
export function numbersNotSaid(input: Record<string, unknown>, said: string) {
  const mine = (latin(said).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  mine.push(...wordNumbers(said));
  // Small numbers are often written as words: "غرفتين", "three bedrooms".
  SPOKEN.forEach((w, n) => { if (w.test(said)) mine.push(n + 1); });
  return ["total", "change_pct", "production_price", "listing_fee", "sale_fee", "rent_fee", "vat_rate", "usd_rate", "usd_markup_pct", "management_pct", "card_fee_pct", "card_fee_fixed", "card_fee_vat_pct", "price", "change_by", "bedrooms", "bathrooms", "floor", "size_sqm"]
    .filter((k) => typeof input[k] === "number" && !mine.some((n) => Math.abs(n - Math.abs(input[k] as number)) < 0.0005));
}

/** An order to change something, whatever it is about: the message starts with the verb ("غير…", "شيل…", "change…"), and is no question. */
const ORDER = /^\s*((لو سمحت|من فضلك|ابا|أبا|ابي|أبي|ابغى|أبغى|اريد|أريد|بس|و|please|can you|i want( you)? to)\s+)*(غي[ّ]?ر|تغي[ّ]?ر|عد[ّ]?ل|تعد[ّ]?ل|خل[ّ]?ي?(?![\p{L}])|خل[ّ]?(ها|ه)(?![\p{L}])|اكتب|حط|شيل|احذف|امسح|ضيف|أضف|اضف|[اأ]ضيف|[اأ]نز[ّ]?ل|[اأ]غي[ّ]?ر|[اأ]عد[ّ]?ل|[اأ]حذف|بد[ّ]?ل|ارفع|نز[ّ]?ل|زيد|نق[ّ]?ص|سكر|اقفل|افتح|انقل|الغ|ألغ|وق[ّ]?ف|أوقف|اوقف|شغ[ّ]?ل|اخف|أخف|انشر|سم[ّ]?[يه]?(?![\p{L}])|change|set|make|update|add|remove|delete|rename|raise|lower|move|cancel|close|hide|publish|turn|stop)(?<![A-Za-z](?=[A-Za-z]))/iu;
/** "شقة الموالح تأجرت", "the shop is rented": news about a listing is an order to mark it. */
const NOW_GONE = /(?<![\p{L}])(تأجر|تاجر|انأجر|انباع|تباع)(ت|وا)?(?![\p{L}])|\b(is|was|got|has been|been) (now )?(rented|sold)\b/iu;
export const orderGiven = (text: string) => (ORDER.test(text) || NOW_GONE.test(text)) && !QUESTION.test(text);
/** "Undo the last change" with nothing else named. */
export const undoAsked = (text: string) => UNDO.test(text) && /(آخر|اخر|الأخير|الاخير|\blast\b|\bthat\b|\bit\b|(مثل|زي|كما)\s*(ما\s*)?(كان|قبل|اول|أول)|^\s*(تراجع|undo|revert)\s*[.!]?\s*$)/iu.test(text) && /(تراجع|رج[ّ]?ع|undo|revert)/i.test(text) && !/AQ-\d/i.test(text);
/** The admin asks what customers see: answered with the very text of the public view. */
export const asksCustomerView = (text: string) => /((العميل|العملاء|الزبون|الزباين|الزبائن|المالك|الملاك|الناس|customers?|clients?|owners?|people|public)[^\n]{0,30}(يشوف|يطلع|يظهر|\bsees?\b|shown|get)|(يشوف|يظهر|يطلع|\bsee\b|shows?|shown)[^\n]{0,30}(العميل|العملاء|للعميل|للعملاء|الزبون|الزباين|الموقع|customers?|clients?|owners?|website|public))/i.test(text);
export async function customerViewText(text: string, lang: "ar" | "en") {
  const ar = lang === "ar", all = await publicPlans(lang);
  const named = all.filter((p) => ({ basic: /(أساسي|اساسي|بيسك|\bbasic\b)/i, advanced: /(متقدم|[اأ]دفانس|\badvanced\b)/i, premium: /(احترافي|بريميوم|\bpremium\b)/i })[p.key].test(text));
  const names = (list: typeof all[number]["paid"]) => list.map((c) => (c.only ? `${c.name} (${ar ? (c.only === "sale" ? "للبيع بس" : "للإيجار بس") : `${c.only} only`})` : c.name)).join(ar ? "، " : ", ");
  if (!all.length) return ar ? "العملاء ما يشوفون أي باقة الحين، كلها مخفية." : "Customers see no package right now: all are hidden.";
  return [ar ? "هذا اللي يشوفه العميل الحين:" : "This is what customers see now:",
    ...(named.length ? named : all).map((p) => [ar ? `باقة ${p.name}` : `${p.name} package`, ...p.features,
      p.paid.length ? `${ar ? "إعلانات مدفوعة على" : "Paid ads on"} ${names(p.paid)}` : "", p.published_on.length ? `${ar ? "ونشر على" : "Also published on"} ${names(p.published_on)}` : "",
      p.prices.length ? p.prices.map((x) => (ar ? `السعر ${x.purpose === "sale" ? "للبيع" : "للإيجار"} ${x.days} يوم: ${x.total} ريال` : `Price for ${x.purpose}, ${x.days} days: ${x.total} OMR`)).join("\n") : ar ? "السعر ما يظهر لهم للحين" : "No price is shown to them yet"].filter(Boolean).join("\n")),
    `${siteUrl}/${lang}/market-my-property`].join("\n\n");
}

/** What is wrong with a price order before anything is read or written (the agent lab checks it too, where changes are only simulated). */
export function priceMistake(input: Record<string, unknown>): string | null {
  const given = (k: string) => typeof input[k] === "number";
  if ([given("change_pct"), given("total"), input.use_calculated === true].filter(Boolean).length > 1) return "Give one of: a new price, a percentage, or the calculated price.";
  if (given("total") && (input.plan === "all" || input.days === "all")) return "One price for several packages or periods looks wrong: ask the admin in one question which package, sale or rent, and how many days (30, 60 or 90) this price is for (only the parts they did not say).";
  return null;
}

/** The last thing changed from WhatsApp when it was not a package: undo only knows the packages, so the admin is told what it was and how to put it back. */
export async function lastOther() {
  const [row] = await db.select().from(auditLog).where(and(eq(auditLog.via, "whatsapp"), actor()?.name ? eq(auditLog.byName, actor()!.name.slice(0, 120)) : undefined, or(like(auditLog.action, "wa_admin_%"), like(auditLog.action, "plan_%")))).orderBy(desc(auditLog.id)).limit(1);
  if (!row || row.action.startsWith("plan_")) return null;
  const [change] = await db.select({ at: planChanges.createdAt }).from(planChanges).where(isNull(planChanges.undoneAt)).orderBy(desc(planChanges.id)).limit(1);
  if (change && change.at >= row.at) return null;
  const id = Number(row.entityId);
  const [p] = row.entity === "property" && id ? await db.select({ code: properties.code }).from(properties).where(inArray(properties.id, [id])) : [];
  return { id, action: row.action, what: row.action.replace(/^wa_admin_/, "").replace(/_/g, " "), listing: p?.code, asked_with: row.said, was: row.data.before ?? null, became: row.data.after ?? null, text: row.data.text ?? null, undo: row.data.undo ?? null };
}

const out = (r: ChangeResult) => (r.ok ? { ok: true, changed: r.summary } : { error: `Nothing was changed: ${r.error}` });
async function customerView(keys: PlanKey[]) {
  const plans = await publicPlans("ar");
  return keys.map((k) => plans.find((p) => p.key === k)).map((p, i) => (p ? { package: p.name, includes: p.features, prices: p.prices.length ? p.prices.map((x) => `${x.purpose} ${x.days} days: ${x.total} OMR`) : "no price shown: 'the price depends on your property'" }
    : { package: keys[i], note: "hidden: customers do not see this package" }));
}

export async function runPlanTool(name: string, input: Record<string, unknown>, who: Who): Promise<unknown> {
  const str = (k: string) => (typeof input[k] === "string" ? (input[k] as string).trim() : undefined) || undefined;
  const num = (k: string) => (typeof input[k] === "number" && Number.isFinite(input[k]) ? (input[k] as number) : undefined);
  const bool = (k: string) => (typeof input[k] === "boolean" ? (input[k] as boolean) : undefined);
  if (name === "show_plans") {
    const detail = str("detail") ?? "customer_view";
    const { plans, channels, money } = await internalPlans();
    const page = `${siteUrl}/ar/market-my-property`;
    if (detail === "prices") {
      const rows = await priceTable();
      return { prices_omr: rows.map((r) => `${r.plan} ${r.purpose} ${r.days} days: ${r.total == null ? "no price set" : `${r.total} (${r.published && plans.find((p) => p.key === r.plan)?.public ? "customers see it" : "hidden from customers"})`}; calculated cost ${r.calculated ?? "not possible yet"} (internal)`),
        published_below_cost: belowCost(rows).map((r) => `${r.plan} ${r.purpose} ${r.days}`), page };
    }
    if (detail === "costs") {
      const missing = [...new Set(plans.flatMap((p) => PLAN_PURPOSES.flatMap((x) => { const c = calcPrice(p, channels, money, x, 30); return [...c.missing, ...c.notIncluded.map((n) => `${n} fee (not in the calculated price)`)]; })))];
      return { internal_never_shown_to_customers: true,
        full_cost_to_us_omr: (await priceTable()).map((r) => `${r.plan} ${r.purpose} ${r.days} days: ${r.calculated ?? "not possible yet"}`), full_cost_note: "This is what a package costs us (shoot + platforms + management). It is the answer to 'what does it cost us'; the shoot alone is only one part.",
        shoot_only_once_omr: Object.fromEntries(plans.map((p) => [p.key, p.productionPrice])), usd_rate: money.usdRate, usd_markup_pct: money.usdMarkupPct, management_pct: money.managementPct,
        card_payment_fee: money.payPct == null && money.payFixed == null ? "not entered" : `${money.payPct ?? 0}% + ${money.payFixed ?? 0} OMR, VAT on the fee ${money.payVatPct ?? 0}%`,
        platforms_per_30_days: channels.filter((c) => c.active).map((c) => `${c.nameAr} / ${c.nameEn}: ${[c.listingFee != null && `listing ${c.listingFee}`, c.saleFee != null && `sale ${c.saleFee}`, c.rentFee != null && `rent ${c.rentFee}`].filter(Boolean).join(", ") || "no fee entered"} ${c.currency}${c.vatRate ? `, VAT ${c.vatRate}% ${c.vatIncluded ? "included" : "added"}` : ""}`), missing };
    }
    const terms = await termsList();
    return { packages: plans.map((p) => ({ key: p.key, name: `${p.nameAr} / ${p.nameEn}`, customers_see_it: p.public, tagline: p.taglineAr,
      includes: p.features.map((f, i) => `${i + 1}. ${f.ar} / ${f.en}${f.public ? "" : " (internal, hidden)"}`),
      platforms: channels.filter((c) => c.active && c.modes[p.key]).map((c) => `${c.nameAr} / ${c.nameEn}: ${c.modes[p.key]}${c.purpose === "both" ? "" : ` (${c.purpose} only)`}${c.public ? "" : " (hidden)"}`) })),
      agreements: (["sale", "rent"] as const).map((x) => `${x}: ${terms.some((t) => t.purpose === x && t.status === "approved") ? "in force" : "still a draft, owners cannot pay online yet"}`), page };
  }
  if (name === "set_plan_price") {
    const keys = (input.plan === "all" ? [...PLAN_KEYS] : [input.plan]) as PlanKey[];
    const purpose = String(input.purpose) as PlanPurpose | "both";
    const days = input.days === "all" ? "all" as const : Number(input.days);
    const pct = num("change_pct"), total = num("total"), calculated = bool("use_calculated");
    const mistake = priceMistake(input);
    if (mistake) return { error: mistake };
    const batch = who.batch ?? `p${Date.now()}`;
    const changes: string[] = [], warnings: string[] = [], problems: string[] = [];
    const rows = pct !== undefined ? await priceTable() : [];
    if (pct !== undefined && (pct < -90 || pct > 200 || pct === 0)) return { error: "that percentage is not possible" };
    for (const k of keys) {
      const jobs = pct === undefined ? [{ purpose, days, total }] : rows.filter((r) => r.plan === k && r.total != null && (purpose === "both" || r.purpose === purpose) && (days === "all" || r.days === days))
        .map((r) => ({ purpose: r.purpose as PlanPurpose | "both", days: r.days as number | "all", total: Math.round(r.total! * (1 + pct / 100) * 1000) / 1000 }));
      if (!jobs.length) problems.push(`${k}: no price is set yet, so there is nothing to change by a percentage`);
      for (const j of jobs) {
        const r = await setPrice({ plan: k, purpose: j.purpose, days: j.days, total: j.total, useCalculated: calculated, publish: bool("publish") }, { ...who, batch });
        if (!r.ok) problems.push(r.error); else { changes.push(...r.changes.map((c) => (c.ok ? c.summary : c.error))); warnings.push(...r.warnings); }
      }
    }
    if (!changes.length) return { error: `Nothing was changed: ${[...new Set(problems)].join("; ")}` };
    const now = (await priceTable()).filter((r) => keys.includes(r.plan) && (purpose === "both" || r.purpose === purpose) && (days === "all" || r.days === days));
    const hidden = now.filter((r) => r.total != null && !r.published);
    return { ok: true, changed: changes, ...(problems.length ? { not_changed: problems } : {}), ...(warnings.length ? { warn_the_admin: warnings } : {}),
      ...(hidden.length ? { customers_do_not_see_it_yet: `${hidden.length} price(s) are saved but hidden. Tell the admin, and ask if they should be published for customers now.` } : { customers_see: await customerView(keys) }), old_orders: "keep the price they were made with" };
  }
  if (name === "edit_plan") {
    const r = await editPlan(String(input.plan), { nameAr: str("name_ar"), nameEn: str("name_en"), taglineAr: str("tagline_ar"), taglineEn: str("tagline_en"), public: bool("visible"), productionPrice: num("production_price") }, who);
    return { ...out(r), ...(r.ok ? { customers_see: await customerView([input.plan as PlanKey]), ...(num("production_price") !== undefined ? { note: "The production price is internal. Published prices did not change." } : {}) } : {}) };
  }
  if (name === "edit_plan_feature") {
    const r = await editFeature(String(input.plan), { action: input.action as "add", feature: str("feature"), ar: str("text_ar"), en: str("text_en"), public: bool("visible") }, who);
    return { ...out(r), ...(r.ok ? { customers_see: await customerView([input.plan as PlanKey]) } : {}) };
  }
  if (name === "edit_plan_platform") {
    const modes = Object.fromEntries(PLAN_KEYS.filter((k) => str(`in_${k}`)).map((k) => [k, str(`in_${k}`) as ChannelMode]));
    const patch = { nameAr: str("name_ar"), nameEn: str("name_en"), public: bool("visible"), active: bool("in_use"), purpose: str("for") as "both" | undefined, currency: str("currency") as "OMR" | undefined,
      listingFee: num("listing_fee"), saleFee: num("sale_fee"), rentFee: num("rent_fee"), vatRate: num("vat_rate"), vatIncluded: bool("vat_included"), ...(Object.keys(modes).length ? { modes } : {}) };
    const before = await priceTable();
    const r = input.add === true ? await addChannel(str("name_ar") ?? str("platform") ?? "", str("name_en") ?? str("platform") ?? "", patch, who) : await editChannel(String(input.platform ?? ""), patch, who);
    return { ...out(r), ...(r.ok ? await moved(before) : {}) };
  }
  if (name === "set_plan_costs") {
    const patch = Object.fromEntries(([["usdRate", num("usd_rate")], ["usdMarkupPct", num("usd_markup_pct")], ["managementPct", num("management_pct")],
      ["payPct", num("card_fee_pct")], ["payFixed", num("card_fee_fixed")], ["payVatPct", num("card_fee_vat_pct")]] as const).filter(([, v]) => v !== undefined));
    if (!Object.keys(patch).length) return { error: "nothing to change" };
    const before = await priceTable();
    const r = await setMoney(patch, who);
    return { ...out(r), ...(r.ok ? await moved(before) : {}) };
  }
  if (name === "undo_plan_change") {
    const last0 = PLAN_TALK.test(actor()?.said ?? "") ? null : await lastOther();
    const other = last0 && { what: last0.what, listing: last0.listing, asked_with: last0.asked_with, was: last0.was, became: last0.became, text: last0.text };
    if (other) return { error: "Nothing was undone: the last change made from this chat was not about the packages. Tell the admin in one or two lines what it was (old and new value) and the short message to write to put the old value back.", last_change: other };
    // Several admins: "undo" is about the writer's own last change, never quietly another admin's.
    const [last] = await db.select().from(planChanges).where(and(isNull(planChanges.undoneAt), sql`${planChanges.summary} not like 'Undone:%'`)).orderBy(desc(planChanges.id)).limit(1);
    const by = last?.via === "whatsapp" && last.byName !== who.name ? last.byName.replace(/ \(WhatsApp\)$/, "") : "";
    const named = !!by && (actor()?.said ?? "").includes(by.split(/\s+/)[0]);
    const r = await undoLast(who, by && !named ? who.name : undefined);
    if (!r.ok && by && !named) return { error: `Nothing was undone: this admin has no change to undo. The last change was made by ${by}: "${last.summary}". Tell the admin that, and that to undo it they write: undo ${by}'s change.` };
    return r.ok ? { ok: true, undone: r.undone } : { error: `Nothing was changed: ${r.error}` };
  }
  if (name === "plan_orders") {
    const line = (o: Awaited<ReturnType<typeof listOrders>>[number]) => ({ number: o.o.number, owner: o.name, package: o.o.planKey, purpose: o.o.purpose, days: o.o.days, stage: STAGE_NAMES[o.o.stage].ar, total_omr: o.o.total, listing: o.code, page: `${siteUrl}/admin/plans/orders/${o.o.id}` });
    if (str("number")) {
      const one = await orderByNumber(str("number")!);
      const row = one && (await listOrders({ limit: 1000 })).find((r) => r.o.id === one.id);
      return row ? line(row) : { error: `no order with number ${str("number")}` };
    }
    const rows = await listOrders(str("stage") ? { stage: str("stage") as OrderStage } : { open: true });
    return { count: rows.length, orders: rows.slice(0, 12).map(line), ...(rows.length > 12 ? { more: rows.length - 12 } : {}) };
  }
  if (name === "update_plan_order") {
    const order = await orderByNumber(str("number") ?? "");
    if (!order) return { error: `Nothing was changed: no order with number ${str("number") ?? ""} (see plan_orders)` };
    const outcome = (["sold", "rented"] as const).find((x) => x === input.outcome);
    const price = num("price"), stage = (outcome ? "done" : str("stage")) as OrderStage | undefined;
    if (price === undefined && !stage) return { error: "say the price or the new stage" };
    const result: Record<string, unknown> = { ok: true, number: order.number };
    if (price !== undefined) {
      const r = await setOrderPrice(order.id, price, who.name || "Admin (WhatsApp)");
      if (!r.ok) return { error: `Nothing was changed: ${r.error}` };
      result.price_omr = price;
      result.owner = r.terms_ready ? "can now accept it and pay on their order page" : "sees the price once the agreement is in force (Admin → Marketing packages → Agreements)";
    }
    if (stage) {
      const r = await moveOrder(order.id, stage, who.name || "Admin (WhatsApp)", str("reason") ?? "", outcome);
      if (!r.ok) return price !== undefined ? { ...result, stage_not_changed: r.error } : { error: `Nothing was changed: ${r.error}` };
      Object.assign(result, { was: STAGE_NAMES[order.stage].ar, now: STAGE_NAMES[stage].ar }, r.note ? { note: r.note } : {});
    }
    return result;
  }
  return { error: "unknown tool" };
}

/** After a cost change: published prices never move by themselves; say which calculated ones did. */
async function moved(before: Awaited<ReturnType<typeof priceTable>>) {
  const after = await priceTable();
  const n = after.filter((r, i) => r.calculated !== before[i]?.calculated).length;
  const low = belowCost(after);
  return { ...(n ? { calculated_prices_changed: n, published_prices: "unchanged; the admin decides if they change" } : {}), ...(low.length ? { warn_the_admin: `published below cost: ${low.map((r) => `${r.plan} ${r.purpose} ${r.days} days (${r.total} < ${r.calculated})`).slice(0, 6).join(", ")}` } : {}) };
}
