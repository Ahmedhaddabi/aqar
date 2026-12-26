// Before a visit the team calls to confirm it, two hours ahead (client brief V5). We have no automatic calls, so the admins get the list on WhatsApp and
// in the CRM's bell: each visit once, early enough for the call.
import { and, asc, eq, gt, isNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { activities, areas, contacts, properties, settings } from "@/db/schema";

import { listingName } from "./listing-message";
import { notify } from "./notify";

const HOUR = 3_600_000;
/** The next check that is sure to come (the daily jobs of vercel.json: 09:00 and 23:00 in Muscat); WhatsApp messages in between check too. */
const nextCheck = (now: Date) => { const h = [5, 19, 29].find((x) => x > now.getUTCHours() + now.getUTCMinutes() / 60)!; return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h, 10)); };
const at = (d: Date, now: Date) => {
  const day = (x: Date) => Math.floor((x.getTime() + 4 * HOUR) / (24 * HOUR)), f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ar-OM-u-nu-latn", { timeZone: "Asia/Muscat", ...o }).format(d);
  return `${day(d) === day(now) ? "اليوم" : day(d) === day(now) + 1 ? "بكرة" : f({ weekday: "long" })} ${f({ hour: "numeric", minute: "2-digit", hour12: true })}`;
};

/** Tells the admins of every visit whose call falls before the next check. Returns how many. */
export async function remindCalls(now = new Date(), send?: (text: string) => Promise<unknown>): Promise<number> {
  const rows = await db.select({ a: activities, c: contacts, p: properties, area: areas }).from(activities).innerJoin(contacts, eq(activities.contactId, contacts.id))
    .leftJoin(properties, eq(activities.propertyId, properties.id)).leftJoin(areas, eq(properties.areaId, areas.id))
    .where(and(eq(activities.type, "viewing"), eq(activities.done, false), isNull(activities.result), gt(activities.dueAt, now), lte(activities.dueAt, new Date(nextCheck(now).getTime() + 2 * HOUR))))
    .orderBy(asc(activities.dueAt)).limit(30);
  const lines: string[] = [];
  for (const { a, c, p, area } of rows) {
    // Marked first, in one statement: two checks at the same moment tell once. A visit that is moved is told again.
    const key = `${a.id}:${a.dueAt!.getTime()}`;
    const mine = await db.execute(sql`insert into ${settings} (key, value) values ('viewingCallsTold', jsonb_build_object(${key}::text, true))
      on conflict (key) do update set value = ${settings.value} || excluded.value where not jsonb_exists(${settings.value}, ${key}) returning key`);
    if (!mine.length) continue;
    const call = new Date(a.dueAt!.getTime() - 2 * HOUR);
    lines.push(`• ${at(a.dueAt!, now)}: ${p ? `${listingName(p, area, "ar")} ${p.code}` : "معاينة"}، ${c.name} ${c.phone ?? ""}\n  ${call > now ? `الاتصال ${at(call, now)}` : "الاتصال الآن"}`);
    await notify({ app: "crm", userIds: [a.userId] }, { kind: "viewing_call", title: `📞 ${p?.code ?? ""} · ${c.name}: ${call > now ? `الاتصال ${at(call, now)}` : "الاتصال الآن"} · Call to confirm the viewing`, href: "/admin/calendar", key: `viewing_call:${key}` });
  }
  if (!lines.length) return 0;
  const text = `📞 معاينات تحتاج اتصال تأكيد قبل الموعد بساعتين\n${lines.join("\n")}`;
  if (send) await send(text); else { const { tellAdminText } = await import("./wa-agent"); await tellAdminText(text).catch(() => null); }
  return lines.length;
}
