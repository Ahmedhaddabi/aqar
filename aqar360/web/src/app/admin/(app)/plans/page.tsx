import Link from "next/link";
import { redirect } from "next/navigation";

import { exact as money } from "@/admin/format";
import { adminLang } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { planText } from "@/admin/plan-text";
import { Empty, Head, More, pick, Stats } from "@/admin/ui";
import { taskAction } from "@/app/admin/plan-actions";
import type { OrderStage } from "@/db/schema";
import { requireApp } from "@/lib/auth";
import { planLink } from "@/lib/doc-link";
import { fittingCustomers, listOrders, orderMoney, orderPage, ordersOverview, STAGE_NAMES } from "@/lib/plan-orders";
import { internalPlans } from "@/lib/plans";

const TONE: Record<OrderStage, string> = { new: "warn", awaiting_payment: "warn", details: "warn", review: "warn", matching: "on", production: "on", live: "on", paused: "off", done: "off", cancelled: "off" };
const MOVED: Record<string, string> = { plans: "/admin/plans/packages", prices: "/admin/plans/packages?tab=prices", terms: "/admin/plans/packages?tab=terms", history: "/admin/plans/packages?tab=history", channels: "/admin/plans/platforms" };

/** Campaigns: every owner's order beside its list, with platforms, fitting customers and steps. Everything else is on the order's own page. */
export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ tab?: string; id?: string; show?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const q = await searchParams;
  if (q.tab && MOVED[q.tab]) redirect(MOVED[q.tab]); // old links from messages and bookmarks
  const lang = await adminLang(user.language);
  const t = planText(lang), L = pick(lang);
  const [all, sum, { plans }] = await Promise.all([listOrders({ campaigns: true, limit: 200 }), ordersOverview(), internalPlans()]);
  const closed = (s: OrderStage) => s === "done" || s === "cancelled";
  const show = q.show === "closed" ? "closed" : "open";
  const picked = Number(q.id) || null;
  const rows = all.filter(({ o }) => closed(o.stage) === (show === "closed"));
  const openId = picked ?? rows[0]?.o.id ?? null;
  const data = openId ? await orderPage(openId) : null;
  const url = (id?: number) => `/admin/plans?show=${show}${id ? `&id=${id}` : ""}`;
  const place = (o: (typeof all)[number]["o"]) => (o.brief as { location_name?: string }).location_name ?? "";
  const planName = (o: (typeof all)[number]["o"]) => { const p = plans.find((x) => x.key === o.planKey); return p ? (lang === "ar" ? p.nameAr : p.nameEn) : o.planKey; };
  const line = (o: (typeof all)[number]["o"]) => [t[o.purpose], planName(o), `${o.days} ${L("يوما", "days")}`].join(" · ");
  return (
    <>
      <Head title={L("الحملات", "Campaigns")} sub={L("حملات كل عقار، القنوات، التكلفة الفعلية والإغلاق.", "Each property's campaign, channels, actual cost and closing.")}>
        <a className="a-btn" href="/admin/export/plan-orders" download><Ic name="down" size={16} />{L("تصدير", "Export")}</a>
        <Link className="a-btn primary" href="/admin/plans/proposal"><Ic name="plus" size={16} />{L("عرض جديد", "New proposal")}</Link>
      </Head>
      <Stats items={[
        { label: L("المصروف على الحملات", "Spent on campaigns"), value: money(sum.cost, lang) }, { label: L("حملات تعمل", "Running now"), value: sum.live },
        { label: t.inMatch, value: sum.matching }, { label: t.paidOrders, value: sum.paid }, { label: t.income, value: money(sum.income, lang) },
      ]} />
      <div className="a-toolbar"><nav className="a-tabs">{(["open", "closed"] as const).map((k) => (
        <Link key={k} href={`/admin/plans?show=${k}`} aria-current={k === show ? "page" : undefined}>{k === "open" ? L("الجارية", "Open") : L("المنتهية", "Finished")} <span className="n">{all.filter(({ o }) => closed(o.stage) === (k === "closed")).length}</span></Link>))}</nav></div>
      {!rows.length && !data ? <section className="a-panel"><Empty icon="ads">{t.noOrders} {t.payReady}</Empty></section> : (
        <div className={`a-splitview${picked ? " picked" : ""}`}>
          <section className="a-panel flush">{!rows.length ? <Empty icon="ads">{t.noOrders}</Empty> : <div className="a-ilist">{rows.map(({ o, name, code }) => (
            <Link key={o.id} href={url(o.id)} aria-current={o.id === openId ? "true" : undefined} scroll={false}>
              <span className="a-av" aria-hidden="true"><Ic name="ads" size={16} /></span><b><bdi>{name}</bdi></b><span className={`a-state ${TONE[o.stage]}`}>{STAGE_NAMES[o.stage][lang]}</span>
              <span className="sub"><bdi>{[o.number, code ?? place(o)].filter(Boolean).join(" · ")}</bdi> {line(o)}</span></Link>))}</div>}</section>
          <section className="a-panel">{data ? <Detail /> : <Empty icon="ads">{t.noOrders}</Empty>}</section>
        </div>
      )}
    </>
  );

  async function Detail() {
    const { order: o, contact, tasks, property, invoice } = data!;
    const [m, fits] = await Promise.all([orderMoney(o), o.propertyId && !closed(o.stage) ? fittingCustomers(o.propertyId) : []]);
    const channels = tasks.filter((k) => k.kind === "start" || k.kind === "stop");
    const steps = tasks.filter((k) => k.kind === "produce");
    // One line per platform: what is running, and what still has to be stopped.
    const byKey = [...new Set(channels.map((k) => k.channelKey))].map((key) => ({ key, start: channels.find((k) => k.channelKey === key && k.kind === "start"), stop: channels.find((k) => k.channelKey === key && k.kind === "stop") }));
    const tick = (id: number, label: string, ref: string | null) => (
      <form action={taskAction} className="a-inline"><input type="hidden" name="id" value={o.id} /><input type="hidden" name="task" value={id} /><input type="hidden" name="done" value="1" />
        <input name="ref" defaultValue={ref ?? ""} placeholder={t.ref} aria-label={t.ref} dir="ltr" style={{ width: 120 }} /><button className="a-btn small">{label}</button></form>);
    const facts = ([
      [t.customer, contact?.name], [L("العقار", "Property"), property?.code ?? place(o)], [t.total, o.total == null ? t.notPriced : money(o.total, lang)], [L("المصروف فعليا", "Really spent"), money(m.cost, lang)],
      [L("ملف المواصفات", "Spec file"), o.details ? L("مكتمل", "Complete") : L("ينتظر المالك", "Waiting for the owner")], [t.invoice, invoice ? invoice.number : ""],
      [t.ends, o.endsAt ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Muscat" }).format(o.endsAt) : ""],
    ] as [string, string | null | undefined][]).filter(([, v]) => v);
    return (
      <div className="a-detail">
        <Link className="a-btn small a-onlysm" href={url()}><Ic name="back" size={14} className="a-flip" /> {L("القائمة", "Back to list")}</Link>
        <div className="a-dhead"><span className="a-av lg" aria-hidden="true"><Ic name="ads" size={20} /></span><div className="a-grow"><h2 className="a-num"><bdi>{o.number}</bdi></h2><span className="a-muted"><bdi>{place(o)}</bdi> · {line(o)}</span></div>
          <span className={`a-state ${TONE[o.stage]}`}>{STAGE_NAMES[o.stage][lang]}</span></div>
        <div className="a-quick">
          <Link className="a-btn small primary" href={`/admin/plans/orders/${o.id}`}>{L("إدارة الطلب", "Manage the order")}</Link>
          {o.liveAt && <Link className="a-btn small" href={`/admin/plans/reports/new?order=${o.id}`}><Ic name="chart" size={15} />{L("إضافة تقرير", "Add report")}</Link>}
          <a className="a-btn small" href={planLink(o.id)} target="_blank" rel="noreferrer"><Ic name="ext" size={15} />{t.link}</a>
        </div>
        <dl className="a-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><bdi>{v}</bdi></dd></div>)}</dl>
        <div><h3>{L("القنوات", "Channels")}</h3>
          {!byKey.length ? <p className="a-muted">{L("تُجهز قائمة القنوات تلقائيا عند تشغيل الحملة.", "The list of channels is made when the campaign starts.")}</p> : (
            <ul className="a-next">{byKey.map(({ key, start, stop }) => {
              const task = stop ?? start!;
              const [tone, label] = stop ? (stop.doneAt ? ["off", L("متوقف", "Stopped")] : ["bad", L("يجب إيقافه", "Must be stopped")]) : start!.doneAt ? ["on", L("يعمل", "Running")] : ["warn", L("لم يبدأ", "Not started")];
              return <li key={key}><div className="a-grow"><b>{(lang === "ar" ? task.titleAr : task.titleEn).replace(/^[^:]+:\s*/, "")}</b>{task.ref && <span><bdi dir="ltr">{task.ref}</bdi></span>}</div><span className={`a-state ${tone}`}>{label}</span>
                {!task.doneAt && tick(task.id, stop ? L("تم الإيقاف", "Stopped") : L("بدأ", "Started"), task.ref)}</li>;
            })}</ul>)}
          <p className="a-muted">{L("لا شيء يُعد متوقفا حتى يؤكد ذلك شخص من الفريق.", "Nothing counts as stopped until someone on the team confirms it.")}</p></div>
        <details className="a-more" open={o.stage === "matching"}><summary>{L("الباحثون المطابقون", "Matched seekers")} <span className="a-count">{fits.length}</span></summary><div>
          {!fits.length ? <p className="a-muted">{L("لا يوجد بين طلبات عملائنا المفتوحة ما يناسب هذا العقار الآن.", "None of our customers' open requests fits this property right now.")}</p>
            : <ul className="a-next">{fits.map((f) => <li key={f.requestId}><span className={`a-score${f.score >= 80 ? " high" : ""}`}>{f.score}</span><div className="a-grow"><b><Link href={`/admin/requests/${f.requestId}`}><bdi>{f.name}</bdi></Link></b><span><bdi>{f.number}</bdi>{f.budget ? ` · ${money(f.budget, lang)}` : ""}</span></div></li>)}</ul>}
          {o.stage === "matching" && <p className="a-muted">{L("نافذة 24 ساعة قبل بدء التصوير. لا تُعطَ أرقام الباحثين للمالك.", "A 24-hour window before filming. Never give seekers' numbers to the owner.")}</p>}</div></details>
        {steps.length > 0 && <details className="a-more"><summary>{L("خطوات التنفيذ", "Execution steps")} <span className="a-count">{steps.filter((k) => k.doneAt).length}/{steps.length}</span></summary>
          <ul className="a-next">{steps.map((k) => <li key={k.id}><div className="a-grow"><b>{lang === "ar" ? k.titleAr : k.titleEn}</b>{k.doneBy && <span>{k.doneBy}</span>}</div>{k.doneAt ? <span className="a-state on">{L("تم", "Done")}</span>
            : <form action={taskAction}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="task" value={k.id} /><button className="a-btn small" name="done" value="1">{t.tick}</button></form>}</li>)}</ul></details>}
        <More href={`/admin/plans/orders/${o.id}`}>{L("كل تفاصيل الطلب وحساباته", "Everything about this order")}</More>
      </div>
    );
  }
}
