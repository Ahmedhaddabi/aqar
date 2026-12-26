import { and, asc, eq, gte, inArray, lt, notInArray, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import Link from "next/link";

import { adminDict, adminLang, fill } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { Head } from "@/admin/ui";
import { db } from "@/db";
import { activities, contacts, properties, requests, serviceJobs, users } from "@/db/schema";
import { asActor } from "@/lib/actor";
import { audit, canOpen, requireApp } from "@/lib/auth";
import { calendarKey, calendarUrl } from "@/lib/ics";
import { muscatDay, muscatTime } from "@/lib/viewings";

const DAY = 86_400_000;
const OFFSET = 4 * 3_600_000;

/** Move or cancel a viewing from the calendar; the customer is told on WhatsApp (same as the admin's WhatsApp control chat). */
async function changeViewing(form: FormData) {
  "use server";
  const user = await requireApp("crm");
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;
  // Agents change only their own viewings; managers and admins any.
  if (user.role === "agent") {
    const [a] = await db.select({ userId: activities.userId }).from(activities).where(eq(activities.id, id));
    if (a?.userId !== user.id) return;
  }
  const { runAdminTool } = await import("@/lib/wa-admin");
  const cancel = form.get("cancel") === "1";
  // Logged once, under the staff member who did it (the tool writes the old and the new time).
  const out = await asActor({ via: "admin", name: user.name, said: "", userId: user.id }, () => runAdminTool(cancel ? "cancel_viewing" : "move_viewing", { viewing_id: id, new_time: String(form.get("at") ?? "").replace("T", " ") })) as { ok?: boolean; error?: string; customer_note?: string };
  revalidatePath("/admin/calendar");
  const n = out.customer_note ?? "";
  const note = n.startsWith("customer told") ? "told" : n.includes("24 hours") ? "window" : n.startsWith("no phone") ? "nophone" : n ? "failed" : "";
  redirect(`/admin/calendar?week=${String(form.get("week") ?? "")}&changed=${out.ok ? (cancel ? "cancelled" : "moved") : "error"}${note ? `&note=${note}` : ""}`);
}

async function newCalendarLink() {
  "use server";
  const user = await requireApp("crm");
  await calendarKey(user.id, true);
  await audit("calendar_link_renewed", "user", user.id, {}, user.id);
  revalidatePath("/admin/calendar");
}

type Item = { id: string; at: Date; kind: "viewing" | "follow_up" | "job"; title: string; sub: string; href: string; agent: string | null;
  online: boolean; done: boolean; result: string | null };

/**
 * The team's week: viewings, follow-ups and scheduled service jobs, Sunday to Saturday in Muscat time. Agents see their
 * own; managers and admins see everyone or pick one person.
 */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ week?: string; agent?: string; changed?: string; note?: string }> }) {
  const user = await requireApp("crm");
  const lang = await adminLang(user.language);
  const T = adminDict(lang);
  const t = T.cal;
  const q = await searchParams;
  const base = /^\d{4}-\d{2}-\d{2}$/.test(q.week ?? "") ? new Date(`${q.week}T00:00:00Z`) : new Date(`${muscatDay(new Date())}T00:00:00Z`);
  const sunday = new Date(base.getTime() - base.getUTCDay() * DAY);
  const from = new Date(sunday.getTime() - OFFSET);
  const to = new Date(from.getTime() + 7 * DAY);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const manager = user.role !== "agent";
  const agentId = manager ? Number(q.agent) || null : user.id;

  const staff = manager ? await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.active, true)).orderBy(asc(users.name)) : [];
  const mine = (col: typeof activities.userId | typeof serviceJobs.assignedTo) => (agentId ? eq(col, agentId) : undefined);
  const [acts, jobs] = await Promise.all([
    db.select({ a: activities, r: requests, c: contacts, p: properties, u: users }).from(activities)
      .innerJoin(contacts, eq(activities.contactId, contacts.id)).leftJoin(requests, eq(activities.requestId, requests.id))
      .leftJoin(properties, eq(activities.propertyId, properties.id)).leftJoin(users, eq(activities.userId, users.id))
      .where(and(inArray(activities.type, ["viewing", "follow_up"]), gte(activities.dueAt, from), lt(activities.dueAt, to),
        agentId ? or(mine(activities.userId), eq(requests.assignedTo, agentId)) : undefined))
      .orderBy(asc(activities.dueAt)),
    canOpen(user, "erp") || !manager
      ? db.select({ j: serviceJobs, u: users }).from(serviceJobs).leftJoin(users, eq(serviceJobs.assignedTo, users.id))
        .where(and(gte(serviceJobs.scheduledAt, from), lt(serviceJobs.scheduledAt, to), notInArray(serviceJobs.status, ["cancelled"]), mine(serviceJobs.assignedTo)))
      : Promise.resolve([]),
  ]);
  const items: Item[] = [
    ...acts.map(({ a, r, c, p, u }) => ({ id: `a${a.id}`, at: a.dueAt!, kind: a.type as "viewing" | "follow_up", title: c.name,
      sub: [p?.code, r?.number, a.type === "follow_up" ? a.body.slice(0, 60) : ""].filter(Boolean).join(" · "),
      href: r ? `/admin/requests/${r.id}` : `/admin/customers/${c.id}`, agent: u?.name ?? null, online: a.source === "online", done: a.done, result: a.result })),
    ...jobs.map(({ j, u }) => ({ id: `j${j.id}`, at: j.scheduledAt!, kind: "job" as const, title: j.title, sub: j.number, href: `/admin/jobs/${j.id}`,
      agent: u?.name ?? null, online: false, done: j.status === "completed", result: null })),
  ].sort((x, y) => x.at.getTime() - y.at.getTime());

  const today = muscatDay(new Date());
  const feed = calendarUrl(await calendarKey(user.id));
  const days = Array.from({ length: 7 }, (_, i) => iso(new Date(sunday.getTime() + i * DAY)));
  const label = (day: string) => new Intl.DateTimeFormat(lang === "ar" ? "ar-OM-u-nu-latn" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(`${day}T00:00:00Z`));
  const link = (week: Date) => `/admin/calendar?week=${iso(week)}${manager && agentId ? `&agent=${agentId}` : ""}`;
  const counts = { viewing: items.filter((i) => i.kind === "viewing" && !i.done).length, online: items.filter((i) => i.online && !i.done).length };
  return (
    <>
      <Head title={t.title} sub={t.intro} />
      <div className="a-toolbar">
        <div className="a-inline">
          <Link className="a-btn small" href={link(new Date(sunday.getTime() - 7 * DAY))}><Ic name="back" size={14} className="a-flip" />{t.prev}</Link>
          <Link className="a-btn small" href={`/admin/calendar${manager && agentId ? `?agent=${agentId}` : ""}`}>{t.thisWeek}</Link>
          <Link className="a-btn small" href={link(new Date(sunday.getTime() + 7 * DAY))}>{t.next}<Ic name="arrow" size={14} className="a-flip" /></Link>
          <span className="a-muted">{fill(t.summary, counts)}</span>
        </div>
        {manager && (
          <form className="a-inline" action="/admin/calendar">
            <input type="hidden" name="week" value={iso(sunday)} />
            <select name="agent" defaultValue={agentId ?? ""} aria-label={t.who}>
              <option value="">{t.everyone}</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button className="a-btn small">{t.show}</button>
          </form>
        )}
      </div>
      {q.changed && <p className={q.changed === "error" ? "a-alert" : "a-ok"}>{q.changed === "error" ? t.changeFailed : q.changed === "moved" ? t.moved : t.cancelledMsg}{q.note && t.notes[q.note] ? ` · ${t.notes[q.note]}` : ""}</p>}
      <div className="a-cal">
        {days.map((day) => {
          const list = items.filter((i) => muscatDay(i.at) === day);
          return (
            <section key={day} className={`a-cal-day${day === today ? " today" : ""}`} aria-label={label(day)}>
              <h2>{label(day)}</h2>
              {list.length === 0 ? <p className="a-muted">—</p> : list.map((i) => (
                <div key={i.id} className="a-cal-wrap">
                <Link href={i.href} className={`a-cal-item k-${i.kind}${i.done ? " done" : ""}`}>
                  <span className="a-cal-time" dir="ltr">{muscatTime(i.at)}</span>
                  <strong dir="auto">{t.kinds[i.kind]} · {i.title}</strong>
                  {i.sub && <span className="a-muted" dir="auto">{i.sub}</span>}
                  <span className="a-muted">{[i.agent ?? t.unassigned, i.online ? t.online : "",
                    i.result === "cancelled" ? T.match.cancelled : i.result ? T.match.results[i.result] ?? i.result : ""].filter(Boolean).join(" · ")}</span>
                </Link>
                {i.kind === "viewing" && !i.done && i.at.getTime() > Date.now() && (
                  <details className="a-cal-edit">
                    <summary>{t.change}</summary>
                    <form action={changeViewing} className="a-cal-move">
                      <input type="hidden" name="id" value={i.id.slice(1)} />
                      <input type="hidden" name="week" value={iso(sunday)} />
                      <input type="datetime-local" lang="en" name="at" required step={900} aria-label={t.newTime}
                        defaultValue={`${muscatDay(i.at)}T${muscatTime(i.at)}`} />
                      <button className="a-btn small primary">{t.move}</button>
                    </form>
                    <form action={changeViewing}>
                      <input type="hidden" name="id" value={i.id.slice(1)} />
                      <input type="hidden" name="week" value={iso(sunday)} />
                      <input type="hidden" name="cancel" value="1" />
                      <button className="a-btn small a-error">{t.cancelViewing}</button>
                    </form>
                    <small className="a-muted">{t.changeHelp}</small>
                  </details>
                )}
                </div>
              ))}
            </section>
          );
        })}
      </div>
      <details className="a-panel a-fold">
        <summary><Ic name="phone" size={16} />{t.subscribeTitle}</summary>
        <p className="a-muted">{t.subscribeIntro}</p>
        <code className="a-code" dir="ltr">{feed}</code>
        <div className="a-inline" style={{ marginTop: 8 }}>
          <a className="a-btn small primary" href={feed.replace(/^https?:/, "webcal:")}>{t.subscribeOpen}</a>
          <form action={newCalendarLink}><button className="a-btn small">{t.subscribeRenew}</button></form>
        </div>
        <p className="a-muted"><small>{t.subscribeHelp}</small></p>
      </details>
    </>
  );
}
