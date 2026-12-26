import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";

import { adminLang } from "@/admin/i18n";
import { Field, Toggle } from "@/admin/ListingParts";
import { Back, Head } from "@/admin/ui";
import { planText } from "@/admin/plan-text";
import { adviceAction, closeOrderAction, costAction, filesAction, moveOrderAction, orderNoteAction, orderPriceAction, reportAction, taskAction } from "@/app/admin/plan-actions";
import { db } from "@/db";
import { documents, planChannels } from "@/db/schema";
import { requireApp } from "@/lib/auth";
import { planLink } from "@/lib/doc-link";
import { comparables, countsFor, fittingCustomers, NEXT, orderCalc, orderMoney, orderPage, STAGE_NAMES } from "@/lib/plan-orders";
import { eventName, fieldName } from "@/admin/plan-labels";

const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Muscat" }).format(d);
const DAY = 86_400_000;

export default async function PlanOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string; note?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const t = planText(lang);
  const id = Number((await params).id);
  const data = Number.isInteger(id) ? await orderPage(id) : null;
  if (!data) notFound();
  const { order: o, contact, events, tasks, reports, terms, property, invoice } = data;
  const q = await searchParams;
  const paid = !["new", "awaiting_payment"].includes(o.stage);
  const from = new Date((o.liveAt?.getTime() ?? Date.now()) + reports.length * 30 * DAY), to = new Date(Math.min(from.getTime() + 30 * DAY, Date.now()));
  const [fits, similar, files, channels, counts, calc, money] = await Promise.all([
    o.propertyId && ["matching", "production"].includes(o.stage) ? fittingCustomers(o.propertyId) : [],
    paid ? comparables(o) : null,
    db.select().from(documents).where(and(eq(documents.ownerType, "request"), eq(documents.ownerId, o.requestId ?? 0))),
    db.select().from(planChannels).where(eq(planChannels.active, true)).orderBy(asc(planChannels.sort)),
    o.liveAt ? countsFor(o, from, to) : null,
    o.stage === "new" ? orderCalc(o) : null,
    orderMoney(o),
  ]);
  const mine = channels.filter((c) => (c.purpose === "both" || c.purpose === o.purpose) && c.modes[o.planKey]);
  const snap = o.snapshot as { name?: string; features?: string[]; paid?: string[]; published_on?: string[] };
  const row = (k: string, v: unknown) => (v == null || v === "" ? null : <tr key={k}><th>{fieldName(k, lang === "ar")}</th><td dir="auto">{String(v)}</td></tr>);
  const id_ = <input type="hidden" name="id" value={o.id} />;
  return (
    <>
      <Head back={<Back href="/admin/plans">{t.title}</Back>} title={<span dir="ltr">{o.number}</span>}
        sub={<><span className="a-state on">{STAGE_NAMES[o.stage][lang]}</span> {snap.name} · {t[o.purpose]} · {o.days} · <span dir="ltr">{o.total != null ? `${o.total.toFixed(3)} OMR` : t.notPriced}</span>
          {o.matchUntil && o.stage === "matching" && <> · {t.matchUntil} <span dir="ltr">{when(o.matchUntil)}</span></>}{o.endsAt && <> · {t.ends} <span dir="ltr">{when(o.endsAt)}</span></>}</>} />
      {q.saved && <p className="a-ok" role="status">{t.saved.split(".")[0].split("،")[0]}. {q.note && <span dir="ltr">{q.note}</span>}</p>}
      {q.error && <p className="a-alert" role="alert">{t.error} <span dir="ltr">{q.error}</span></p>}

      <section className="a-panel"><div className="a-inline">
        {contact && <Link className="a-btn small" href={`/admin/customers/${contact.id}`}>{contact.name}</Link>}
        <a className="a-btn small" href={planLink(o.id)} target="_blank" rel="noreferrer">{t.link} ↗</a>
        {property && <Link className="a-btn small" href={`/admin/properties/${property.id}`}>{t.listing} {property.code}</Link>}
        {invoice && <Link className="a-btn small" href={`/admin/invoices/${invoice.id}`}>{t.invoice} {invoice.number} · {invoice.status}</Link>}
        {o.renewalOf && <Link className="a-btn small" href={`/admin/plans/orders/${o.renewalOf}`}>{t.renewalOf} #{o.renewalOf}</Link>}
      </div>
        {o.stage === "review" && <p className="a-warn" style={{ marginTop: 12 }}>{t.checkProof}</p>}
        {NEXT[o.stage].length > 0 && (
          <form action={moveOrderAction} className="a-inline" style={{ marginTop: 12 }}>{id_}
            <label>{t.move} <select name="to">{NEXT[o.stage].map((s) => <option key={s} value={s}>{STAGE_NAMES[s][lang]}</option>)}</select></label>
            <input name="reason" placeholder={t.reason} dir="auto" /><button className="a-btn primary">{t.save}</button></form>
        )}
      </section>

      {["matching", "production", "live", "paused"].includes(o.stage) && (
        <form action={closeOrderAction} className="a-panel">{id_}<h2>{t.closeAs}</h2><p className="a-muted">{t.closeHelp}</p>
          <div className="a-inline"><select name="outcome" aria-label={t.closeAs} defaultValue={o.purpose === "sale" ? "sold" : "rented"}>{(["sold", "rented"] as const).map((x) => <option key={x} value={x}>{t[x]}</option>)}</select>
            <label>{t.how} <select name="how" required defaultValue=""><option value="" disabled />{([["through AQAR", t.viaAqar], ["outside AQAR", t.outside], ["not known", t.unknown]] as const).map(([v, x]) => <option key={v} value={v}>{x}</option>)}</select></label>
            <button className="a-btn">{t.closeBtn}</button></div></form>
      )}

      {o.stage === "new" && (
        <form action={orderPriceAction} className="a-panel a-form">{id_}<Field label={t.price} help={t.priceHelp}><input name="total" inputMode="decimal" defaultValue={o.total ?? ""} dir="ltr" required /></Field>
          {calc?.total != null && <p className="a-muted">{t.calcNow} <span dir="ltr">{calc.total.toFixed(3)} OMR</span></p>}
          <div><button className="a-btn primary">{t.setPrice}</button></div></form>
      )}

      {tasks.length > 0 && (
        <section className="a-panel"><h2>{t.tasks}</h2><ul className="a-list">{tasks.map((k) => (
          <li key={k.id}><span>{k.doneAt ? "✓ " : ""}<strong>{lang === "ar" ? k.titleAr : k.titleEn}</strong>{k.doneAt && k.ref && <span dir="ltr"> · {k.ref}</span>}{k.doneAt && k.note && <span dir="auto"> · {k.note}</span>}{k.doneAt && <span className="a-muted"> · {k.doneBy} · <span dir="ltr">{when(k.doneAt)}</span></span>}</span>
            <form action={taskAction} className="a-inline">{id_}<input type="hidden" name="task" value={k.id} />
              {!k.doneAt && k.kind !== "produce" && <input name="ref" defaultValue={k.ref ?? ""} placeholder={t.ref} aria-label={t.ref} dir="ltr" style={{ width: 150 }} />}
              {!k.doneAt && k.kind === "stop" && <><input name="note" defaultValue={k.note ?? ""} placeholder={t.taskNote} aria-label={t.taskNote} dir="auto" /><label className="a-inline">{t.checkOn} <input type="date" lang="en" name="check_on" defaultValue={k.checkOn ?? ""} /></label><button className="a-btn small" name="done" value="0">{t.save}</button></>}
              <button className="a-btn small" name="done" value={k.doneAt ? "0" : "1"}>{k.doneAt ? t.untick : t.tick}</button></form></li>))}</ul></section>
      )}

      {fits.length > 0 && <section className="a-panel"><h2>{t.fits}</h2><ul className="a-list">{fits.map((f) => <li key={f.requestId}><Link href={`/admin/requests/${f.requestId}`}>{f.name} · <span dir="ltr">{f.number}</span></Link>{f.budget && <span className="a-muted" dir="ltr"> · {f.budget} OMR</span>}</li>)}</ul></section>}

      <section className="a-panel"><h2>{t.form}</h2><table className="a-table"><tbody>
        {Object.entries(o.brief).filter(([k]) => k !== "location").map(([k, v]) => row(k, v))}{row("phone", contact?.phone)}{row("email", contact?.email)}
        <tr><th>{t.terms}</th><td>{terms && o.consents.terms ? `${terms.title} · ${t.version} ${terms.version} · ${when(new Date(String(o.consents.terms)))}` : t.notAccepted}</td></tr>
      </tbody></table>
        <h3>{t.snapshot}</h3><p dir="auto">{[...(snap.features ?? []), ...(snap.paid ?? []), ...(snap.published_on ?? [])].join(" · ")}</p></section>
      {o.details && <section className="a-panel"><h2>{t.details}</h2><table className="a-table"><tbody>{Object.entries(o.details).map(([k, v]) => row(k, v))}</tbody></table></section>}
      {files.length > 0 && <section className="a-panel"><h2>{t.files}</h2><ul className="a-list">{files.map((f) => <li key={f.id}><a href={`/admin/files/${f.id}`} target="_blank" rel="noreferrer">{f.title}</a> <span className="a-muted">{f.category}</span></li>)}</ul></section>}

      {paid && !["done", "cancelled"].includes(o.stage) && (
        <form action={adviceAction} className="a-panel a-form">{id_}<h2>{t.advice}</h2>
          <p className="a-muted">{t.comparables}: {similar?.count ? <span dir="ltr">{similar.count} · {similar.low} – {similar.high} OMR · ~{similar.middle}</span> : t.none}</p>
          {o.priceAdvice?.choice && <p className="a-ok">{o.priceAdvice.choice === "keep" ? t.ownerKeeps : `${t.ownerChose} ${o.priceAdvice.chosen} OMR`}</p>}
          <div className="a-grid-fields"><Field label={t.low}><input name="low" inputMode="decimal" defaultValue={o.priceAdvice?.low ?? ""} dir="ltr" required /></Field>
            <Field label={t.high}><input name="high" inputMode="decimal" defaultValue={o.priceAdvice?.high ?? ""} dir="ltr" required /></Field><Field label={t.reason} wide><input name="note" defaultValue={o.priceAdvice?.note ?? ""} dir="auto" /></Field></div>
          <div><button className="a-btn">{t.sendAdvice}</button></div></form>
      )}

      {o.liveAt && (
        <form action={reportAction} className="a-panel a-form">{id_}<h2>{t.report}</h2><p className="a-muted">{t.reportHelp}</p>
          <div className="a-grid-fields"><Field label={t.from}><input type="date" lang="en" name="from" defaultValue={from.toISOString().slice(0, 10)} required /></Field><Field label={t.to}><input type="date" lang="en" name="to" defaultValue={to.toISOString().slice(0, 10)} required /></Field></div>
          {counts && <p className="a-muted">{t.counted} {counts.enquiries} {t.enquiries} · {counts.qualified} {t.qualified} · {counts.viewings} {t.viewings}</p>}
          <div style={{ overflowX: "auto" }}><table className="a-table"><thead><tr><th>{t.channel}</th><th>{t.reach}</th><th>{t.views}</th><th>{t.clicks}</th><th>{t.messages}</th></tr></thead><tbody>
            {mine.map((c) => <tr key={c.key}><td>{lang === "ar" ? c.nameAr : c.nameEn}</td>{["reach", "views", "clicks", "messages"].map((m) => <td key={m}><input name={`${c.key}_${m}`} inputMode="numeric" dir="ltr" style={{ width: 90 }} aria-label={`${c.nameEn} ${m}`} /></td>)}</tr>)}</tbody></table></div>
          <Field label={t.reason} wide><textarea name="note" rows={2} dir="auto" /></Field><Toggle name="publish" label={t.publishReport} checked={false} />
          <div><button className="a-btn primary">{t.save}</button></div>
          {reports.map((r) => <p key={r.id} className="a-muted" dir="ltr">{r.fromDate} → {r.toDate} · {r.published ? "✓" : t.draft}</p>)}</form>
      )}

      {paid && o.stage !== "cancelled" && (
        <form action={filesAction} className="a-panel a-form">{id_}<h2>{t.finalFiles}</h2><p className="a-muted">{t.filesHelp}</p>
          <Field label={t.filesLink} wide><input name="url" type="url" defaultValue={o.filesUrl ?? ""} dir="ltr" required /></Field>
          <div className="a-inline"><button className="a-btn">{t.sendFiles}</button>{o.filesAt && <span className="a-muted">{t.sentOn} <span dir="ltr">{when(o.filesAt)}</span></span>}</div></form>
      )}

      {paid && (
        <form action={costAction} className="a-panel a-form">{id_}<h2>{t.money2}</h2>
          <table className="a-table"><tbody>{([[t.income, money.income], [t.budget, money.budget], [t.spent, money.cost], [t.left, money.left]] as const).map(([k, v]) => <tr key={k}><th>{k}</th><td dir="ltr">{v == null ? "—" : `${v.toFixed(3)} OMR`}</td></tr>)}</tbody></table>
          {money.spent.length > 0 && <ul className="a-list">{money.spent.map((x) => <li key={x.id}><span dir="ltr">{x.spentOn} · {x.amount.toFixed(3)} OMR</span> · <span dir="auto">{x.description}</span></li>)}</ul>}
          <p className="a-muted">{t.costHelp}</p>
          <div className="a-grid-fields"><Field label={t.costFor}><input name="description" dir="auto" required /></Field><Field label={t.amount}><input name="amount" inputMode="decimal" dir="ltr" required /></Field>
            <Field label={t.spentOn}><input type="date" lang="en" name="spent_on" defaultValue={new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10)} required /></Field>
            <Field label={t.plan}><select name="category">{(["marketing", "photography", "other"] as const).map((x) => <option key={x} value={x}>{t.cat[x]}</option>)}</select></Field>
            <Field label={t.from}><select name="paid_from">{(["bank", "card", "petty_cash"] as const).map((x) => <option key={x} value={x}>{t.from2[x]}</option>)}</select></Field></div>
          <div><button className="a-btn">{t.addCost}</button></div></form>
      )}

      <form action={orderNoteAction} className="a-panel a-form">{id_}<Field label={t.internalNote}><textarea name="internalNote" rows={2} defaultValue={o.internalNote} dir="auto" /></Field><div><button className="a-btn">{t.save}</button></div></form>
      <section className="a-panel"><h2>{t.events}</h2><ul className="a-list">{events.map((e) => (
        <li key={e.id}><span className="a-muted" dir="ltr">{when(e.createdAt)}</span> · {e.kind === "stage" ? `${STAGE_NAMES[(e.data as { to: keyof typeof STAGE_NAMES }).to]?.[lang] ?? ""}` : eventName(e.kind, lang === "ar")}{e.body && <> · <span dir="auto">{e.body}</span></>}{e.byName && <span className="a-muted"> · {e.byName}</span>}</li>))}</ul></section>
    </>
  );
}
