import Link from "next/link";

import { adminLang } from "@/admin/i18n";
import { Field, Toggle } from "@/admin/ListingParts";
import { planText, type PlanText } from "@/admin/plan-text";
import { Head, pick } from "@/admin/ui";
import { putTermsInForce, savePlan, savePrices, saveTerms, undoPlanChange } from "@/app/admin/plan-actions";
import { PLAN_DAYS, PLAN_PURPOSES } from "@/db/schema";
import { requireApp } from "@/lib/auth";
import { belowCost, calcPrice, internalPlans, type Plan, priceTable, recentChanges, termsList } from "@/lib/plans";

const Seen = ({ on, t }: { on: boolean; t: PlanText }) => <span className={`a-state ${on ? "on" : "off"}`}>{on ? t.visible : t.internal}</span>;
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Muscat" }).format(d);

/** What owners buy: one tab for each package with its price calculator, then published prices, agreements and every change with undo. */
export default async function PackagesPage({ searchParams }: { searchParams: Promise<{ tab?: string; purpose?: string; days?: string; saved?: string; error?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const t = planText(lang), L = pick(lang);
  const q = await searchParams;
  const { plans, channels, money } = await internalPlans();
  const tabs = [...plans.map((p) => ({ k: p.key as string, name: lang === "ar" ? p.nameAr : p.nameEn })), ...(["prices", "terms", "history"] as const).map((k) => ({ k: k as string, name: t.tabs[k] }))];
  const tab = tabs.find((x) => x.k === q.tab)?.k ?? tabs[0].k;
  const plan = plans.find((p) => p.key === tab);
  const purpose = PLAN_PURPOSES.find((x) => x === q.purpose) ?? "sale";
  const days = PLAN_DAYS.find((x) => String(x) === q.days) ?? 30;
  const calc = plan && calcPrice(plan, channels, money, purpose, days);
  const omr = (n: number | null | undefined) => (n == null ? "–" : `${n.toFixed(3)} ${L("ر.ع", "OMR")}`);
  const url = (over: Record<string, string>) => `/admin/plans/packages?${new URLSearchParams({ tab, purpose, days: String(days), ...over })}`;
  return (
    <>
      <Head title={L("الباقات", "Packages")} sub={L("الإنتاج منفصل عن التسويق. العميل يرى الباقة المدمجة وسعرها المنشور فقط.", "Production is kept apart from marketing. Customers see only the combined package and its published price.")} />
      <nav className="a-tabs a-toolbar">{tabs.map((x) => <Link key={x.k} href={`/admin/plans/packages?tab=${x.k}`} aria-current={x.k === tab ? "page" : undefined}>{x.name}</Link>)}</nav>
      {q.saved && <p className="a-ok" role="status">{t.saved}</p>}
      {q.error && <p className="a-alert" role="alert">{t.error} <span dir="ltr">{q.error}</span></p>}
      {plan && calc && (
        <div className="a-g21">
          <div>
            <PlanForm p={plan} t={t} />
            <section className="a-panel"><h2>{L("القنوات المرتبطة", "Linked channels")}</h2>
              <table className="a-table"><thead><tr><th>{t.channel}</th><th>{L("الخدمة", "Service")}</th><th>{L("تظهر عند", "Shown when")}</th><th /></tr></thead><tbody>
                {channels.filter((c) => c.active && c.modes[plan.key] && c.modes[plan.key] !== "none").map((c) => (
                  <tr key={c.key}><td data-label={t.channel}><strong>{lang === "ar" ? c.nameAr : c.nameEn}</strong></td><td data-label={L("الخدمة", "Service")}>{t.mode[c.modes[plan.key]!]}</td><td data-label={L("تظهر عند", "Shown when")}>{t[c.purpose]}</td><td><Seen on={c.public && c.modes[plan.key] !== "custom"} t={t} /></td></tr>))}
              </tbody></table>
              <p><Link className="a-link" href="/admin/plans/platforms">{L("تعديل المنصات والأسعار", "Edit platforms and prices")}</Link></p></section>
          </div>
          <section className="a-panel" id="calc"><h2>{L("حاسبة السعر", "Price calculator")}</h2>
            <nav className="a-tabs" aria-label={t.purpose}>{PLAN_PURPOSES.map((x) => <Link key={x} href={url({ purpose: x })} scroll={false} aria-current={x === purpose ? "page" : undefined}>{t[x]}</Link>)}</nav>
            <nav className="a-tabs" aria-label={t.days} style={{ marginTop: 8 }}>{PLAN_DAYS.map((x) => <Link key={x} href={url({ days: String(x) })} scroll={false} aria-current={x === days ? "page" : undefined}>{x} {L("يوما", "days")}</Link>)}</nav>
            <dl className="a-kv">
              <div><dt>{L("الإنتاج (مرة واحدة)", "Production (once)")}</dt><dd dir="ltr">{omr(calc.production)}</dd></div>
              <div><dt>{L("تكلفة التسويق / شهر", "Marketing cost / month")}</dt><dd dir="ltr">{omr(calc.marketing)}</dd></div>
              <div><dt>{L("الإدارة", "Management")} {money.managementPct != null && <bdi dir="ltr">{money.managementPct}%</bdi>}</dt><dd dir="ltr">{omr(calc.management)}</dd></div>
              <div><dt>{L("عدد الأشهر", "Months")}</dt><dd dir="ltr">{days / 30}</dd></div>
              {calc.fees > 0 && <div><dt>{L("رسوم الدفع", "Payment fees")}</dt><dd dir="ltr">{omr(calc.fees)}</dd></div>}
              <div className="total"><dt>{L("المحسوب", "Calculated")}</dt><dd dir="ltr">{omr(calc.total)}</dd></div>
            </dl>
            {calc.missing.length > 0 && <p className="a-warn">{t.cannot} <bdi dir="ltr">{calc.missing.join(", ")}</bdi></p>}
            {calc.notIncluded.length > 0 && <p className="a-muted">{t.without} <bdi dir="ltr">{calc.notIncluded.join(", ")}</bdi></p>}
            <p className="a-muted">{L("حساب داخلي لا يراه العميل. السعر المنشور تضعه أنت في تبويب الأسعار، والطلبات السابقة لا تتغير.", "Internal: customers never see it. You set the published price in the Prices tab, and past orders never change.")}</p>
            <p><Link className="a-link" href="/admin/plans/packages?tab=prices">{L("الأسعار المنشورة", "Published prices")}</Link></p></section>
        </div>
      )}
      {tab === "prices" && <Prices t={t} lang={lang} />}
      {tab === "terms" && <Terms t={t} />}
      {tab === "history" && <History t={t} />}
    </>
  );
}

function PlanForm({ p, t }: { p: Plan; t: PlanText }) {
  const rows = [...p.features, ...Array.from({ length: 2 }, () => ({ id: "", ar: "", en: "", public: true }))];
  return (
    <form action={savePlan} className="a-panel a-form">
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
        <div className="a-inline" key={i} >
          <input type="hidden" name={`f${i}_id`} value={f.id} />
          <input name={`f${i}_ar`} defaultValue={f.ar} dir="rtl" aria-label={t.nameAr} style={{ flex: "1 1 220px" }} />
          <input name={`f${i}_en`} defaultValue={f.en} dir="ltr" aria-label={t.nameEn} style={{ flex: "1 1 220px" }} />
          <label className="a-check"><input type="checkbox" name={`f${i}_public`} defaultChecked={f.public} /> {t.visible}</label>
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
                <td><label className="a-check"><input type="checkbox" name={`${k}_pub`} defaultChecked={r.published} /> <Seen on={r.published && p.public} t={t} /></label></td></tr>);
          })}</tbody>
        </table></div>
        <div className="a-inline" style={{ marginTop: 12 }}><button className="a-btn primary">{t.save}</button><button className="a-btn" name="fill" value="1">{t.useCalc}</button></div>
      </form>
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
              <details key={x.id} className="a-more">
                <summary>{t.version} {x.version} · <span dir="auto">{x.title}</span> <span className={`a-state ${x.status === "approved" ? "on" : "off"}`}>{t[x.status]}</span>{x.approvedAt && <span className="a-muted"> {x.approvedBy} · <span dir="ltr">{when(x.approvedAt)}</span></span>}</summary>
                <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", maxHeight: 420, overflow: "auto" }} dir="auto">{x.body}</pre>
                {x.status !== "approved" && (
                  <form action={putTermsInForce} className="a-inline"><input type="hidden" name="id" value={x.id} />
                    <label className="a-check"><input type="checkbox" name="checked" required /> {t.approveCheck}</label><button className="a-btn">{t.approve}</button></form>
                )}
              </details>
            ))}
            <details className="a-more"><summary>+ {t.newVersion}</summary>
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
