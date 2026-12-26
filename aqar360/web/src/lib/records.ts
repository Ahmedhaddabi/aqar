// Everything the admin can change in plain words, in one place: areas, projects, website pages, services, customers, requests, reviews,
// vacancies, the staff guide, message texts, expenses, sources, settings and the website's own words. Each kind lists its fields with the
// names people use for them; find, change, add, remove and undo work the same way for all of them, so a new field needs one line here,
// not a new tool. (Listings and packages have their own tools: they carry more rules.)
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { activities, agentSources, areas, AVAILABILITY, contacts, EXPENSE_CATEGORIES, expenses, jobs, kbArticles, messageTemplates, pages, projects, projectUnitTypes, REQUEST_STATUSES, requests, reviews, services, settings } from "@/db/schema";

import { guessArea } from "./agent-web";
import { audit, auditChange } from "./auth";
import { siteUrl } from "./config";
import { normalizePhone } from "./intake";
import { matchRequest, matchSupply } from "./matching";
import { DEFAULT_TEMPLATES, TEMPLATE_KEYS } from "./messages";
import { areaInList, notInList } from "./listing-area";
import { areaForText } from "./oman-places";
import { refreshSite } from "./plans";
import { allTexts, SITE_TEXT_KEY, type SiteTexts, textAt } from "./site-texts";
import { htmlToText, slugify, textToHtml } from "./text";
import { saidNumbers } from "./wa-admin-plans";

type Type = "text" | "long" | "html" | "int" | "money" | "bool" | "date" | "time" | "choice" | "area" | "areas" | "project" | "phone" | "email" | "url";
type Field = { key: string; type: Type; names: string; choices?: Record<string, string>; min?: number; max?: number; /** may not be emptied */ must?: boolean };
type Row = Record<string, unknown> & { id: number | string };
type Kind = {
  table?: PgTable; entity: string; names: string; fields: Field[];
  title: (r: Row) => string; note?: string;
  /** what a new one needs, and what it starts with */
  add?: { needs: string[]; start?: (v: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown> };
  /** can be deleted; otherwise what to do instead */
  remove: true | string;
  link?: (r: Row) => string | null;
};
const f = (key: string, type: Type, names: string, more: Partial<Field> = {}): Field => ({ key, type, names, ...more });
const both = (key: string, type: Type, ar: string, en: string, more: Partial<Field> = {}) => [f(`${key}Ar`, type, `${ar}|${ar} بالعربي|${ar} العربي|Arabic ${en}`, more), f(`${key}En`, type, `${ar} بالانجليزي|${ar} الانجليزي|English ${en}|${en}`, more)];
const SHOWN = "ظاهر|يظهر في الموقع|منشور|نشر|shown|published|on the website|visible";
const page = (path: string) => `${siteUrl}/ar/${path}`;
const one = async (slug: string, table: typeof projects | typeof pages | typeof areas | typeof jobs) => {
  const base = slugify(slug) || `n-${Date.now().toString(36)}`;
  const taken = new Set((await db.select({ slug: table.slug }).from(table)).map((x) => x.slug));
  for (let n = 1; ; n++) { const s = n === 1 ? base : `${base}-${n}`; if (!taken.has(s)) return s; }
};

export const KINDS: Record<string, Kind> = {
  area: { table: areas, entity: "area", names: "منطقة|حي|area", title: (r) => `${r.nameAr} / ${r.nameEn}`, remove: "Areas are not deleted, because listings and requests point to them: change active to no and it disappears from the website.",
    fields: [f("nameAr", "text", "الاسم|الاسم بالعربي|Arabic name", { must: true }), f("nameEn", "text", "الاسم بالانجليزي|English name|name", { must: true }), f("active", "bool", `${SHOWN}|active`)],
    add: { needs: ["nameAr", "nameEn"], start: async (v) => ({ slug: await one(String(v.nameEn), areas) }) }, link: () => page("areas") },
  project: { table: projects, entity: "project", names: "مشروع|مشاريع|project", title: (r) => `${r.nameAr || r.nameEn}`, remove: "Projects are not deleted (units and requests point to them): change public to no and it leaves the website.",
    fields: [f("nameAr", "text", "الاسم|الاسم بالعربي|Arabic name"), f("nameEn", "text", "الاسم بالانجليزي|English name|name", { must: true }), f("developer", "text", "المطور|الشركة المطورة|developer"),
      f("category", "choice", "الفئة|النوع|category|type", { choices: { Residential: "سكني", Commercial: "تجاري", "Mixed-Use": "متعدد الاستخدامات", "Land Plots": "أراضي" } }), f("areaId", "area", "المنطقة|area"),
      f("constructionStatus", "choice", "حالة البناء|construction status", { choices: { "Pre-Launch": "قبل الإطلاق", "Under Construction": "تحت الإنشاء", Ready: "جاهز" } }), f("handover", "date", "التسليم|موعد التسليم|handover"),
      f("priceFrom", "money", "السعر من|السعر يبدأ من|price from"), f("priceTo", "money", "السعر إلى|price to"), ...both("paymentPlan", "long", "خطة الدفع", "payment plan", { max: 1000 }), ...both("description", "html", "الوصف", "description", { max: 5000 }),
      f("foreignOwnership", "bool", "تملك الأجانب|foreign ownership"), f("availability", "choice", "التوفر|الحالة|availability|status", { choices: { active: "متاح", limited: "وحدات محدودة", paused: "متوقف", sold_out: "بيع بالكامل" } }), f("public", "bool", SHOWN)],
    add: { needs: ["nameEn"], start: async (v) => ({ slug: await one(String(v.nameEn), projects), public: false, verified: true }) }, link: (r) => (r.public ? page(`projects/${r.slug}`) : null) },
  unit_type: { table: projectUnitTypes, entity: "project_unit_type", names: "نوع وحدة|أنواع الوحدات|unit type", title: (r) => String(r.type), remove: true,
    fields: [f("projectId", "project", "المشروع|project", { must: true }), f("type", "text", "الاسم|النوع|name|type", { must: true, max: 60 }), f("bedrooms", "int", "غرف النوم|bedrooms", { max: 1000 }), f("sizeFrom", "money", "المساحة من|size from"), f("sizeTo", "money", "المساحة إلى|size to"),
      f("priceFrom", "money", "السعر من|price from"), f("priceTo", "money", "السعر إلى|price to"), f("available", "int", "العدد المتاح|المتوفر|available", { max: 100000 })],
    add: { needs: ["projectId", "type"] } },
  page: { table: pages, entity: "page", names: "صفحة|مقال|دليل المنطقة|page|guide", title: (r) => `${r.titleAr}`, remove: true,
    fields: [...both("title", "text", "العنوان", "title", { must: true, max: 200 }), ...both("summary", "long", "الملخص", "summary", { max: 600 }), ...both("body", "html", "النص", "text", { max: 60000 }), ...both("facts", "long", "معلومات سريعة", "quick facts", { max: 4000 }),
      f("type", "choice", "النوع|type", { choices: { "Area Guide": "دليل منطقة", "Buying Guide": "دليل الشراء", "Renting Guide": "دليل الإيجار", "Market Insight": "السوق", FAQ: "أسئلة شائعة" }, must: true }), f("areaId", "area", "المنطقة|area"), f("sources", "long", "المصادر|sources", { max: 4000 }), f("lastReviewed", "date", "آخر مراجعة|last reviewed"), f("published", "bool", SHOWN)],
    add: { needs: ["titleAr", "titleEn", "type"], start: async (v) => ({ slug: await one(String(v.titleEn), pages) }) }, link: (r) => (r.published ? page(`${r.type === "Area Guide" ? "areas" : "insights"}/${r.slug}`) : null) },
  service: { table: services, entity: "service", names: "خدمة|خدمات|تصوير|service", title: (r) => `${r.nameAr} / ${r.nameEn}`, remove: "Services are not deleted (jobs and bills point to them): change public to no and customers stop seeing it.",
    fields: [f("nameAr", "text", "الاسم|الاسم بالعربي|Arabic name", { must: true }), f("nameEn", "text", "الاسم بالانجليزي|English name|name", { must: true }), ...both("scope", "long", "ما تشمله", "what it includes", { max: 1500 }), f("price", "money", "السعر|price"),
      f("slaHours", "int", "مدة التسليم بالساعات|delivery hours", { min: 1, max: 2000 }), f("revisions", "int", "عدد التعديلات|revisions", { max: 50 }), f("sort", "int", "الترتيب|order", { max: 1000 }), f("public", "bool", SHOWN)],
    add: { needs: ["nameAr", "nameEn"], start: (v) => ({ code: `${slugify(String(v.nameEn)).slice(0, 30) || "service"}-${Date.now().toString(36).slice(-4)}` }) }, link: () => page("content-services") },
  customer: { table: contacts, entity: "contact", names: "عميل|زبون|customer|client|contact", title: (r) => `${r.name}${r.phone ? ` (${r.phone})` : ""}`, remove: "Customers are not deleted: their chats, requests and bills hang on them. Their details can be changed or emptied.", note: "ID and passport details are only in the CRM.",
    fields: [f("name", "text", "الاسم|name", { must: true, max: 120 }), f("phone", "phone", "الرقم|الهاتف|رقم الهاتف|phone|number"), f("email", "email", "الايميل|الإيميل|البريد|email"), f("language", "choice", "اللغة|language", { choices: { ar: "عربي", en: "انجليزي" } }), f("notes", "long", "ملاحظات|ملاحظة|notes", { max: 4000 }), f("address", "text", "العنوان|address", { max: 300 }), f("nationality", "text", "الجنسية|nationality", { max: 60 }), f("vatNumber", "text", "الرقم الضريبي|VAT number", { max: 40 })],
    add: { needs: ["name", "phone"], start: () => ({ source: "WhatsApp" }) }, link: (r) => `${siteUrl}/admin/customers/${r.id}` },
  request: { table: requests, entity: "request", names: "طلب|طلبات|request", title: (r) => String(r.number), remove: "Requests are not deleted: change status to closed.",
    fields: [f("status", "choice", "الحالة|status", { choices: { new: "جديد", contacted: "تم التواصل", working: "قيد العمل", viewing: "معاينة", offer: "عرض", won: "تم الاتفاق", closed: "مغلق" }, must: true }), f("propertyType", "choice", "نوع العقار|property type", { choices: { Apartment: "شقة", Villa: "فيلا", Land: "أرض", Building: "بناية", Shop: "محل", Office: "مكتب", Warehouse: "مخزن", Showroom: "معرض", Room: "غرفة", Commercial: "تجاري", Other: "غير ذلك" } }),
      f("areaIds", "areas", "المناطق|المنطقة|areas|area"), f("budgetMin", "money", "الميزانية من|budget from"), f("budgetMax", "money", "الميزانية|الميزانية إلى|budget"), f("bedroomsMin", "int", "غرف النوم|bedrooms", { max: 100 }), f("timing", "text", "متى|timing"), f("notes", "long", "ملاحظات|notes", { max: 4000 }), f("alertsPaused", "bool", "إيقاف التنبيهات|alerts paused"), f("expiresOn", "date", "ينتهي في|expires on"), f("closedReason", "text", "سبب الإغلاق|closed reason")],
    link: (r) => `${siteUrl}/admin/requests/${r.id}` },
  review: { table: reviews, entity: "review", names: "تقييم|تقييمات|رأي عميل|review", title: (r) => `${r.rating}/5 ${String(r.comment).slice(0, 80)}`, remove: true, note: "A customer's words and stars are theirs: they are shown, hidden or deleted, never rewritten. It can be shown only when the customer allowed it (publish).",
    fields: [f("approved", "bool", SHOWN)], link: () => siteUrl },
  vacancy: { table: jobs, entity: "vacancy", names: "وظيفة|شاغر|وظائف|vacancy|job", title: (r) => `${r.titleAr || r.titleEn}`, remove: true,
    fields: [f("titleAr", "text", "المسمى|العنوان|Arabic title"), f("titleEn", "text", "المسمى بالانجليزي|English title|title", { must: true }), ...both("description", "html", "الوصف", "description", { max: 5000 }), f("location", "text", "المكان|location"), f("employmentType", "choice", "نوع الدوام|employment type", { choices: { "Full-time": "دوام كامل", "Part-time": "دوام جزئي", Contract: "عقد", Internship: "تدريب" } }), f("closesOn", "date", "آخر موعد للتقديم|closes on"), f("published", "bool", SHOWN)],
    add: { needs: ["titleEn"], start: async (v) => ({ slug: await one(String(v.titleEn), jobs) }) }, link: () => page("careers") },
  guide_article: { table: kbArticles, entity: "kb_article", names: "مقال في دليل الموظفين|إجراء|staff guide|procedure", title: (r) => String(r.title), remove: true,
    fields: [f("title", "text", "العنوان|title", { must: true }), f("body", "long", "النص|text", { max: 20000 }), f("category", "choice", "القسم|category", { choices: { procedure: "إجراءات", prices: "أسعار", policy: "سياسات", faq: "أسئلة", template: "نماذج" } }), f("effectiveFrom", "date", "ساري من|effective from")],
    add: { needs: ["title", "body"] }, link: (r) => `${siteUrl}/admin/kb/${r.id}` },
  message_text: { entity: "message_template", names: "نص رسالة|رسالة تلقائية|automatic message|message template", title: (r) => String(r.id), remove: "An automatic message can't be deleted; its words can be changed.", note: "The {{…}} parts are filled in by the system (name, number, link): keep each of them.",
    fields: [...both("subject", "text", "الموضوع", "subject", { must: true, max: 200 }), ...both("body", "long", "النص", "text", { must: true, max: 4000 })], link: () => `${siteUrl}/admin/messages` },
  expense: { table: expenses, entity: "expense", names: "مصروف|مصاريف|expense", title: (r) => `${r.spentOn} ${r.amount} OMR ${r.description}`, remove: true,
    fields: [f("spentOn", "date", "التاريخ|date", { must: true }), f("amount", "money", "المبلغ|amount", { must: true }), f("category", "choice", "الفئة|البند|category", { choices: Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, c])), must: true }), f("description", "text", "الوصف|البيان|description"), f("vendor", "text", "المورد|المحل|vendor"), f("paidFrom", "choice", "مدفوع من|paid from", { choices: { bank: "البنك", petty_cash: "نقدا", card: "بطاقة" }, must: true })],
    add: { needs: ["amount", "category", "paidFrom"], start: () => ({ spentOn: new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10) }) } },
  source: { table: agentSources, entity: "agent_source", names: "مصدر|مصادر|رادار السوق|market radar source", title: (r) => `${r.name} ${r.url}`, remove: "Sources are not deleted (their ads would go too): change active to no and it is not read any more.", note: "A new source is added in the CRM, where the permission to read that site is confirmed.",
    fields: [f("name", "text", "الاسم|name", { must: true }), f("active", "bool", "يعمل|active|on")] },
  settings: { entity: "settings", names: "إعدادات|اعدادات|settings|company details|invoice|chat", title: () => "settings", remove: "Settings can't be deleted, only changed.", note: "Bank details, connections, staff accounts and admin numbers are changed only in the CRM.",
    fields: [f("companyNameAr", "text", "اسم الشركة|اسم الشركة بالعربي|company name Arabic"), f("companyNameEn", "text", "اسم الشركة بالانجليزي|company name"), f("companyAddress", "text", "عنوان الشركة|company address"), f("companyPhone", "text", "هاتف الشركة|company phone"), f("companyEmail", "email", "ايميل الشركة|company email"), f("companyCr", "text", "السجل التجاري|CR number"), f("companyVat", "text", "الرقم الضريبي|company VAT number"),
      f("googleReviewUrl", "url", "رابط تقييم جوجل|google review link"), f("viewingSlotMinutes", "int", "مدة المعاينة بالدقائق|viewing length", { min: 15, max: 240 }), f("viewingNoticeHours", "int", "الحجز قبل الموعد بساعات|viewing notice", { max: 168 }), f("viewingDaysAhead", "int", "أيام الحجز المفتوحة|days open for booking", { min: 1, max: 60 }), f("viewingSelfBooking", "bool", "حجز العملاء من الموقع|customers book online"),
      f("firstResponseHours", "int", "هدف أول رد بالساعات|first reply target", { min: 1, max: 72 }), f("followUpDays", "int", "المتابعة بعد أيام|follow up after days", { min: 1, max: 90 }), f("requestValidDays", "int", "مدة بقاء الطلب بالأيام|requests stay open days", { min: 7, max: 365 }), f("assignAuto", "bool", "توزيع الطلبات تلقائيا|assign requests automatically"),
      f("chatEnabled", "bool", "محادثة الموقع|website chat"), f("chatDailyCap", "int", "رسائل محادثة الموقع في اليوم|website chat messages a day", { min: 10, max: 5000 }), f("waReportTime", "time", "وقت التقرير اليومي|daily report time"), f("waBotDailyCap", "int", "عدد ردود الوكيل في اليوم|agent replies a day", { min: 1, max: 5000 }), f("waBotHours", "choice", "أوقات رد الوكيل|when the agent answers", { choices: { always: "دائما", after_hours: "بعد الدوام" } }),
      ...both("invoiceTerms", "long", "شروط الفاتورة", "invoice terms", { max: 1500 }), ...both("invoiceFooter", "text", "تذييل الفاتورة", "invoice footer", { max: 300 }), f("invoiceDueDays", "int", "استحقاق الفاتورة بعد أيام|invoice due after days", { max: 365 }), f("quoteValidDays", "int", "صلاحية عرض السعر بالأيام|quote valid days", { min: 1, max: 365 }), f("vatEnabled", "bool", "احتساب الضريبة|charge VAT"), f("vatRate", "money", "نسبة الضريبة|VAT rate", { max: 100 })],
    link: () => `${siteUrl}/admin/settings` },
  website_text: { entity: "site_text", names: "نص في الموقع|عنوان الصفحة|زر|كلمة في الموقع|website text|heading|button", title: (r) => String(r.id), remove: "A text of the website can't be deleted, but its words can be changed, or put back to the original (value \"original\").", note: "Parts in {braces} are filled in by the website: keep them.",
    fields: [f("ar", "long", "النص|بالعربي|Arabic", { must: true, max: 1500 }), f("en", "long", "بالانجليزي|English", { must: true, max: 1500 })], link: () => page("") },
};
/** Changed with their own tool (set_website_contact); known here so that undo can put them back. */
const CONTACTS = ["contactPhone", "contactWhatsapp", "contactEmail", "instagramUrl", "facebookUrl", "threadsUrl"].map((key) => ({ key }));
export const RECORD_KINDS = Object.keys(KINDS);

const norm = (t: string) => t.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ًٌٍَُِّْـ]/g, "").replace(/[_\-]/g, " ").replace(/\s+/g, " ").trim();
const latin = (t: string) => t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".").replace(/(\d)[,٬](?=\d{3})/g, "$1");
const plainKey = (k: string) => k.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
/** The field someone means by "السعر" or "price from". */
export function fieldOf(k: Kind, name: string): Field | undefined {
  const n = norm(plainKey(name)), all = (x: Field) => [plainKey(x.key), ...x.names.split("|")].map(norm);
  return k.fields.find((x) => x.key.toLowerCase() === name.trim().toLowerCase()) ?? k.fields.find((x) => all(x).includes(n)) ?? (n.length > 3 ? k.fields.find((x) => all(x).some((a) => a.includes(n) || n.includes(a) && a.length > 3)) : undefined);
}
const kindOf = (name: unknown) => { const n = norm(String(name ?? "")); return KINDS[String(name)] ? String(name) : RECORD_KINDS.find((k) => KINDS[k].names.split("|").some((x) => norm(x) === n)); };
const listFields = (k: Kind) => k.fields.map((x) => `${x.key} (${x.names.split("|")[0]}${x.choices ? `: ${Object.keys(x.choices).join(" / ")}` : x.type === "bool" ? ": yes / no" : x.type === "date" ? ": YYYY-MM-DD" : ""})`);

/** A typed value, ready to save, or what is wrong with it in words. */
export async function valueFor(x: Field, raw: unknown): Promise<{ value: unknown } | { error: string }> {
  const t = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw), n = norm(t), bad = (why: string) => ({ error: `${x.key}: ${why}` });
  if (!t || /^(-|none|empty|فارغ|بدون)$/i.test(t)) {
    if (x.must || x.type === "bool") return bad("can't be empty");
    return { value: ["text", "long", "html"].includes(x.type) ? "" : x.type === "areas" ? [] : null };
  }
  if (x.type === "bool") return /^(true|yes|on|1|نعم|اي|ايه|ايو[هاةى]|شغال|مفعل|ظاهر|منشور)$/i.test(n) ? { value: true } : /^(false|no|off|0|لا|مخفي|متوقف|معطل|غير منشور)$/i.test(n) ? { value: false } : bad("yes or no");
  if (x.type === "int" || x.type === "money") {
    const v = Number(latin(t).replace(/\s*(ريال( عماني)?|ر\.?ع\.?|omr|rials?|%|٪|sqm|m2|م²|متر)\s*$/i, ""));
    if (!Number.isFinite(v) || v < (x.min ?? 0) || v > (x.max ?? 1e9) || (x.type === "int" && !Number.isInteger(v))) return bad(`a ${x.type === "int" ? "whole " : ""}number${x.min != null || x.max != null ? ` from ${x.min ?? 0} to ${x.max ?? 1e9}` : ""} is needed`);
    return { value: Math.round(v * 1000) / 1000 };
  }
  if (x.type === "date") return /^\d{4}-\d{2}-\d{2}$/.test(latin(t)) && !Number.isNaN(Date.parse(latin(t))) ? { value: latin(t) } : bad("a date as YYYY-MM-DD is needed");
  if (x.type === "time") return /^(off|متوقف|بدون)$/i.test(t) ? { value: "" } : /^([01]?\d|2[0-3]):[0-5]\d$/.test(latin(t)) ? { value: latin(t).padStart(5, "0") } : bad("a time as HH:MM (24 hours) is needed, or off");
  if (x.type === "choice") { const hit = Object.entries(x.choices!).find(([k, ar]) => norm(k) === n || norm(ar) === n) ?? Object.entries(x.choices!).find(([k, ar]) => n.length > 2 && (norm(ar).includes(n) || norm(k).includes(n))); return hit ? { value: hit[0] } : bad(`one of: ${Object.entries(x.choices!).map(([k, ar]) => (k === ar ? k : `${k} (${ar})`)).join(", ")}`); }
  if (x.type === "area") { const its = await areaInList(t); return its ? { value: its.id } : bad(notInList(t)); }
  if (x.type === "areas") {
    const ours = await db.select({ id: areas.id, nameEn: areas.nameEn, nameAr: areas.nameAr }).from(areas), ids: number[] = [];
    for (const part of t.split(/[،,]|\s+و(?=ال)/)) { const id = await areaForText(part.trim(), ours, guessArea); if (!id) return bad(`the area "${part.trim()}" is not known; ask for its exact name`); ids.push(id); }
    return { value: [...new Set(ids)] };
  }
  if (x.type === "project") { const rows = await db.select().from(projects), hit = rows.filter((p) => String(p.id) === t || [p.nameAr, p.nameEn].some((a) => a && (norm(a).includes(n) || n.includes(norm(a))))); return hit.length === 1 ? { value: hit[0].id } : bad(hit.length ? `several projects fit: ${hit.map((p) => p.nameAr || p.nameEn).join(", ")}` : `no project called "${t}"`); }
  if (x.type === "phone") { const p = normalizePhone(latin(t)); return p ? { value: p } : bad("not a full phone number"); }
  if (x.type === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t) ? { value: t.toLowerCase() } : bad("not a full email address");
  if (x.type === "url") { try { const u = new URL(t); if (u.protocol === "https:") return { value: u.toString() }; } catch { /* said below */ } return bad("a full https link is needed"); }
  if (t.length > (x.max ?? 300)) return bad(`too long (${t.length} characters, at most ${x.max ?? 300})`);
  return { value: x.type === "html" ? textToHtml(t) : t };
}

// ---- Reading and writing one kind -----------------------------------------------------------------------------------
const col = (k: Kind, key: string) => getTableColumns(k.table!)[key];
async function rowsOf(kind: string): Promise<Row[]> {
  const k = KINDS[kind];
  if (k.table) return await db.select().from(k.table).orderBy(sql`${col(k, "id")} desc`).limit(kind === "customer" || kind === "request" || kind === "expense" ? 5000 : 2000) as Row[];
  if (kind === "settings") { const had = await db.select().from(settings); return [{ id: "settings", ...Object.fromEntries([...k.fields, ...CONTACTS].map((x) => [x.key, had.find((r) => r.key === x.key)?.value ?? null])) }]; }
  if (kind === "message_text") {
    const had = await db.select().from(messageTemplates), at = (key: string, l: "ar" | "en") => had.filter((r) => r.key === key && r.language === l).sort((a, b) => +b.updatedAt - +a.updatedAt)[0] ?? DEFAULT_TEMPLATES[key as (typeof TEMPLATE_KEYS)[number]][l];
    return TEMPLATE_KEYS.map((key) => ({ id: key, subjectAr: at(key, "ar").subject, bodyAr: at(key, "ar").body, subjectEn: at(key, "en").subject, bodyEn: at(key, "en").body }));
  }
  return (await allTexts()).map((x) => ({ id: x.path, ar: x.ar, en: x.en }));
}
/** Saves only these fields. `null` on a website text puts the original back. */
async function write(kind: string, row: Row, set: Record<string, unknown>) {
  const k = KINDS[kind];
  if (k.table) {
    const stamp = getTableColumns(k.table).updatedAt ? { updatedAt: new Date() } : {};
    await db.update(k.table).set({ ...set, ...stamp } as never).where(eq(col(k, "id"), Number(row.id)));
  } else if (kind === "settings") for (const [key, value] of Object.entries(set)) await db.insert(settings).values({ key, value: value ?? "" }).onConflictDoUpdate({ target: settings.key, set: { value: value ?? "" } });
  else if (kind === "message_text") for (const [language, L] of [["ar", "Ar"], ["en", "En"]] as const) {
    if (!(`subject${L}` in set || `body${L}` in set)) continue;
    await db.transaction(async (tx) => {
      await tx.delete(messageTemplates).where(and(eq(messageTemplates.key, String(row.id)), eq(messageTemplates.language, language)));
      await tx.insert(messageTemplates).values({ key: String(row.id), language, subject: String(set[`subject${L}`] ?? row[`subject${L}`]), body: String(set[`body${L}`] ?? row[`body${L}`]) });
    });
  } else await db.transaction(async (tx) => {
    // (Two changes at the same moment wait for each other: they share one saved value.)
    await tx.execute(sql`select pg_advisory_xact_lock(7302000002)`);
    const [had] = await tx.select().from(settings).where(eq(settings.key, SITE_TEXT_KEY));
    const all = structuredClone((had?.value ?? {}) as SiteTexts);
    for (const l of ["ar", "en"] as const) if (l in set) { const mine = (all[l] ??= {}); if (set[l] == null || set[l] === textAt(l, String(row.id))) delete mine[String(row.id)]; else mine[String(row.id)] = String(set[l]); }
    await tx.insert(settings).values({ key: SITE_TEXT_KEY, value: all }).onConflictDoUpdate({ target: settings.key, set: { value: all } });
  });
}
/** What follows from a change: matches, the request's own history, the website. */
async function after(kind: string, id: number | string, was: Row | null, now: Record<string, unknown>) {
  if (kind === "project") await matchSupply({ projectIds: [Number(id)] });
  if (kind === "request" && was) {
    if (now.status && now.status !== was.status) await db.insert(activities).values({ requestId: Number(id), contactId: Number(was.contactId), type: "status", body: `${was.status}>${now.status}` });
    await matchRequest(Number(id));
  }
  await refreshSite();
}
const show = (x: Field, v: unknown) => (v == null || v === "" ? "empty" : typeof v === "boolean" ? (v ? "yes" : "no") : x.type === "html" ? htmlToText(String(v)) : typeof v === "object" ? JSON.stringify(v) : String(v));
async function named(k: Kind, r: Row, only?: string[], cut = 300) {
  const ids = k.fields.some((x) => x.type === "area" || x.type === "areas") ? await db.select({ id: areas.id, ar: areas.nameAr }).from(areas) : [];
  const place = (v: unknown) => ids.find((a) => a.id === Number(v))?.ar ?? "empty";
  return Object.fromEntries(k.fields.filter((x) => !only || only.includes(x.key)).map((x) => [x.key, x.type === "area" ? place(r[x.key]) : x.type === "areas" ? ((r[x.key] as number[]) ?? []).map(place).join("، ") || "empty" : ((s) => (s.length > cut ? `${s.slice(0, cut)}…` : s))(show(x, r[x.key]))]));
}

// ---- What the admin's chat calls --------------------------------------------------------------------------------------
type Given = { field?: unknown; value?: unknown }[];
export type RecordCtx = { /** the admin's own words (this message, the last ones, and what they just said yes to) */ said?: string; /** the agent lab: check everything, save nothing */ dry?: boolean };
const NOT_FOUND = "Nothing was changed.";
const bag = (t: string) => norm(t).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/^(وال|بال|لل|ال|و)(?=.{2})/, ""));
/** A text or number that is not the admin's own is never saved: it is shown to them first. */
export function notTheirs(x: Field, value: unknown, said: string | undefined, others: { x: Field; value: unknown }[] = []): string | null {
  if (said === undefined || value == null || value === "") return null;
  if (x.type === "int" || x.type === "money") return saidNumbers(said).some((n) => [n, ...(/[أا]لف|آلاف|thousand|\dk\b/i.test(said) ? [n * 1000] : []), ...(/مليون|million/i.test(said) ? [n * 1_000_000] : [])].some((v) => Math.abs(v - Number(value)) < 0.0005)) ? null : `the admin did not write ${value}`;
  if (x.type === "phone") return latin(said).replace(/\D/g, "").includes(String(value).replace(/\D/g, "").slice(-8)) ? null : `the admin did not write the number ${value}`;
  if (x.type === "email" || x.type === "url") return said.toLowerCase().includes(String(value).toLowerCase().replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")) ? null : `the admin did not write ${value}`;
  if (!["text", "long", "html"].includes(x.type)) return null;
  const words = bag(htmlToText(String(value))), mine = new Set(bag(said));
  if (!words.length || words.filter((w) => mine.has(w)).length / words.length >= 0.7) return null;
  // The same text in the other language, beside their own words: a translation of what they said.
  const twin = others.find((o) => o.x !== x && o.x.key.replace(/(Ar|En|ar|en)$/, "") === x.key.replace(/(Ar|En|ar|en)$/, ""));
  if (twin && !notTheirs(twin.x, twin.value, said)) return null;
  return "these words are not the admin's";
}
async function read(k: Kind, given: Given): Promise<{ list: { x: Field; value: unknown }[] } | { error: string }> {
  const list: { x: Field; value: unknown }[] = [];
  for (const g of given) {
    const x = fieldOf(k, String(g.field ?? ""));
    if (!x) return { error: `${NOT_FOUND} There is no "${g.field}" here. What can be changed: ${listFields(k).join("; ")}.${k.note ? ` ${k.note}` : ""}` };
    const v = await valueFor(x, g.value);
    if ("error" in v) return { error: `${NOT_FOUND} ${v.error}.` };
    list.push({ x, value: v.value });
  }
  return { list };
}
const theirs = (list: { x: Field; value: unknown }[], said?: string) => {
  const bad = list.map((o) => ({ o, why: notTheirs(o.x, o.value, said, list) })).filter((b) => b.why);
  return bad.length ? { error: `${NOT_FOUND} ${bad.map((b) => `${b.o.x.key}: ${b.why}`).join("; ")}. Use only what the admin wrote. For a text you wrote yourself: show it to them word for word and ask if you should save it; after a yes call this again with the same text.` } : null;
};

/** How a name sounds in either script ("سلطان" and "Sultan" are both "sltn"): letters written the same way, vowels left out. */
const LATIN_OF: Record<string, string> = { ب: "b", ت: "t", ث: "t", ج: "j", ح: "h", خ: "k", د: "d", ذ: "d", ر: "r", ز: "z", س: "s", ش: "s", ص: "s", ض: "d", ط: "t", ظ: "d", غ: "g", ف: "f", ق: "k", ك: "k", ل: "l", م: "m", ن: "n", ه: "h" };
export const sound = (w: string) => (/[\u0600-\u06FF]/.test(w) ? [...norm(w).replace(/^ال/, "").replace(/ه$/, "")].map((c) => LATIN_OF[c] ?? "").join("")
  : norm(w).replace(/^al\s?/, "").replace(/ph|v/g, "f").replace(/sh/g, "s").replace(/th/g, "t").replace(/dh/g, "d").replace(/kh/g, "k").replace(/gh/g, "g").replace(/[qc]/g, "k").replace(/p/g, "b").replace(/h$/, "").replace(/[^bcdfghjklmnrstz]/g, "")).replace(/(.)\1+/g, "$1");
/** Our own numbers and paths for a record ("nav.about", "customer no. 4080") mean nothing to the admin. */
export const hideIds = (reply: string) => reply.split(/(https?:\S+)/).map((part, i) => (i % 2 ? part : part
  .replace(/\s*[(（]\s*(?:[a-z][\w-]*(?:\.[\w-]+)+|(?:رقم\s+)?(?:ال)?(?:صفح[ةه]|عميل|منطق[ةه]|خدم[ةه]|مشروع|سجل)?\s*(?:رقم(?:ه|ها)?\s+(?:ال)?(?:عميل|سجل|صفح[ةه])?\s*|id\s*:?\s*|#)\d{1,6}|(?:page|customer|area|service|project|record)\s+(?:no\.?|number|id)?\s*#?\d{1,6})\s*[)）]/giu, "")
  .replace(/[،,]\s*(?:رقم\s+العميل|customer\s+(?:no\.?|number|id))\s*:?\s*\d{1,6}(?!\d)/giu, ""))).join("");

export async function findRecords(input: Record<string, unknown>) {
  const kind = kindOf(input.kind);
  if (!kind) return { error: `Kinds: ${RECORD_KINDS.map((x) => `${x} (${KINDS[x].names.split("|")[0]})`).join(", ")}. Listings: our_listings and edit_listing. Packages: show_plans.` };
  const k = KINDS[kind], rows = await rowsOf(kind), id = String(input.id ?? "").trim(), q = norm(String(input.search ?? ""));
  const can = { fields: listFields(k), ...(k.note ? { note: k.note } : {}) };
  if (id || kind === "settings") { const r = kind === "settings" ? rows[0] : rows.find((x) => String(x.id) === id); return r ? { kind, id: r.id, ...await named(k, r, undefined, 1500), ...can, ...(k.link?.(r) ? { link: k.link(r) } : {}) } : { error: `No ${kind} with id ${id}.` }; }
  const text = (r: Row) => norm(`${k.title(r)} ${k.fields.filter((x) => ["text", "long", "html", "phone", "email"].includes(x.type)).map((x) => show(x, r[x.key])).join(" ")}`);
  const words = q.split(" ").filter((w) => w.length > 1);
  // A phrase first; else every word; else the most words.
  const hits = !q ? rows : ((a) => (a.length ? a : ((b) => (b.length ? b : rows.map((r) => ({ r, n: words.filter((w) => text(r).includes(w)).length })).filter((x) => x.n >= Math.max(1, words.length / 2)).sort((x, y) => y.n - x.n).map((x) => x.r)))(rows.filter((r) => words.every((w) => text(r).includes(w))))))(rows.filter((r) => text(r).includes(q)));
  // A name in the other script ("سلطان" kept as "Sultan"): by how it sounds.
  if (!hits.length && kind !== "website_text") {
    const want = words.map(sound).filter((w) => w.length > 1);
    if (want.length) hits.push(...rows.filter((r) => { const has = `${k.title(r)} ${String(r.name ?? "")}`.split(/[\s\-/|·]+/).map(sound); return want.every((w) => has.includes(w)); }));
  }
  return { kind, count: hits.length, records: await Promise.all(hits.slice(0, 12).map(async (r) => ({ id: r.id, name: k.title(r), ...(hits.length <= 3 || kind === "website_text" ? await named(k, r) : {}) }))), ...can, ...(hits.length > 12 ? { more: `${hits.length - 12} more: search with a word of its name` } : {}), ...(hits.length ? {} : { note: `Nothing found for that; ${rows.length} exist${kind === "website_text" ? "" : `, the newest: ${rows.slice(-10).reverse().map((r) => `${k.title(r)} (id ${r.id})`).join("; ")}`}. Try another word, or ask the admin which one.` }) };
}

export async function changeRecord(input: Record<string, unknown>, ctx: RecordCtx = {}) {
  const kind = kindOf(input.kind);
  if (!kind) return findRecords(input);
  const k = KINDS[kind], id = kind === "settings" ? "settings" : String(input.id ?? "").trim();
  const row = (await rowsOf(kind)).find((x) => String(x.id) === id);
  if (!row) return { error: `${NOT_FOUND} No ${kind} with id "${id}": find it with find_record first.` };
  const given = (Array.isArray(input.changes) ? input.changes : []) as Given;
  if (!given.length) return { error: `${NOT_FOUND} Say what to change: ${listFields(k).join("; ")}.` };
  if (kind === "website_text" && given.every((g) => /^(original|الأصل|الاصل)$/i.test(String(g.value ?? "").trim()))) {
    const set = Object.fromEntries(given.map((g) => fieldOf(k, String(g.field))?.key).filter((x) => !!x).map((l) => [l!, textAt(l as "ar" | "en", id)]));
    return save(kind, k, row, set, ctx.dry);
  }
  const got = await read(k, given);
  if ("error" in got) return got;
  const no = theirs(got.list, ctx.said);
  if (no) return no;
  // The parts the system fills in ({{name}}, {n}) must all still be there, or customers would get a broken text.
  for (const { x, value } of got.list) if (["website_text", "message_text"].includes(kind)) {
    const slots = (t: string) => [...new Set(t.match(/\{\{?\w+\}?\}/g) ?? [])], want = slots(String(row[x.key] ?? "")), has = slots(String(value));
    if (want.some((s) => !has.includes(s)) || has.some((s) => !want.includes(s))) return { error: `${NOT_FOUND} The text must keep ${want.length ? `these parts exactly: ${want.join(" ")}` : "no {…} parts"}. It is now: "${row[x.key]}". Put them where they belong and call this again.` };
  }
  if (kind === "review" && got.list.some((o) => o.x.key === "approved" && o.value === true) && row.publish !== true) return { error: `${NOT_FOUND} This customer did not allow showing their review, so it can't be put on the website.` };
  return save(kind, k, row, Object.fromEntries(got.list.map((o) => [o.x.key, o.value])), ctx.dry);
}
/** The same value, also when a number typed as text ("90000789") comes back from the settings as a number. */
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null) || ((a ?? "") === "" && (b ?? "") === "") || (a != null && b != null && typeof a !== "object" && typeof b !== "object" && String(a) === String(b));
async function save(kind: string, k: Kind, row: Row, set: Record<string, unknown>, dry = false) {
  const old = Object.fromEntries(Object.keys(set).map((key) => [key, row[key] ?? null]));
  const changed = Object.keys(set).filter((key) => !same(set[key], old[key]));
  if (!changed.length) return { ok: true, already_there: true, note: "It is like that already, so nothing was changed." };
  const now = Object.fromEntries(changed.map((key) => [key, set[key]])), was = Object.fromEntries(changed.map((key) => [key, old[key]]));
  if (!dry) await write(kind, row, now);
  if (!dry) await after(kind, row.id, row, now);
  const did = kind === "website_text" ? "wa_admin_text_changed" : "wa_admin_record_changed";
  if (!dry) await auditChange(did, k.entity, row.id, was, now, null, { name: k.title(row).slice(0, 120), undo: { kind, id: row.id, was, now } });
  const next = { ...row, ...now } as Row, link = k.link?.(next);
  return { ok: true, kind, id: row.id, name: k.title(next), was: await named(k, row, changed), now: await named(k, next, changed), ...(link ? { link } : {}) };
}

export async function addRecord(input: Record<string, unknown>, ctx: RecordCtx = {}) {
  const kind = kindOf(input.kind);
  if (!kind) return findRecords(input);
  const k = KINDS[kind];
  if (!k.add || !k.table) return { error: `${NOT_FOUND} A new ${kind} can't be added from here.${k.note ? ` ${k.note}` : ""}` };
  const got = await read(k, (Array.isArray(input.fields) ? input.fields : []) as Given);
  if ("error" in got) return got;
  const v = Object.fromEntries(got.list.map((o) => [o.x.key, o.value])), missing = k.add.needs.filter((n) => v[n] == null || v[n] === "");
  if (missing.length) return { error: `Nothing was added yet: still needed: ${missing.map((n) => listFields({ ...k, fields: k.fields.filter((x) => x.key === n) })[0]).join(", ")}. A name in the other language you may translate; ask for the rest.` };
  const no = theirs(got.list, ctx.said);
  if (no) return no;
  if (kind === "customer") { const [same] = await db.select().from(contacts).where(eq(contacts.phone, String(v.phone))); if (same) return { error: `Nothing was added: this number is already the customer "${same.name}" (id ${same.id}).` }; }
  if (ctx.dry) return { ok: true, simulated: true, added: kind, name: k.title({ id: 0, ...v }), ...await named(k, { id: 0, ...v }, Object.keys(v)) };
  const [made] = await db.insert(k.table).values({ ...await k.add.start?.(v), ...v } as never).returning() as Row[];
  await after(kind, made.id, null, v);
  await audit("wa_admin_record_added", k.entity, made.id, { name: k.title(made).slice(0, 120), after: v, undo: { kind, id: made.id, added: true } });
  const hidden = k.fields.find((x) => ["public", "published"].includes(x.key) && made[x.key] === false), link = k.link?.(made);
  return { ok: true, added: kind, id: made.id, name: k.title(made), ...await named(k, made, Object.keys(v)), ...(hidden ? { note: `Not on the website yet: change ${hidden.key} to yes to show it. Say so and ask.` } : {}), ...(link ? { link } : {}) };
}

export async function removeRecord(input: Record<string, unknown>, ctx: RecordCtx = {}) {
  const kind = kindOf(input.kind);
  if (!kind) return findRecords(input);
  const k = KINDS[kind];
  if (k.remove !== true || !k.table) return { error: `${NOT_FOUND} ${k.remove}` };
  const row = (await rowsOf(kind)).find((x) => String(x.id) === String(input.id ?? ""));
  if (!row) return { error: `${NOT_FOUND} No ${kind} with id "${input.id}": find it with find_record first.` };
  if (input.admin_confirmed !== true) return { error: `Not deleted yet: tell the admin exactly what would be deleted ("${k.title(row)}") and ask. After a yes call this again with admin_confirmed true.` };
  if (ctx.dry) return { ok: true, simulated: true, deleted: kind, name: k.title(row) };
  try { await db.delete(k.table).where(eq(col(k, "id"), Number(row.id))); } catch { return { error: `${NOT_FOUND} Other records point to it, so it can't be deleted. Hide it instead.` }; }
  await after(kind, row.id, null, {});
  await audit("wa_admin_record_removed", k.entity, row.id, { name: k.title(row).slice(0, 120), undo: { kind, id: row.id, removed: row } });
  return { ok: true, deleted: kind, name: k.title(row), note: "It can be put back: the admin only has to say undo." };
}

type Undo = { kind: string; id: number | string; was?: Record<string, unknown>; now?: Record<string, unknown>; added?: true; removed?: Row };
/** Takes back the last of these changes from what the log kept. */
export async function undoRecord(u: Undo) {
  const k = KINDS[u.kind];
  if (!k) return { error: "That change can't be undone from here." };
  if (u.removed && k.table) {
    const cols = getTableColumns(k.table), back = Object.fromEntries(Object.entries(u.removed).filter(([key]) => cols[key]).map(([key, v]) => [key, cols[key].dataType === "date" && v ? new Date(String(v)) : v]));
    await db.insert(k.table).values(back as never).onConflictDoNothing();
    await after(u.kind, u.id, null, back);
    await audit("wa_admin_record_added", k.entity, u.id, { name: k.title(u.removed).slice(0, 120), text: "undo", undo: { kind: u.kind, id: u.id, added: true } });
    return { ok: true, undone: "deleted before, now back", name: k.title(u.removed) };
  }
  const row = (await rowsOf(u.kind)).find((x) => String(x.id) === String(u.id));
  if (!row) return { error: "Nothing was undone: it no longer exists." };
  if (u.added && k.table) {
    try { await db.delete(k.table).where(eq(col(k, "id"), Number(u.id))); } catch { return { error: "Nothing was undone: other records already point to it." }; }
    await after(u.kind, u.id, null, {});
    await audit("wa_admin_record_removed", k.entity, u.id, { name: k.title(row).slice(0, 120), text: "undo", undo: { kind: u.kind, id: u.id, removed: row } });
    return { ok: true, undone: "added before, now removed", name: k.title(row) };
  }
  if (!u.was || !u.now) return { error: "That change can't be undone from here." };
  if (!Object.keys(u.now).every((key) => same(row[key], u.now![key]))) return { error: `Nothing was undone: it was changed again since then. Tell the admin what it is now and ask what they want.`, now: await named(k, row, Object.keys(u.now)) };
  return save(u.kind, k, row, u.was);
}

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required });
const PAIRS = { type: "array", items: obj({ field: { type: "string" }, value: { type: "string", description: "the admin's own words or number; \"\" to empty it" } }, ["field", "value"]) };
const KIND = { type: "string", enum: RECORD_KINDS };
export const RECORD_TOOLS = [
  { name: "find_record", description: "Look up anything of the company that is not a listing or a package, and see which fields of it can be changed: areas, projects and their unit types, website pages, services, customers, requests, reviews, vacancies, staff guide, automatic messages, expenses, market sources, settings (company details, invoice texts, booking and report settings), and website_text: any heading, button or sentence written on the website (search with the words that stand there now).",
    parameters: obj({ kind: KIND, search: { type: "string", description: "words of its name or text" }, id: { type: "string", description: "one record, with all its fields" } }, ["kind"]) },
  { name: "change_record", description: "Change any field of a record from find_record (kind and id from there; settings need no id). Customers and the website see it at once; it can be undone.", parameters: obj({ kind: KIND, id: { type: "string" }, changes: PAIRS }, ["kind", "changes"]) },
  { name: "add_record", description: "Add a new area, project, unit type, website page, service, customer, vacancy, staff guide article or expense, from what the admin wrote.", parameters: obj({ kind: KIND, fields: PAIRS }, ["kind", "fields"]) },
  { name: "remove_record", description: "Delete a record from find_record. Ask first; only after the admin's yes with admin_confirmed true.", parameters: obj({ kind: KIND, id: { type: "string" }, admin_confirmed: { type: "boolean" } }, ["kind", "id"]) },
];
export const RECORD_WRITES = ["change_record", "add_record", "remove_record"];
export const runRecordTool = (name: string, input: Record<string, unknown>, ctx: RecordCtx) => (name === "find_record" ? findRecords(input) : name === "change_record" ? changeRecord(input, ctx) : name === "add_record" ? addRecord(input, ctx) : removeRecord(input, ctx));
