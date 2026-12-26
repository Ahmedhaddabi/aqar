// The monthly report for a property's owner: how often its page was opened, who asked, viewings, offers, and what visitors said,
// without their names. Read on the CRM's property page, sent to the owner on WhatsApp from there, and shown in the owner's portal.
import { and, count, desc, eq, gte, isNotNull, lt, sum } from "drizzle-orm";

import { db } from "@/db";
import { activities, areas, offers, properties, propertyViews, requests, viewingFeedback, waMessages } from "@/db/schema";

import { listingName, listingPage } from "./listing-message";
import { currentMonth, monthRange } from "./performance";
import { feedbackLines } from "./viewing-feedback";

type Lang = "ar" | "en";
export async function ownerReport(propertyId: number, month = currentMonth()) {
  const [row] = await db.select({ p: properties, a: areas }).from(properties).leftJoin(areas, eq(properties.areaId, areas.id)).where(eq(properties.id, propertyId));
  if (!row || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const { from, to, fromDay, toDay } = monthRange(month), code = row.p.code;
  const [views, asked, chats, visits, offered, said] = await Promise.all([
    db.select({ n: sum(propertyViews.count) }).from(propertyViews).where(and(eq(propertyViews.propertyId, propertyId), gte(propertyViews.day, fromDay), lt(propertyViews.day, toDay))),
    db.select({ n: count() }).from(requests).where(and(eq(requests.interestPropertyId, propertyId), gte(requests.createdAt, from), lt(requests.createdAt, to))),
    // (People on WhatsApp who were sent this listing: each counted once.)
    db.selectDistinct({ id: waMessages.contactId, body: waMessages.body }).from(waMessages).where(and(eq(waMessages.direction, "out"), gte(waMessages.createdAt, from), lt(waMessages.createdAt, to), isNotNull(waMessages.contactId))),
    db.select({ result: activities.result, at: activities.dueAt }).from(activities).where(and(eq(activities.type, "viewing"), eq(activities.propertyId, propertyId), gte(activities.dueAt, from), lt(activities.dueAt, to))),
    db.select({ n: count() }).from(offers).where(and(eq(offers.propertyId, propertyId), gte(offers.createdAt, from), lt(offers.createdAt, to))),
    db.select().from(viewingFeedback).where(and(eq(viewingFeedback.propertyId, propertyId), isNotNull(viewingFeedback.answeredAt), gte(viewingFeedback.answeredAt, from), lt(viewingFeedback.answeredAt, to))).orderBy(desc(viewingFeedback.answeredAt)),
  ]);
  const now = new Date(), held = visits.filter((v) => v.result !== "cancelled" && v.result !== "no_show");
  return { property: row.p, area: row.a, month, views: Number(views[0]?.n ?? 0), enquiries: asked[0]?.n ?? 0,
    chats: new Set(chats.filter((m) => new RegExp(`/properties/${code}(?![\\w-])`).test(m.body)).map((m) => m.id)).size,
    viewings: held.filter((v) => v.at && v.at < now).length, coming: held.filter((v) => v.at && v.at >= now).length, offers: offered[0]?.n ?? 0, feedback: said };
}
export type OwnerReport = NonNullable<Awaited<ReturnType<typeof ownerReport>>>;

/** The report as a WhatsApp message to the owner. */
export function reportText(r: OwnerReport, lang: Lang): string {
  const ar = lang === "ar", name = listingName(r.property, r.area, lang), when = new Intl.DateTimeFormat(ar ? "ar-u-nu-latn" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${r.month}-15T00:00:00Z`));
  const liked = r.feedback.filter((f) => f.liked === "yes").length, rated = r.feedback.filter((f) => f.liked).length;
  const row = (icon: string, a: string, e: string, n: number) => `${icon} ${ar ? a : e}: ${n}`;
  return [ar ? `📊 تقرير ${when}\n${name} (${r.property.code})` : `📊 Report for ${when}\n${name} (${r.property.code})`,
    [row("👀", "مشاهدات الإعلان في الموقع", "Views on the website", r.views), row("💬", "عملاء أرسلنا لهم العقار على واتساب", "People we sent it to on WhatsApp", r.chats), row("📩", "طلبات من الموقع", "Requests from the website", r.enquiries),
      row("🗓️", "معاينات تمت", "Viewings held", r.viewings), ...(r.coming ? [row("⏳", "معاينات قادمة", "Viewings coming", r.coming)] : []), row("🤝", "عروض", "Offers", r.offers)].join("\n"),
    r.feedback.length ? [ar ? `📝 آراء من عاين العقار${rated ? ` (${liked} من ${rated} عجبهم)` : ""}` : `📝 What visitors said${rated ? ` (${liked} of ${rated} liked it)` : ""}`,
      ...r.feedback.map((f, i) => `${i + 1}. ${feedbackLines(f, lang).join(ar ? "، " : ", ")}`)].join("\n") : ar ? "📝 لا توجد ملاحظات من المعاينات هذا الشهر" : "📝 No notes from viewings this month",
    `🔗 ${listingPage(r.property.code, lang)}`].join("\n\n");
}
