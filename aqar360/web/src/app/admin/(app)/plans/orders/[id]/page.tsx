import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";

import { adminLang } from "@/admin/i18n";
import { Field, Toggle } from "@/admin/ListingParts";
import { planText } from "@/admin/plan-text";
import { adviceAction, moveOrderAction, orderNoteAction, orderPriceAction, reportAction, taskAction } from "@/app/admin/plan-actions";
import { db } from "@/db";
import { documents, planChannels } from "@/db/schema";
import { requireApp } from "@/lib/auth";
import { planLink } from "@/lib/doc-link";
import { comparables, countsFor, fittingCustomers, NEXT, orderPage, STAGE_NAMES } from "@/lib/plan-orders";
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
  const [fits, similar, files, channels, counts] = await Promise.all([
    o.propertyId && ["matching", "production"].includes(o.stage) ? fittingCustomers(o.propertyId) : [],
    paid ? comparables(o) : null,
    db.select().from(documents).where(and(eq(documents.ownerType, "request"), eq(documents.ownerId, o.requestId ?? 0))),
    db.select().from(planChannels).where(eq(planChannels.active, true)).orderBy(asc(planChannels.sort)),
    o.liveAt ? countsFor(o, from, to) : null,
  ]);
  const mine = channels.filter((c) => (c.purpose === "both" || c.purpose === o.purpose) && c.modes[o.planKey]);
  const snap = o.snapshot as { name?: string; features?: string[]; paid?: string[]; published_on?: string[] };
  const row = (k: string, v: unknown) => (v == null || v === "" ? null : <tr key={k}><th>{fieldName(k, lang === "ar")}</th><td dir="auto">{String(v)}</td></tr>);
  const id_ = <input type="hidden" name="id" value={o.id} />;
  return (
    <>
      <header className="a-head"><p><Link href="/admin/plans">← {t.title}</Link></p><h1 dir="ltr">{o.number}</h1>
        <p><span className="a-state on">{STAGE_NAMES[o.stage][lang]}</span> <span className="a-muted">{snap.name} · {t[o.purpose]} · {o.days} · <span dir="ltr">{o.total != null ? `${o.total.toFixed(3)} OMR` : t.notPriced}</span>
          {o.matchUntil && o.stage === "matching" && <> · {t.matchUntil} <span dir="ltr">{when(o.matchUntil)}</span></>}{o.endsAt && <> · {t.ends} <span dir="ltr">{when(o.endsAt)}</span></>}</span></p></header>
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

      {o.stage === "new" && (
        <form action={orderPriceAction} className="a-panel a-form">{id_}<Field label={t.price} help={t.priceHelp}><input name="total" inputMode="decimal" defaultValue={o.total ?? ""} dir="ltr" required /></Field>
          <div><button className="a-btn primary">{t.setPrice}</button></div></form>
      )}

      {tasks.length > 0 && (
        <section className="a-panel"><h2>{t.tasks}</h2><ul className="a-list">{tasks.map((k) => (
          <li key={k.id} className="a-inline"><form action={taskAction}>{id_}<input type="hidden" name="task" value={k.id} /><input type="hidden" name="done" value={k.doneAt ? "0" : "1"} />
            <button className="a-btn small">{k.doneAt ? t.untick : t.tick}</button></form>
            <span>{k.doneAt ? "✓ " : ""}{lang === "ar" ? k.titleAr : k.titleEn}{k.doneAt && <span className="a-muted"> · {k.doneBy} · <span dir="ltr">{when(k.doneAt)}</span></span>}</span></li>))}</ul></section>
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
          <div className="a-grid-fields"><Field label={t.from}><input type="date" name="from" defaultValue={from.toISOString().slice(0, 10)} required /></Field><Field label={t.to}><input type="date" name="to" defaultValue={to.toISOString().slice(0, 10)} required /></Field></div>
          {counts && <p className="a-muted">{t.counted} {counts.enquiries} {t.enquiries} · {counts.viewings} {t.viewings}</p>}
          <div style={{ overflowX: "auto" }}><table className="a-table"><thead><tr><th>{t.channel}</th><th>{t.reach}</th><th>{t.views}</th><th>{t.clicks}</th><th>{t.messages}</th></tr></thead><tbody>
            {mine.map((c) => <tr key={c.key}><td>{lang === "ar" ? c.nameAr : c.nameEn}</td>{["reach", "views", "clicks", "messages"].map((m) => <td key={m}><input name={`${c.key}_${m}`} inputMode="numeric" dir="ltr" style={{ width: 90 }} aria-label={`${c.nameEn} ${m}`} /></td>)}</tr>)}</tbody></table></div>
          <Field label={t.reason} wide><textarea name="note" rows={2} dir="auto" /></Field><Toggle name="publish" label={t.publishReport} checked={false} />
          <div><button className="a-btn primary">{t.save}</button></div>
          {reports.map((r) => <p key={r.id} className="a-muted" dir="ltr">{r.fromDate} → {r.toDate} · {r.published ? "✓" : t.draft}</p>)}</form>
      )}

      <form action={orderNoteAction} className="a-panel a-form">{id_}<Field label={t.internalNote}><textarea name="internalNote" rows={2} defaultValue={o.internalNote} dir="auto" /></Field><div><button className="a-btn">{t.save}</button></div></form>
      <section className="a-panel"><h2>{t.events}</h2><ul className="a-list">{events.map((e) => (
        <li key={e.id}><span className="a-muted" dir="ltr">{when(e.createdAt)}</span> · {e.kind === "stage" ? `${STAGE_NAMES[(e.data as { to: keyof typeof STAGE_NAMES }).to]?.[lang] ?? ""}` : eventName(e.kind, lang === "ar")}{e.body && <> · <span dir="auto">{e.body}</span></>}{e.byName && <span className="a-muted"> · {e.byName}</span>}</li>))}</ul></section>
    </>
  );
}
