import Link from "next/link";

import { adminLang } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { Field, Toggle } from "@/admin/ListingParts";
import { planText, type PlanText } from "@/admin/plan-text";
import { Back, Head, pick } from "@/admin/ui";
import { saveChannel, saveMoney } from "@/app/admin/plan-actions";
import { CHANNEL_MODES, PLAN_KEYS } from "@/db/schema";
import { requireApp } from "@/lib/auth";
import { type Channel, channelCost, internalPlans } from "@/lib/plans";

const Seen = ({ on, t }: { on: boolean; t: PlanText }) => <span className={`a-state ${on ? "on" : "off"}`}>{on ? t.visible : t.internal}</span>;

/** What each platform costs us for 30 days, which package uses it, and the rates the calculator uses. All of it stays inside. */
export default async function PlatformsPage({ searchParams }: { searchParams: Promise<{ edit?: string; saved?: string; error?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const t = planText(lang), L = pick(lang);
  const q = await searchParams;
  const { channels, plans, money } = await internalPlans();
  const names = Object.fromEntries(plans.map((p) => [p.key, lang === "ar" ? p.nameAr : p.nameEn]));
  const editing = q.edit === "new" ? null : channels.find((c) => c.key === q.edit);
  const n = (v: number | null) => (v == null ? "–" : v.toFixed(3));
  if (editing || q.edit === "new") return (
    <>
      <Head title={editing ? (lang === "ar" ? editing.nameAr : editing.nameEn) : t.addChannel} back={<Back href="/admin/plans/platforms">{L("المنصات والأسعار", "Platforms & pricing")}</Back>} />
      <section className="a-panel"><ChannelForm c={editing ?? null} t={t} names={names} /></section>
    </>
  );
  return (
    <>
      <Head title={L("المنصات والأسعار", "Platforms & pricing")} sub={L("أسعار الموردين لكل خدمة 30 يوما. تُعدَّل من هنا وتُحسب الباقات عليها مباشرة. لا يراها العميل.", "Supplier prices per 30-day service. Change them here and the packages are recalculated at once. Customers never see them.")}>
        <Link className="a-btn primary" href="/admin/plans/platforms?edit=new"><Ic name="plus" size={16} />{t.addChannel}</Link>
      </Head>
      {q.saved && <p className="a-ok" role="status">{t.saved}</p>}
      {q.error && <p className="a-alert" role="alert">{t.error} <span dir="ltr">{q.error}</span></p>}
      <section className="a-panel">
        <table className="a-table"><thead><tr><th>{t.channel}</th><th>{L("الخدمة", "Service")}</th><th>{L("سعر المورد", "Supplier price")}</th><th>{L("الضريبة", "VAT")}</th><th>{L("التكلفة (ر.ع)", "Cost (OMR)")}</th><th>{L("الباقات", "Packages")}</th><th /></tr></thead>
          <tbody>{channels.map((c) => {
            const used = PLAN_KEYS.filter((k) => c.modes[k] && c.modes[k] !== "none");
            const mode = used.map((k) => c.modes[k]!).find((m) => m === "paid") ?? c.modes[used[0]] ?? "none";
            const priced = mode === "paid" || mode === "listing";
            const sale = priced && c.purpose !== "rent" ? channelCost(c, mode, "sale", money) : null, rent = priced && c.purpose !== "sale" ? channelCost(c, mode, "rent", money) : null;
            const supplier = [c.listingFee, c.purpose !== "rent" ? c.saleFee : null, c.purpose !== "sale" ? c.rentFee : null].filter((x) => x != null);
            return (
              <tr key={c.key} className={c.active ? undefined : "muted"}>
                <td data-label={t.channel}><Link className="a-row-link" href={`/admin/plans/platforms?edit=${c.key}`}>{lang === "ar" ? c.nameAr : c.nameEn}</Link>{!c.active && <> <span className="a-state off">{L("متوقفة", "Off")}</span></>}{c.purpose !== "both" && <div className="a-muted">{t[c.purpose]}</div>}</td>
                <td data-label={L("الخدمة", "Service")}>{t.mode[mode]}</td>
                <td data-label={L("سعر المورد", "Supplier price")}>{supplier.length ? <bdi dir="ltr">{c.currency} {[...new Set(supplier)].join(" / ")}</bdi> : priced ? <span className="a-state warn">{L("غير مدخل", "Not entered")}</span> : "–"}</td>
                <td data-label={L("الضريبة", "VAT")}>{priced && c.vatRate ? <><bdi dir="ltr">{c.vatRate}%</bdi> {c.vatIncluded ? L("شامل", "incl.") : L("غير شامل", "excl.")}</> : "–"}</td>
                <td data-label={L("التكلفة (ر.ع)", "Cost (OMR)")}><bdi dir="ltr">{sale != null && rent != null && sale !== rent ? `${n(sale)} / ${n(rent)}` : n(sale ?? rent)}</bdi>{sale != null && rent != null && sale !== rent && <div className="a-muted">{t.sale} / {t.rent}</div>}</td>
                <td data-label={L("الباقات", "Packages")}>{used.map((k) => names[k]).join(lang === "ar" ? "، " : ", ") || "–"}</td>
                <td><Link className="a-btn small" href={`/admin/plans/platforms?edit=${c.key}`}>{L("تعديل", "Edit")}</Link></td>
              </tr>);
          })}</tbody></table>
      </section>
      <details className="a-panel" open={!!q.error}><summary><h2>{L("الإعدادات المالية", "Financial settings")}</h2></summary>
      <form action={saveMoney} className="a-form">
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
        <p className="a-muted">{L("لا تتغير الطلبات السابقة. الحساب بلا تقريب حتى النهاية ثم 3 منازل للريال.", "Past orders never change. Nothing is rounded until the end, then 3 decimals.")}</p>
      </details>
    </>
  );
}

function ChannelForm({ c, t, names }: { c: Channel | null; t: PlanText; names: Record<string, string> }) {
  return (
    <form action={saveChannel} className="a-form">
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
