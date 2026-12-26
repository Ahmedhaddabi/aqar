"use client";
// The two paid-media forms with a live preview of what the owner will see: a campaign report and a proposal.
import { useState } from "react";

import type { ReportChannel } from "@/db/schema";
import { readPlatformFile } from "@/lib/platform-file";

import { Ic } from "./icons";
import { OfferCard } from "./OfferCard";
import { ReportCard } from "./ReportCard";

type Lang = "ar" | "en";
type Act = (f: FormData) => Promise<void>;
const say = (lang: Lang) => (ar: string, en: string) => (lang === "ar" ? ar : en);

export function CopyLink({ url, label, done, small }: { url: string; label: string; done: string; small?: boolean }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className={`a-btn${small ? " small" : ""}`} onClick={() => navigator.clipboard.writeText(url).then(() => { setOk(true); setTimeout(() => setOk(false), 1800); }).catch(() => window.prompt(label, url))}><Ic name={ok ? "checkc" : "link"} size={small ? 14 : 16} />{ok ? done : label}</button>;
}

// ---- Report ------------------------------------------------------------------------------------------------------------
const KEYS = ["views", "clicks", "messages", "reach"] as const;
type Numbers = Record<string, Partial<Record<(typeof KEYS)[number], string>>>;
export type ReportOrder = { id: number; number: string; language: Lang; label: string; title: string; from: string; to: string; channels: { key: string; name: string; theirs: string }[] };

export function ReportForm({ action, lang, orders, start, old }: { action: Act; lang: Lang; orders: ReportOrder[]; start: number; old: { from: string; to: string; note: string; channels: ReportChannel[] } | null }) {
  const L = say(lang);
  const label = { views: L("المشاهدات", "Views"), clicks: L("النقرات", "Clicks"), messages: L("الاستفسارات", "Enquiries"), reach: L("الوصول", "Reach") };
  const [id, setId] = useState(orders.some((o) => o.id === start) ? start : orders[0].id);
  const o = orders.find((x) => x.id === id)!;
  const [from, setFrom] = useState(old?.from ?? o.from), [to, setTo] = useState(old?.to ?? o.to), [note, setNote] = useState(old?.note ?? "");
  const [n, setN] = useState<Numbers>(Object.fromEntries((old?.channels ?? []).map((c) => [c.key, Object.fromEntries(KEYS.filter((k) => c[k] != null).map((k) => [k, String(c[k])]))])));
  const [files, setFiles] = useState<Record<string, { name: string; ok: boolean }>>({});
  const value = (key: string, k: (typeof KEYS)[number]) => { const v = n[key]?.[k]?.trim(); return v && /^\d+$/.test(v) ? Number(v) : undefined; };
  const rows = o.channels.map((c) => ({ key: c.key, name: c.theirs, ...Object.fromEntries(KEYS.map((k) => [k, value(c.key, k)]).filter(([, v]) => v !== undefined)) })).filter((r) => Object.keys(r).length > 2);
  const read = async (key: string, file: File | undefined) => {
    if (!file) return;
    const got = file.size < 5_000_000 ? readPlatformFile(await file.text()) : {};
    const ok = Object.keys(got).length > 0;
    if (ok) setN((x) => ({ ...x, [key]: { ...x[key], ...Object.fromEntries(Object.entries(got).map(([k, v]) => [k, String(v)])) } }));
    setFiles((x) => ({ ...x, [key]: { name: file.name, ok } }));
  };
  return (
    <form action={action} className="a-duo">
      <section className="a-panel a-form">
        <label className="a-field"><span>{L("الحملة", "Campaign")}</span>
          {old ? <><input type="hidden" name="id" value={id} /><input type="hidden" name="edit" value="on" /><b><bdi>{o.label}</bdi></b></> : <select name="id" value={id} onChange={(e) => { const x = orders.find((y) => y.id === Number(e.target.value))!; setId(x.id); setFrom(x.from); setTo(x.to); setN({}); setFiles({}); }}>{orders.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>}</label>
        <div className="a-grid-fields"><label className="a-field"><span>{L("من تاريخ", "From")}</span><input type="date" lang="en" name="from" value={from} onChange={(e) => setFrom(e.target.value)} readOnly={!!old} required /></label>
          <label className="a-field"><span>{L("إلى تاريخ", "To")}</span><input type="date" lang="en" name="to" value={to} min={from} onChange={(e) => setTo(e.target.value)} required /></label></div>
        <div className="a-stack">{o.channels.map((c) => (
          <div className="a-plat" key={c.key}><div><b>{c.name}</b><label className="a-btn small"><Ic name="upload" size={14} />{L("ملف المنصة", "Platform file")}<input type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { read(c.key, e.target.files?.[0]); e.target.value = ""; }} /></label></div>
            {files[c.key] && <small className={files[c.key].ok ? "a-muted" : "a-warn"}><bdi>{files[c.key].name}</bdi>: {files[c.key].ok ? L("قرأنا الأرقام، راجعها قبل الحفظ.", "Numbers read. Check them before saving.") : L("لم نجد أرقاما فيه. ارفع ملف CSV أو اكتبها.", "No numbers found in it. Upload a CSV file or type them.")}</small>}
            <div className="nums">{KEYS.map((k) => <label className="a-field" key={k}><span>{label[k]}</span><input name={`${c.key}_${k}`} inputMode="numeric" pattern="[0-9]*" dir="ltr" value={n[c.key]?.[k] ?? ""} onChange={(e) => setN((x) => ({ ...x, [c.key]: { ...x[c.key], [k]: e.target.value } }))} /></label>)}</div></div>))}</div>
        <label className="a-field"><span>{L("ملاحظة للمالك (اختياري)", "Note to the owner (optional)")}</span><textarea name="note" rows={3} maxLength={2000} dir="auto" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="a-quick"><button className="a-btn primary" name="send" value="1">{L("حفظ وإرسال للمالك", "Save and send to the owner")}</button><button className="a-btn" name="send" value="0">{L("حفظ كمسودة", "Save as a draft")}</button></div>
      </section>
      <section className="a-stack"><h2>{L("ما يراه المالك", "What the owner sees")}</h2>
        <ReportCard lang={o.language} data={{ number: o.number, title: o.title, from, to, rows, note }} />
        <p className="a-muted">{L("المعاينات تُحسب من سجلاتنا وتظهر بعد الحفظ.", "Viewings are counted from our own records and show after saving.")}</p></section>
    </form>
  );
}

// ---- Proposal ----------------------------------------------------------------------------------------------------------
type Purpose = "sale" | "rent";
export type ProposalOwner = { value: string; label: { ar: string; en: string }; purpose: Purpose; owner: string; phone: string; report: { views: number; messages: number; from: string; to: string } | null };
export type ProposalPlan = { key: string; ar: { name: string; features: string[] }; en: { name: string; features: string[] }; places: Record<Purpose, { ar: string[]; en: string[] }>;
  offers: { purpose: Purpose; days: number; published: number | null; calculated: number | null; production: number | null; marketing: number; fees: number; missing: boolean }[] };

export function ProposalForm({ action, lang, owners, plans, start, days: periods, first }: { action: Act; lang: Lang; owners: ProposalOwner[]; plans: ProposalPlan[]; start: string; days: number[]; first: string }) {
  const L = say(lang);
  const at = (v: string) => owners.find((x) => x.value === v)!;
  const [about, setAbout] = useState(start), [name, setName] = useState(at(start).owner), [phone, setPhone] = useState(at(start).phone), [to, setTo] = useState<Lang>("ar");
  const [purpose, setPurpose] = useState<Purpose>(at(start).purpose), [plan, setPlan] = useState(first), [days, setDays] = useState(periods[0]), [note, setNote] = useState(""), [report, setReport] = useState(true), [valid, setValid] = useState("7");
  const [price, setPrice] = useState<string | null>(null); // null = follow the published price
  const o = at(about), p = plans.find((x) => x.key === plan)!, offer = p.offers.find((x) => x.purpose === purpose && x.days === days)!;
  const shown = price ?? (offer.published ?? offer.calculated)?.toFixed(3) ?? "";
  const total = Number(shown.replace(/,/g, "")) > 0 ? Number(shown.replace(/,/g, "")) : null;
  const omr = (v: number | null) => (v == null ? "–" : `${v.toFixed(3)} ${L("ر.ع", "OMR")}`);
  const until = new Date(Date.now() + 4 * 3_600_000 + (Math.min(Math.max(Number(valid) || 7, 1), 60)) * 86_400_000).toISOString().slice(0, 10);
  const chips = <T extends string | number>(field: string, legend: string, now: T, list: [T, string][], set: (v: T) => void) => (
    <fieldset className="a-field"><legend>{legend}</legend><div className="a-tabs a-segs">{list.map(([v, x]) => <label key={v} data-on={v === now || undefined}><input type="radio" name={field} value={v} checked={v === now} onChange={() => { set(v); setPrice(null); }} />{x}</label>)}</div></fieldset>);
  return (
    <form action={action} className="a-duo">
      <section className="a-panel a-form"><h2>{L("العرض", "Proposal")}</h2>
        <label className="a-field"><span>{L("العقار أو طلب المالك", "Property or owner's request")}</span><select name="about" value={about} onChange={(e) => { const x = at(e.target.value); setAbout(x.value); setName(x.owner); setPhone(x.phone); setPurpose(x.purpose); setPrice(null); }}>{owners.map((x) => <option key={x.value} value={x.value}>{x.label[lang]}</option>)}</select></label>
        <div className="a-grid-fields"><label className="a-field"><span>{L("المالك", "Owner")}</span><input name="name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} dir="auto" readOnly={about[0] === "r"} /></label>
          <label className="a-field"><span>{L("رقمه", "Phone")}</span><input name="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required dir="ltr" readOnly={about[0] === "r"} /></label></div>
        {o.report ? <label className="a-toggle"><input type="checkbox" name="withReport" checked={report} onChange={(e) => setReport(e.target.checked)} /><span>{L("إظهار نتائج حملته السابقة", "Show the results of the last campaign")}<br /><small className="a-muted">{o.report.views.toLocaleString("en-US")} {L("مشاهدة", "views")} · {o.report.messages.toLocaleString("en-US")} {L("استفسار", "enquiries")}</small></span></label>
          : <p className="a-muted">{L("لا يوجد تقرير سابق لهذا العقار.", "No past report for this property.")}</p>}
        {chips("purpose", L("الغرض", "Purpose"), purpose, [["sale", L("بيع", "Sale")], ["rent", L("تأجير", "Rent")]], setPurpose)}
        {chips("plan", L("الباقة", "Package"), plan, plans.map((x) => [x.key, x[lang].name]), setPlan)}
        {chips("days", L("المدة", "Duration"), days, periods.map((d) => [d, `${d} ${L("يوما", "days")}`]), setDays)}
        {chips("language", L("لغة المالك", "Owner's language"), to, [["ar", "العربية"], ["en", "English"]], setTo)}
        <label className="a-field"><span>{L("رسالة للمالك (اختياري)", "Message to the owner (optional)")}</span><textarea name="note" rows={3} maxLength={1000} dir="auto" value={note} onChange={(e) => setNote(e.target.value)} placeholder={L("مثال: يسعدنا تسويق عقارك…", "e.g. We would be glad to market your property…")} /></label>
        <div className="a-grid-fields"><label className="a-field"><span>{L("السعر النهائي للمالك (ر.ع)", "Final price for the owner (OMR)")}</span><input name="total" inputMode="decimal" dir="ltr" required value={shown} onChange={(e) => setPrice(e.target.value)} /></label>
          <label className="a-field"><span>{L("العرض صالح (أيام)", "Offer valid for (days)")}</span><input name="validDays" type="number" lang="en" min={1} max={60} dir="ltr" value={valid} onChange={(e) => setValid(e.target.value)} /></label></div>
        <dl className="a-kv"><div><dt>{L("الإنتاج", "Production")}</dt><dd dir="ltr">{omr(offer.production)}</dd></div><div><dt>{L("التسويق والإدارة", "Marketing and management")}</dt><dd dir="ltr">{omr(offer.marketing)}</dd></div>
          {offer.fees > 0 && <div><dt>{L("رسوم الدفع", "Payment fees")}</dt><dd dir="ltr">{omr(offer.fees)}</dd></div>}<div><dt>{L("المحسوب", "Calculated")}</dt><dd dir="ltr">{omr(offer.calculated)}</dd></div>
          <div><dt>{L("المنشور في الموقع", "Published on the website")}</dt><dd dir="ltr">{omr(offer.published)}</dd></div></dl>
        {total != null && offer.calculated != null && total < offer.calculated - 0.0005 && <p className="a-warn">{L("السعر أقل من تكلفتنا المحسوبة.", "The price is below our calculated cost.")}</p>}
        {offer.missing && <p className="a-warn">{L("الحساب غير مكتمل: بعض الرسوم غير مدخلة في المنصات.", "The calculation is incomplete: some fees are not entered in Platforms.")}</p>}
        <p className="a-muted">{L("هذا التفصيل داخلي؛ المالك يرى الباقة والسعر النهائي فقط.", "This breakdown stays inside; the owner sees only the package and the final price.")}</p>
        <div className="a-quick"><button className="a-btn primary" name="send" value="1"><Ic name="send" size={16} />{L("إرسال للمالك", "Send to the owner")}</button><button className="a-btn" name="send" value="0"><Ic name="link" size={16} />{L("إنشاء رابط فقط", "Only make the link")}</button></div>
      </section>
      <section className="a-stack"><h2>{L("ما يراه المالك", "What the owner sees")}</h2>
        <OfferCard lang={to} data={{ title: about[0] === "p" ? o.label[to] : "", purpose, days, plan: p[to].name, features: p[to].features, places: p.places[purpose][to], note, total, until, past: o.report && report ? o.report : null }}><span className="rpt-cta" aria-hidden="true">{to === "ar" ? "موافقة ومتابعة للدفع" : "Accept and continue to payment"}</span></OfferCard></section>
    </form>
  );
}
