import Link from "next/link";

import { AgentItem } from "@/admin/AgentItems";
import { change, StatTile } from "@/admin/charts";
import { areaNames, requestCounts, todayFor } from "@/admin/crm";
import { matchTitle, waitingMatches } from "@/admin/deals";
import { ago, money, whatsappLink } from "@/admin/format";
import { expiringSoon } from "@/admin/hr";
import { adminDict, adminLang } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { wantLine } from "@/admin/RequestLine";
import { last14 } from "@/admin/trends";
import { Empty, More, pick, Stats } from "@/admin/ui";
import { REQUEST_STATUSES } from "@/db/schema";
import { agentInbox } from "@/lib/agent";
import { canOpen, requireApp } from "@/lib/auth";
import { muscatTime } from "@/lib/viewings";

import { assignRequest } from "../crm-actions";
import { decideMatch, sendMatch } from "../deal-actions";

// These agent notes repeat what this page already lists (new requests and their matches).
const SHOWN_ABOVE = new Set(["late_reply", "review_matches", "no_match"]);

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ denied?: string; sent?: string }> }) {
  const user = await requireApp("crm");
  const lang = await adminLang(user.language);
  const T = adminDict(lang);
  const t = T.crm;
  const L = pick(lang);
  const { denied, sent } = await searchParams;
  const office = user.role !== "agent";
  const [today, counts, areas, matches, inbox, expiring, trend] = await Promise.all([
    todayFor(user), requestCounts(user), areaNames(lang), waitingMatches(user), office ? agentInbox("new") : Promise.resolve([]),
    // Office staff get a pointer to the ERP when staff documents or company renewals end within 30 days.
    office ? expiringSoon(30) : Promise.resolve([]), office ? last14(canOpen(user, "erp")) : Promise.resolve(null),
  ]);
  const notes = inbox.filter((s) => !SHOWN_ABOVE.has(s.kind));
  // One suggestion per customer here; the matcher page has them all.
  const best = matches.filter((m, i) => matches.findIndex((x) => x.request.id === m.request.id) === i).slice(0, 3);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Muscat" }).format(new Date()));
  const hello = hour < 12 ? L("صباح الخير", "Good morning") : hour < 18 ? L("مساء الخير", "Good afternoon") : L("مساء الخير", "Good evening");
  const date = new Intl.DateTimeFormat(lang === "ar" ? "ar-OM-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Muscat" }).format(new Date());
  const waiting = today.latest.length + best.length + Math.min(notes.length, 3);
  const most = Math.max(1, ...REQUEST_STATUSES.map((s) => counts.stage[s]));
  const C = T.charts;
  return (
    <>
      <section className="a-band">
        <div className="a-bandrow">
          <div>
            <span className="a-chip">{date}</span>
            <h1>{hello}{L("، ", ", ")}{user.name.split(" ")[0]}</h1>
            <p>{today.newWaiting
              ? L(`طلبات جديدة تنتظر ردك: ${today.newWaiting}${today.overdue ? `، منها متأخرة: ${today.overdue}` : ""}.`, `New requests waiting for a reply: ${today.newWaiting}${today.overdue ? `, ${today.overdue} of them late` : ""}.`)
              : L("لا توجد طلبات جديدة تنتظر الرد.", "No new requests are waiting for a reply.")}</p>
            {expiring.length > 0 && <Link className="a-chip" href="/admin/erp">{T.today.expiring}: {expiring.length}</Link>}
          </div>
        </div>
      </section>
      {denied && <p className="a-alert">{T.today.denied}</p>}
      {sent && <p className="a-ok" role="status">{L("أُرسل العقار للعميل.", "The property was sent to the customer.")}</p>}
      <Stats items={[
        { label: L("طلبات جديدة", "New requests"), value: today.newWaiting, href: "/admin/requests?tab=new", tone: today.newWaiting ? "alert" : undefined },
        { label: t.overdue, value: today.overdue, href: "/admin/requests?tab=new", tone: today.overdue ? "danger" : undefined },
        { label: L("مستحق اليوم", "Due today"), value: today.due.length, href: "/admin/calendar" },
        office ? { label: L("من الوكلاء", "From agents"), value: matches.length + notes.length, href: "/admin/agents" }
          : { label: T.match.toReview, value: matches.length, href: "/admin/requests?tab=mine" },
      ]} />
      <div className="a-g21">
        <section className="a-panel">
          <div className="a-panel-head"><h2>{L("التالي", "Up next")}</h2>{waiting > 0 && <span className="a-muted">{L("كل إجراء بضغطة واحدة", "Each action is one tap")}</span>}</div>
          {waiting === 0 ? <Empty icon="checkc">{L("لا شيء ينتظرك الآن.", "Nothing is waiting for you right now.")}</Empty> : (
            <ul className="a-next">
              {today.latest.map((r) => {
                const wa = whatsappLink(r.phone);
                const late = Date.now() - new Date(r.createdAt).getTime() > today.hours * 3_600_000;
                return (
                  <li key={`r${r.id}`}>
                    <span className="a-ico"><Ic name="inbox" /></span>
                    <div className="a-grow"><b><Link href={`/admin/requests/${r.id}`}><bdi>{r.customer}</bdi></Link>{late && <> <span className="a-state bad">{t.overdue}</span></>}</b>
                      <span>{[wantLine(r, t, lang, areas), ago(r.createdAt, lang)].filter(Boolean).join(" · ")}</span></div>
                    <div className="a-quick">
                      {wa && <a className="a-btn small primary" href={wa} target="_blank" rel="noreferrer">{t.whatsapp}</a>}
                      {!r.assignedTo && <form action={assignRequest}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="me" /><button className="a-btn small">{t.takeIt}</button></form>}
                      <Link className="a-btn small" href={`/admin/requests?tab=new&id=${r.id}`}>{L("فتح", "Open")}</Link>
                    </div>
                  </li>
                );
              })}
              {best.map((m) => (
                <li key={`m${m.match.id}`}>
                  <span className="a-ico"><Ic name="match" /></span>
                  <div className="a-grow"><b><Link href={`/admin/requests/${m.request.id}#suggestions`}>{L("مطابقة", "Match")} {m.match.score}: {matchTitle(m, lang)}</Link></b>
                    <span>{[`${L("لطلب", "For")} ${m.customer}`, m.area && (lang === "ar" ? m.area.nameAr : m.area.nameEn), money(m.match.price, lang)].filter(Boolean).join(" · ")}</span></div>
                  <div className="a-quick">
                    <form action={sendMatch}><input type="hidden" name="id" value={m.match.id} /><input type="hidden" name="back" value="/admin?sent=1" /><button className="a-btn small primary">{L("اعتماد وإرسال", "Approve & send")}</button></form>
                    <form action={decideMatch}><input type="hidden" name="id" value={m.match.id} /><input type="hidden" name="decision" value="rejected" /><button className="a-btn small">{T.match.reject}</button></form>
                  </div>
                </li>
              ))}
              {notes.slice(0, 3).map((s) => <AgentItem key={`s${s.id}`} s={s} T={T} lang={lang} open short />)}
            </ul>
          )}
        </section>
        <div>
          <section className="a-panel">
            <div className="a-panel-head"><h2>{L("خط المبيعات", "Pipeline")}</h2><More href="/admin/requests?view=board">{L("اللوحة", "Board")}</More></div>
            {REQUEST_STATUSES.map((s) => (
              <div className="a-barrow" key={s}><span>{t.statuses[s]}</span><span className="t"><i style={{ width: `${Math.round((counts.stage[s] / most) * 100)}%` }} /></span><span className="n">{counts.stage[s]}</span></div>
            ))}
          </section>
          <section className="a-panel" id="due">
            <div className="a-panel-head"><h2>{L("جدول اليوم", "Today")}</h2><More href="/admin/calendar">{T.nav.calendar}</More></div>
            {today.due.length === 0 ? <Empty icon="cal">{L("لا شيء مجدول. المتابعات تظهر هنا في يومها.", "Nothing scheduled. Follow-ups show here on their day.")}</Empty> : (
              <ul className="a-list">
                {today.due.map(({ activity: a, requestId, customer }) => {
                  const old = a.dueAt && Date.now() - new Date(a.dueAt).getTime() > 86_400_000;
                  return (
                    <li key={a.id} className={a.dueAt && new Date(a.dueAt) < new Date() ? "late" : ""}>
                      <Link href={requestId ? `/admin/requests/${requestId}` : `/admin/customers/${a.contactId}`}><strong>{t.activityTypes[a.type]}</strong> · <bdi>{customer}</bdi></Link>
                      <span className="a-muted"><bdi className="a-num">{old ? ago(a.dueAt!, lang) : a.dueAt && muscatTime(a.dueAt)}</bdi>{a.body ? <> · <bdi>{a.body.slice(0, 80)}</bdi></> : ""}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
      {trend && (
        <section>
          <h2>{C.last14}</h2>
          <div className="viz-stats">
            <StatTile lang={lang} label={C.newRequests} value={String(trend.created.total)} values={trend.created.values}
              delta={change(trend.created.total, trend.created.before)} deltaLabel={C.vsBefore} href="/admin/reports" />
            <StatTile lang={lang} label={C.won} value={String(trend.won.total)} values={trend.won.values}
              delta={change(trend.won.total, trend.won.before)} deltaLabel={C.vsBefore} href="/admin/requests?tab=closed" />
            <StatTile lang={lang} label={C.waIn} value={String(trend.wa.total)} values={trend.wa.values}
              delta={change(trend.wa.total, trend.wa.before)} deltaLabel={C.vsBefore} href="/admin/whatsapp" />
            {trend.income && <StatTile lang={lang} label={C.income14} value={money(trend.income.total, lang)} values={trend.income.values}
              delta={change(trend.income.total, trend.income.before)} deltaLabel={C.vsBefore} href="/admin/finance" />}
          </div>
        </section>
      )}
    </>
  );
}
