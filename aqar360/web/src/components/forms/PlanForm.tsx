"use client";

import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";

import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import { readAttribution, sourceChannel, track } from "@/lib/analytics";
import { type Locale, turnstileSiteKey } from "@/lib/config";
import { PLAN_LOCATIONS } from "@/lib/plan-locations";
import type { PublicPlan } from "@/lib/plans";

import { Turnstile } from "./ContactAndConsent";
import { Check, Field, SelectInput, TextInput } from "./fields";

const T = {
  ar: { property: "عقارك", sale: "بيع", rent: "تأجير", location: "الموقع", find: "ابحث عن المنطقة", howLong: "مدة التسويق", days: "يوم", pick: "اختر الباقة", get: "ماذا تحصل عليه؟", paid: "التسويق المدفوع", also: "إدراج ونشر عضوي",
    summary: "ملخص طلبك", saleOnly: "للبيع فقط", rentOnly: "للإيجار فقط", later: "السعر يظهر حسب عقارك", total: "إجمالي طلبك", omr: "ر.ع", you: "بياناتك", email: "البريد الإلكتروني", own: "أقر بأني مالك العقار أو مفوّض من مالكه", terms: "قرأت وأوافق على", privacy: "اطلعت على", policy: "سياسة الخصوصية",
    offers: "أرغب بالعروض مستقبلا (اختياري)", send: "إرسال الطلب", pay: "تأكيد والانتقال للدفع", choose: "اختر الغرض والمدة والباقة أولا.", done: "استلمنا طلبك", doneText: "سيراجع فريقنا طلبك ويؤكد لك السعر. تابع طلبك من صفحته الخاصة:", number: "رقم الطلب", follow: "متابعة الطلب", desc: "وصف مختصر للعقار", agreementLater: "نرسل لك الاتفاقية والسعر للموافقة عليهما قبل أي دفع." },
  en: { property: "Your property", sale: "Sale", rent: "Rent", location: "Location", find: "Search for the area", howLong: "How long?", days: "days", pick: "Choose a package", get: "What you get", paid: "Paid ads", also: "Also published on",
    summary: "Your order", saleOnly: "sale only", rentOnly: "rent only", later: "The price depends on your property", total: "Your total", omr: "OMR", you: "Your details", email: "Email", own: "I own this property or am authorised by its owner", terms: "I have read and accept the", privacy: "I have read the", policy: "privacy policy",
    offers: "I would like to receive offers (optional)", send: "Send the order", pay: "Confirm and continue to payment", choose: "Choose sale or rent, the period and a package first.", done: "We received your order", doneText: "Our team will review it and confirm the price. Follow your order on its private page:", number: "Order number", follow: "Follow the order", desc: "Short description", agreementLater: "We will send you the agreement and the price to accept before any payment." },
};
const tick = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const Step = ({ n, title }: { n: number; title: string }) => <div className="mkst"><span className="n">{n}</span><h3>{title}</h3></div>;
type Agreement = { id: number; title: string } | null;
type Done = { order_number: string; order_url: string; payment_url: string | null };

/** Interim order form for the marketing packages (client brief V5) until the final design arrives. Nothing is chosen in advance. */
export function PlanForm({ lang, dict, plans, types, agreements, captcha }: { lang: Locale; dict: Dictionary; plans: PublicPlan[]; types: string[];
  agreements: { sale: Agreement; rent: Agreement }; captcha: boolean }) {
  const t = T[lang];
  const f = dict.form;
  const [purpose, setPurpose] = useState<"" | "sale" | "rent">("");
  const [days, setDays] = useState(0);
  const [plan, setPlan] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>();
  const [done, setDone] = useState<Done | null>(null);
  const key = useRef("");
  const agreement = purpose ? agreements[purpose] : null;
  const priceOf = (p: PublicPlan) => p.prices.find((x) => x.purpose === purpose && x.days === days)?.total ?? null;
  const picked = plans.find((p) => p.key === plan);
  const total = picked ? priceOf(picked) : null;
  const only = (c: { name: string; only?: string }) => (c.only ? `${c.name} (${c.only === "sale" ? t.saleOnly : t.rentOnly})` : c.name);
  const list = (cs: PublicPlan["paid"]) => cs.filter((c) => !purpose || !c.only || c.only === purpose).map((c) => (purpose ? c.name : only(c))).join(lang === "ar" ? "، " : ", ");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!purpose || !days || !plan) { setError(t.choose); return; }
    const d = new FormData(e.currentTarget);
    const s = (k: string) => String(d.get(k) ?? "").trim();
    const typed = s("location").toLowerCase();
    const place = PLAN_LOCATIONS.find(([, ar, en]) => ar === s("location") || en.toLowerCase() === typed);
    key.current ||= crypto.randomUUID();
    const attribution = readAttribution();
    setBusy(true); setError(""); setErrors(undefined);
    try {
      const res = await fetch("/api/plans/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        plan, purpose, days, language: lang, property_type: s("property_type"), location: place?.[0] ?? "other", ...(place && place[0] !== "other" ? {} : { location_other: s("location") }),
        asking_price: Number(s("asking_price")), description: s("description"), full_name: s("full_name"), phone: s("phone"), email: s("email"),
        ownership_declaration: d.get("ownership") === "on", privacy_accepted: d.get("privacy") === "on", marketing_consent: d.get("offers") === "on",
        ...(agreement && d.get("terms") === "on" ? { terms_id: agreement.id } : {}), ...attribution, source_channel: sourceChannel(attribution), idempotency_key: key.current,
        ...(d.get("cf-turnstile-response") ? { captcha_token: String(d.get("cf-turnstile-response")) } : {}) }) });
      const json = await res.json();
      if (!json.ok) { setError(json.error?.message || f.unknownError); setErrors(json.error?.fields ?? undefined); return; }
      track("request_submit", { request_type: "plan" });
      if (json.data.payment_url) { window.location.href = json.data.payment_url; return; }
      setDone(json.data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { setError(f.unknownError); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="form-success" role="status"><h2>{t.done}</h2><p>{t.number}: <span className="request-number" dir="ltr">{done.order_number}</span></p>
        <p>{t.doneText}</p><p><a className="btn primary" href={done.order_url}>{t.follow}</a></p></div>
    );
  }
  return (
    <form className="intake mk" onSubmit={submit}>
      <Step n={1} title={t.property} />
      <div className="choices" role="radiogroup" aria-label={t.property}>
        {(["sale", "rent"] as const).map((v) => <label className="choice" key={v}><input type="radio" name="purpose" value={v} checked={purpose === v} onChange={() => setPurpose(v)} /><span>{t[v]}</span></label>)}
      </div>
      <div className="fields three">
        <SelectInput name="property_type" label={f.propertyType} errors={errors} required placeholder={f.select} options={types} labelOf={(v) => optionLabel(dict, v)} />
        <Field name="location" label={t.location} errors={errors?.location_other ? { ...errors, location: errors.location_other } : errors}>
          <input id="location" name="location" list="plan-places" placeholder={t.find} required maxLength={120} autoComplete="off" />
          <datalist id="plan-places">{PLAN_LOCATIONS.filter(([v]) => v !== "other").map(([v, ar, en]) => <option key={v} value={lang === "ar" ? ar : en} />)}</datalist>
        </Field>
        <Field name="asking_price" label={`${purpose === "rent" ? dict.site.mk.monthlyRent : dict.site.mk.askingPrice} (${t.omr})`} errors={errors}>
          <input id="asking_price" name="asking_price" type="number" min={1} step="any" inputMode="decimal" required /></Field>
      </div>
      <Field name="description" label={t.desc} errors={errors}><input id="description" name="description" maxLength={2000} /></Field>

      <Step n={2} title={t.howLong} />
      <div className="choices" role="radiogroup" aria-label={t.howLong}>
        {[30, 60, 90].map((v) => <label className="choice" key={v}><input type="radio" name="days" value={v} checked={days === v} onChange={() => setDays(v)} /><span>{v} {t.days}</span></label>)}
      </div>

      <Step n={3} title={t.pick} />
      <div className="pkgs2" role="radiogroup" aria-label={t.pick}>
        {plans.map((p) => {
          const price = purpose && days ? priceOf(p) : null;
          return (
            <button key={p.key} type="button" role="radio" aria-checked={plan === p.key} className={plan === p.key ? "pk2 on" : "pk2"} onClick={() => setPlan(p.key)}>
              <span className="pkr" /><b>{p.name}</b><span className="pkp">{p.tagline}</span>
              <ul>{p.features.map((x) => <li key={x}>{tick}<span>{x}</span></li>)}</ul>
              {p.paid.length > 0 && <span className="fine" style={{ marginTop: 10 }}><strong>{t.paid}:</strong> {list(p.paid)}</span>}
              {p.published_on.length > 0 && <span className="fine" style={{ marginTop: 6 }}><strong>{t.also}:</strong> {list(p.published_on)}</span>}
              <span style={{ marginTop: "auto", paddingTop: 14, fontWeight: 600 }}>{price != null ? `${price} ${t.omr}` : t.later}</span>
            </button>
          );
        })}
      </div>

      <Step n={4} title={t.you} />
      <div className="fields">
        <TextInput name="full_name" label={f.fullName} errors={errors} required autoComplete="name" />
        <TextInput name="phone" label={f.phone} errors={errors} required type="tel" inputMode="tel" autoComplete="tel" hint={f.phoneHint} dir="ltr" />
        <TextInput name="email" label={t.email} errors={errors} required type="email" autoComplete="email" dir="ltr" />
      </div>
      <Check name="ownership" label={t.own} errors={errors} required />
      {agreement ? <Check name="terms" required errors={errors?.terms_id ? { terms: errors.terms_id } : errors} label={<>{t.terms} <Link href={`/${lang}/market-my-property/agreement/${purpose}`} target="_blank">{agreement.title}</Link></>} />
        : <p className="muted">{t.agreementLater}</p>}
      <Check name="privacy" required errors={errors} label={<>{t.privacy} <Link href={`/${lang}/legal/privacy`} target="_blank">{t.policy}</Link></>} />
      <Check name="offers" errors={errors} label={t.offers} />
      {captcha && turnstileSiteKey && <Turnstile />}
      {purpose && days > 0 && picked && <p className="mksum" role="status">{t.summary}: {picked.name} · {t[purpose]} · {days} {t.days}{total != null && <> · {t.total}: <strong>{total} {t.omr}</strong></>}</p>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={busy}>{busy ? f.submitting : total != null && agreement ? t.pay : t.send}</button>
    </form>
  );
}
