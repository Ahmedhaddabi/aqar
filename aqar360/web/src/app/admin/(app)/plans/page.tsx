import Link from "next/link";

import { adminLang } from "@/admin/i18n";
import { Field, Toggle } from "@/admin/ListingParts";
import { planText, type PlanText } from "@/admin/plan-text";
import { putTermsInForce, saveChannel, saveMoney, savePlan, savePrices, saveTerms, undoPlanChange } from "@/app/admin/plan-actions";
import { CHANNEL_MODES, PLAN_KEYS } from "@/db/schema";
import { requireApp } from "@/lib/auth";
import { listOrders, ordersOverview, STAGE_NAMES } from "@/lib/plan-orders";
import { belowCost, calcPrice, type Channel, internalPlans, priceTable, recentChanges, termsList } from "@/lib/plans";

const TABS = ["orders", "plans", "prices", "channels", "terms", "history"] as const;
const Seen = ({ on, t }: { on: boolean; t: PlanText }) => <span className={`a-state ${on ? "on" : "off"}`}>{on ? t.visible : t.internal}</span>;
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Muscat" }).format(d);

/** Marketing packages: orders, what customers see, prices, platforms and costs, agreements, and every change with undo. */
export default async function PlansPage({ searchParams }: { searchParams: Promise<{ tab?: string; saved?: string; error?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const t = planText(lang);
  const q = await searchParams;
  const tab = TABS.find((x) => x === q.tab) ?? "orders";
  return (
    <>
      <header className="a-head"><h1>{t.title}</h1><p className="a-muted">{t.intro}</p></header>
      <nav className="a-tabs a-toolbar">
        {TABS.map((k) => <Link key={k} href={`/admin/plans?tab=${k}`} aria-current={k === tab ? "page" : undefined}>{t.tabs[k]}</Link>)}
      </nav>
      {q.saved && <p className="a-ok" role="status">{t.saved}</p>}
      {q.error && <p className="a-alert" role="alert">{t.error} <span dir="ltr">{q.error}</span></p>}
      {tab === "orders" && <Orders t={t} lang={lang} />}
      {tab === "plans" && <Plans t={t} />}
      {tab === "prices" && <Prices t={t} lang={lang} />}
      {tab === "channels" && <Channels t={t} lang={lang} />}
      {tab === "terms" && <Terms t={t} />}
      {tab === "history" && <History t={t} />}
    </>
  );
}

async function Orders({ t, lang }: { t: PlanText; lang: "ar" | "en" }) {
  const [rows, sum] = await Promise.all([listOrders(), ordersOverview()]);
  const omr = (n: number) => `${n.toFixed(3)} OMR`;
  return (
    <section className="a-panel">
      {rows.length > 0 && <p>{([[t.paidOrders, sum.paid], [t.liveNow, sum.live], [t.inMatch, sum.matching], [t.income, omr(sum.income)], [t.budget, omr(sum.budget)], [t.spent, omr(sum.cost)]] as const)
        .map(([k, v]) => <span key={k} style={{ marginInlineEnd: 18, display: "inline-block" }}>{k}: <strong dir="ltr">{v}</strong></span>)}
        <a className="a-btn small" href="/admin/export/plan-orders" download>{t.exportCsv}</a></p>}
      <p className="a-muted">{t.payReady}</p>
      {!rows.length ? <p>{t.noOrders}</p> : (
        <div className="a-scroll" style={{ overflowX: "auto" }}><table className="a-table">
          <thead><tr><th>{t.order}</th><th>{t.customer}</th><th>{t.plan}</th><th>{t.stage}</th><th>{t.total}</th><th>{t.created}</th></tr></thead>
          <tbody>{rows.map(({ o, name }) => (
            <tr key={o.id} className={["done", "cancelled"].includes(o.stage) ? "muted" : undefined}>
              <td><Link href={`/admin/plans/orders/${o.id}`} dir="ltr">{o.number}</Link></td><td dir="auto">{name}</td>
              <td>{String((o.snapshot as { name?: string }).name ?? o.planKey)} · {t[o.purpose]} · {o.days}</td>
              <td><span className="a-state">{STAGE_NAMES[o.stage][lang]}</span></td>
              <td dir="ltr">{o.total != null ? `${o.total.toFixed(3)} OMR` : t.notPriced}</td><td dir="ltr">{when(o.createdAt)}</td>
            </tr>))}</tbody>
        </table></div>)}
    </section>
  );
}

async function Plans({ t }: { t: PlanText }) {
  const { plans } = await internalPlans();
  return plans.map((p) => {
    const rows = [...p.features, ...Array.from({ length: 2 }, () => ({ id: "", ar: "", en: "", public: true }))];
    return (
      <form action={savePlan} key={p.key} className="a-panel a-form">
        <input type="hidden" name="key" value={p.key} /><input type="hidden" name="count" value={rows.length} />
        <h2>{p.nameAr} · {p.nameEn} <Seen on={p.public} t={t} /></h2>
        <Toggle name="public" label={t.showPlan} checked={p.public} />
        <div className="a-grid-fields">
          <Field label={t.nameAr}><input name="nameAr" defaultValue={p.nameAr} dir="rtl" required /></Field>
          <Field label={t.nameEn}><input name="nameEn" defaultValue={p.nameEn} dir="ltr" required /></Field>
          <Field label={t.taglineAr}><input name="taglineAr" defaultValue={p.taglineAr} dir="rtl" /></Field>
          <Field label={t.taglineEn}><input name="taglineEn" defaultValue={p.taglineEn} dir="ltr" /></Field>
        </div>
        <h3>{t.features}</h3><p className="a-muted">{t.featuresHelp}</p>
        {rows.map((f, i) => (
          <div className="a-inline" key={i} style={{ marginBottom: 6 }}>
            <input type="hidden" name={`f${i}_id`} value={f.id} />
            <input name={`f${i}_ar`} defaultValue={f.ar} dir="rtl" aria-label={t.nameAr} style={{ flex: "1 1 220px" }} />
            <input name={`f${i}_en`} defaultValue={f.en} dir="ltr" aria-label={t.nameEn} style={{ flex: "1 1 220px" }} />
            <label className="a-inline"><input type="checkbox" name={`f${i}_public`} defaultChecked={f.public} style={{ minWidth: 0 }} /> {t.visible}</label>
          </div>
        ))}
        <h3>{t.internal} <Seen on={false} t={t} /></h3>
        <div className="a-grid-fields">
          <Field label={t.production}><input name="productionPrice" inputMode="decimal" defaultValue={p.productionPrice ?? ""} dir="ltr" /></Field>
          <Field label={t.note} wide><textarea name="internalNote" rows={2} defaultValue={p.internalNote} dir="auto" /></Field>
        </div>
        <div><button className="a-btn primary">{t.save}</button></div>
      </form>
    );
  });
}

async function Prices({ t, lang }: { t: PlanText; lang: "ar" | "en" }) {
  const [rows, { plans, channels, money }] = await Promise.all([priceTable(), internalPlans()]);
  const calcs = plans.flatMap((p) => (["sale", "rent"] as const).map((x) => calcPrice(p, channels, money, x, 30)));
  const missing = [...new Set(calcs.flatMap((c) => c.missing))], without = [...new Set(calcs.flatMap((c) => c.notIncluded))];
  const low = belowCost(rows);
  return (
    <>
      <form action={savePrices} className="a-panel">
        <p className="a-muted">{t.pricesIntro}</p>
        {missing.length > 0 && <p className="a-warn">{t.cannot} <span dir="ltr">{missing.join(", ")}</span></p>}
        {without.length > 0 && <p className="a-warn">{t.without} <span dir="ltr">{without.join(", ")}</span></p>}
        {low.length > 0 && <p className="a-alert">{t.below} {low.map((r) => `${r.planName} ${t[r.purpose]} ${r.days}`).join(lang === "ar" ? "، " : ", ")}</p>}
        <div style={{ overflowX: "auto" }}><table className="a-table">
          <thead><tr><th>{t.plan}</th><th>{t.purpose}</th><th>{t.days}</th><th>{t.calculated}</th><th>{t.final}</th><th>{t.publish}</th></tr></thead>
          <tbody>{rows.map((r) => {
            const k = `${r.plan}_${r.purpose}_${r.days}`;
            const p = plans.find((x) => x.key === r.plan)!;
            return (
              <tr key={k}><td>{lang === "ar" ? p.nameAr : p.nameEn}</td><td>{t[r.purpose]}</td><td>{r.days}</td><td dir="ltr" className="a-muted">{r.calculated?.toFixed(3) ?? "—"}</td>
                <td><input name={k} inputMode="decimal" defaultValue={r.total ?? ""} dir="ltr" aria-label={`${p.nameEn} ${r.purpose} ${r.days}`} style={{ width: 120 }} /></td>
                <td><label className="a-inline"><input type="checkbox" name={`${k}_pub`} defaultChecked={r.published} style={{ minWidth: 0 }} /> <Seen on={r.published && p.public} t={t} /></label></td></tr>);
          })}</tbody>
        </table></div>
        <div className="a-inline" style={{ marginTop: 12 }}><button className="a-btn primary">{t.save}</button><button className="a-btn" name="fill" value="1">{t.useCalc}</button></div>
      </form>
      <form action={saveMoney} className="a-panel a-form">
        <h2>{t.money} <Seen on={false} t={t} /></h2>
        <div className="a-grid-fields">
          <Field label={t.usd}><input name="usdRate" inputMode="decimal" defaultValue={money.usdRate ?? ""} dir="ltr" /></Field>
          <Field label={t.markup}><input name="usdMarkupPct" inputMode="decimal" defaultValue={money.usdMarkupPct ?? ""} dir="ltr" /></Field>
          <Field label={t.management}><input name="managementPct" inputMode="decimal" defaultValue={money.managementPct ?? ""} dir="ltr" /></Field>
          <Field label={t.payPct}><input name="payPct" inputMode="decimal" defaultValue={money.payPct ?? ""} dir="ltr" /></Field>
          <Field label={t.payFixed}><input name="payFixed" inputMode="decimal" defaultValue={money.payFixed ?? ""} dir="ltr" /></Field>
          <Field label={t.payVat}><input name="payVatPct" inputMode="decimal" defaultValue={money.payVatPct ?? ""} dir="ltr" /></Field>
        </div>
        <div><button className="a-btn primary">{t.save}</button></div>
      </form>
    </>
  );
}

function ChannelForm({ c, t, names }: { c: Channel | null; t: PlanText; names: Record<string, string> }) {
  return (
    <form action={saveChannel} className="a-form" style={{ marginTop: 12 }}>
      <input type="hidden" name="key" value={c?.key ?? ""} />
      <div className="a-grid-fields">
        <Field label={t.nameAr}><input name="nameAr" defaultValue={c?.nameAr} dir="rtl" required /></Field>
        <Field label={t.nameEn}><input name="nameEn" defaultValue={c?.nameEn} dir="ltr" required /></Field>
        <Field label={t.purpose}><select name="purpose" defaultValue={c?.purpose ?? "both"}>{(["both", "sale", "rent"] as const).map((x) => <option key={x} value={x}>{t[x]}</option>)}</select></Field>
        {PLAN_KEYS.map((k) => (
          <Field key={k} label={names[k]}><select name={`mode_${k}`} defaultValue={c?.modes[k] ?? "none"}>{CHANNEL_MODES.map((m) => <option key={m} value={m}>{t.mode[m]}</option>)}</select></Field>
        ))}
        <Toggle name="public" label={t.showChannel} checked={c?.public ?? false} />
        <Toggle name="active" label={t.active} checked={c?.active ?? true} />
      </div>
      <h3>{t.costs} <Seen on={false} t={t} /></h3>
      <div className="a-grid-fields">
        <Field label={t.currency}><select name="currency" defaultValue={c?.currency ?? "OMR"}><option>OMR</option><option>USD</option></select></Field>
        <Field label={t.listingFee}><input name="listingFee" inputMode="decimal" defaultValue={c?.listingFee ?? ""} dir="ltr" /></Field>
        <Field label={t.saleFee}><input name="saleFee" inputMode="decimal" defaultValue={c?.saleFee ?? ""} dir="ltr" /></Field>
        <Field label={t.rentFee}><input name="rentFee" inputMode="decimal" defaultValue={c?.rentFee ?? ""} dir="ltr" /></Field>
        <Field label={t.vat}><input name="vatRate" inputMode="decimal" defaultValue={c?.vatRate ?? 0} dir="ltr" /></Field>
        <Toggle name="vatIncluded" label={t.vatIncluded} checked={c?.vatIncluded ?? true} />
        <Field label={t.note} wide><textarea name="internalNote" rows={2} defaultValue={c?.internalNote} dir="auto" /></Field>
      </div>
      <div><button className="a-btn primary">{t.save}</button></div>
    </form>
  );
}
async function Channels({ t, lang }: { t: PlanText; lang: "ar" | "en" }) {
  const { channels, plans } = await internalPlans();
  const names = Object.fromEntries(plans.map((p) => [p.key, lang === "ar" ? p.nameAr : p.nameEn]));
  return (
    <>
      {channels.map((c) => (
        <details key={c.key} className="a-panel">
          <summary><strong>{lang === "ar" ? c.nameAr : c.nameEn}</strong> <Seen on={c.public && c.active && Object.values(c.modes).some((m) => m !== "custom")} t={t} />{" "}
            <span className="a-muted">{c.purpose !== "both" ? `${t[c.purpose]} · ` : ""}{PLAN_KEYS.filter((k) => c.modes[k]).map((k) => `${names[k]}: ${t.mode[c.modes[k]!]}`).join(" · ")}</span></summary>
          <ChannelForm c={c} t={t} names={names} />
        </details>
      ))}
      <details className="a-panel"><summary><strong>+ {t.addChannel}</strong></summary><ChannelForm c={null} t={t} names={names} /></details>
    </>
  );
}

async function Terms({ t }: { t: PlanText }) {
  const list = await termsList();
  return (
    <>
      <p className="a-muted">{t.termsIntro}</p>
      {(["sale", "rent"] as const).map((purpose) => {
        const mine = list.filter((x) => x.purpose === purpose);
        const newest = mine[0];
        return (
          <section className="a-panel" key={purpose}>
            <h2>{t[purpose]}</h2>
            {!mine.length && <p>{t.none}</p>}
            {mine.map((x) => (
              <details key={x.id}>
                <summary>{t.version} {x.version} · <span dir="auto">{x.title}</span> <span className={`a-state ${x.status === "approved" ? "on" : "off"}`}>{t[x.status]}</span>{x.approvedAt && <span className="a-muted"> {x.approvedBy} · <span dir="ltr">{when(x.approvedAt)}</span></span>}</summary>
                <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", maxHeight: 420, overflow: "auto" }} dir="auto">{x.body}</pre>
                {x.status !== "approved" && (
                  <form action={putTermsInForce} className="a-inline"><input type="hidden" name="id" value={x.id} />
                    <label className="a-inline"><input type="checkbox" name="checked" required style={{ minWidth: 0 }} /> {t.approveCheck}</label><button className="a-btn">{t.approve}</button></form>
                )}
              </details>
            ))}
            <details><summary>+ {t.newVersion}</summary>
              <form action={saveTerms} className="a-form"><input type="hidden" name="purpose" value={purpose} />
                <Field label={t.titleField}><input name="title" defaultValue={newest?.title} dir="auto" required /></Field>
                <Field label={t.body}><textarea name="body" rows={16} defaultValue={newest?.body} dir="auto" required /></Field>
                <div><button className="a-btn primary">{t.newVersion}</button></div></form>
            </details>
          </section>
        );
      })}
    </>
  );
}

async function History({ t }: { t: PlanText }) {
  const rows = await recentChanges(100);
  return (
    <section className="a-panel">
      {!rows.length ? <p>{t.none}</p> : (
        <div style={{ overflowX: "auto" }}><table className="a-table"><thead><tr><th>{t.when}</th><th>{t.change}</th><th>{t.by}</th><th /></tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id} className={c.undoneAt ? "muted" : undefined}><td dir="ltr">{when(c.createdAt)}</td><td dir="auto">{c.summary}</td><td dir="auto">{c.byName}{c.via === "whatsapp" ? ` · ${t.viaWa}` : ""}</td>
              <td>{c.undoneAt ? t.undone : !c.summary.startsWith("Undone:") && !(c.after && "draft" in c.after) && <form action={undoPlanChange}><input type="hidden" name="id" value={c.id} /><button className="a-btn small">{t.undo}</button></form>}</td></tr>
          ))}</tbody></table></div>)}
    </section>
  );
}
