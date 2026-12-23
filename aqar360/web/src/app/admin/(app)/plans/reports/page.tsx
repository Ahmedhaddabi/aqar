import Link from "next/link";

import { money } from "@/admin/format";
import { adminLang } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { CopyLink } from "@/admin/MediaForms";
import { planText } from "@/admin/plan-text";
import { ReportCard } from "@/admin/ReportCard";
import { Empty, Head, pick } from "@/admin/ui";
import { sendReportAction } from "@/app/admin/plan-actions";
import { requireApp } from "@/lib/auth";
import { planLink } from "@/lib/doc-link";
import { countsFor, orderMoney } from "@/lib/plan-orders";
import { listReports } from "@/lib/plan-proposals";
import { internalPlans } from "@/lib/plans";

/** Campaign reports: the platforms' numbers in AQAR's design, exactly as the owner sees them, with our spend kept apart. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ id?: string; saved?: string; sent?: string; error?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const t = planText(lang), L = pick(lang);
  const q = await searchParams;
  const [rows, { channels }] = await Promise.all([listReports(), internalPlans()]);
  const picked = Number(q.id) || null;
  const open = rows.find((x) => x.r.id === picked) ?? rows[0];
  const add = <Link className="a-btn primary" href="/admin/plans/reports/new"><Ic name="plus" size={16} />{L("إضافة تقرير", "Add report")}</Link>;
  const day = (d: string) => d.split("-").reverse().join("/");
  const at = (d: string, add = 0) => new Date(new Date(`${d}T00:00:00+04:00`).getTime() + add * 86_400_000);
  const [counts, spend] = open ? await Promise.all([countsFor(open.o, at(open.r.fromDate), at(open.r.toDate, 1)), orderMoney(open.o)]) : [null, null];
  const asked = open?.r.channels.reduce((n, c) => n + (c.messages ?? 0), 0) ?? 0;
  const theirs = open?.o.language ?? "ar";
  return (
    <>
      <Head title={L("تقارير الحملات", "Campaign reports")} sub={L("نتائج المنصات بتصميم عقار، جاهزة للإرسال للمالك.", "Platform results in Aqar's design, ready to send to the owner.")}>{add}</Head>
      {q.saved && <p className="a-ok" role="status">{L("حُفظ التقرير.", "The report is saved.")}</p>}
      {q.sent && <p className={q.sent === "1" ? "a-ok" : "a-alert"} role="status">{q.sent === "1" ? L("ظهر التقرير في صفحة المالك وأُرسلت له رسالة.", "The report is on the owner's page and a message was sent.")
        : L("ظهر التقرير في صفحة المالك، لكن لم نستطع إرسال رسالة له. انسخ الرابط وأرسله بنفسك.", "The report is on the owner's page, but no message could be sent. Copy the link and send it yourself.")}</p>}
      {!open ? <section className="a-panel"><Empty icon="chart">{L("لا توجد تقارير بعد. أضف تقريرا لأي حملة بدأت.", "No reports yet. Add one for any campaign that has started.")}</Empty></section> : (
        <div className={`a-splitview${picked ? " picked" : ""}`}>
          <section className="a-panel flush"><div className="a-ilist">{rows.map(({ r, o, name, code }) => (
            <Link key={r.id} href={`/admin/plans/reports?id=${r.id}`} aria-current={r.id === open.r.id ? "true" : undefined} scroll={false}><span className="a-av" aria-hidden="true"><Ic name="chart" size={16} /></span>
              <b><bdi>{name}</bdi></b><span className={`a-state ${r.published ? "on" : "off"}`}>{r.published ? L("أُرسل", "Sent") : L("لم يُرسل", "Not sent")}</span>
              <span className="sub"><bdi>{[o.number, code].filter(Boolean).join(" · ")}</bdi> <bdi dir="ltr">{day(r.fromDate)} – {day(r.toDate)}</bdi></span></Link>))}</div></section>
          <div className="a-stack">
            <Link className="a-btn small a-onlysm" href="/admin/plans/reports" style={{ justifySelf: "start" }}><Ic name="back" size={14} className="a-flip" /> {L("القائمة", "Back to list")}</Link>
            <div className="a-quick">
              {!open.r.published && <form action={sendReportAction}><input type="hidden" name="id" value={open.r.id} /><button className="a-btn primary"><Ic name="send" size={16} />{L("إرسال للمالك", "Send to the owner")}</button></form>}
              {open.r.published && <CopyLink url={planLink(open.o.id)} label={L("نسخ الرابط", "Copy link")} done={L("تم النسخ", "Copied")} />}
              <Link className="a-btn" href={`/admin/plans/reports/new?edit=${open.r.id}`}><Ic name="pen" size={16} />{L("تعديل", "Edit")}</Link>
              {open.o.propertyId && <Link className="a-btn" href={`/admin/plans/proposal?about=p${open.o.propertyId}`}><Ic name="ads" size={16} />{L("عرض جديد بهذا التقرير", "New proposal with this report")}</Link>}
            </div>
            <ReportCard lang={theirs} data={{ number: open.o.number, title: [open.code, (open.o.snapshot as { name?: string }).name, planText(theirs)[open.o.purpose]].filter(Boolean).join(" · "), from: open.r.fromDate, to: open.r.toDate, note: open.r.note, counts,
              rows: open.r.channels.map((c) => { const ch = channels.find((x) => x.key === c.key); return { ...c, name: ch ? (theirs === "ar" ? ch.nameAr : ch.nameEn) : c.key }; }) }} />
            <details className="a-panel"><summary><h2>{L("للفريق فقط", "Team only")}</h2></summary>
              <dl className="a-kv"><div><dt>{t.customer}</dt><dd><Link href={`/admin/customers/${open.o.contactId}`}><bdi>{open.name}</bdi></Link></dd></div>
                <div><dt>{L("المصروف على الحملة حتى الآن", "Spent on the campaign so far")}</dt><dd>{money(spend!.cost, lang)}</dd></div>
                {asked > 0 && spend!.cost > 0 && <div><dt>{L("تكلفة الاستفسار", "Cost per enquiry")}</dt><dd>{money(spend!.cost / asked, lang)}</dd></div>}</dl>
              <p className="a-muted">{L("المصروف لا يظهر في تقرير المالك.", "Spend is never in the owner's report.")}</p></details>
          </div>
        </div>
      )}
    </>
  );
}
