"use client";

import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";

import { RialSign } from "@/components/site/art";
import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import { readAttribution, sourceChannel, track } from "@/lib/analytics";
import { type Locale, turnstileSiteKey } from "@/lib/config";
import { PLAN_LOCATIONS } from "@/lib/plan-locations";
import type { PublicPlan } from "@/lib/plans";

import { Turnstile } from "./ContactAndConsent";
import { Check, Field, SelectInput, TextInput } from "./fields";
import { FormSuccess } from "./FormStates";
import { Place } from "./MarketForms";
import { CHANNEL_MARKS, PLATFORM_MARKS } from "./platform-marks";
import type { Result } from "./useIntakeForm";

const T = {
  ar: { property: "عقارك", location: "الموقع", find: "ابحث عن المنطقة", howLong: "مدة التسويق", days: "يوم", pick: "اختر الباقة",
    summary: "ملخص طلبك", later: "السعر يظهر حسب عقارك", total: "إجمالي طلبك", omr: "ر.ع", you: "بياناتك", email: "البريد الإلكتروني", own: "أقر بأني مالك العقار أو مفوّض من مالكه", terms: "قرأت وأوافق على", privacy: "اطلعت على", policy: "سياسة الخصوصية",
    offers: "أرغب بالعروض مستقبلا (اختياري)", send: "إرسال الطلب", pay: "تأكيد والانتقال للدفع", done: "استلمنا طلبك", doneText: "سيراجع فريقنا طلبك ويؤكد لك السعر. تابع طلبك من صفحته الخاصة:", number: "رقم الطلب", follow: "متابعة الطلب", desc: "وصف مختصر للعقار", agreementLater: "نرسل لك الاتفاقية والسعر للموافقة عليهما قبل أي دفع.",
    where: "أين نسوّقه؟", whereNote: "حسب الباقة", wherePick: "اختر الباقة لترى المنصات التي نسوّق عقارك عليها. ندير الإعلانات عنك.", whereOn: "المنصات المضيئة ضمن باقتك. ندير الإعلانات عنك.", ad: "إعلان مدفوع", content: "صور وفيديو فقط، بدون تسويق", contentHelp: "نصوّر عقارك ونسلّمك المحتوى. يؤكد لك فريقنا السعر والموعد.", choosePlan: "اختر الباقة أولا.", choosePurpose: "اختر بيع أو تأجير أولا.", chooseDays: "اختر المدة أولا." },
  en: { property: "Your property", location: "Location", find: "Search for the area", howLong: "How long?", days: "days", pick: "Choose a package",
    summary: "Your order", later: "The price depends on your property", total: "Your total", omr: "OMR", you: "Your details", email: "Email", own: "I own this property or am authorised by its owner", terms: "I have read and accept the", privacy: "I have read the", policy: "privacy policy",
    offers: "I would like to receive offers (optional)", send: "Send the order", pay: "Confirm and continue to payment", done: "We received your order", doneText: "Our team will review it and confirm the price. Follow your order on its private page:", number: "Order number", follow: "Follow the order", desc: "Short description", agreementLater: "We will send you the agreement and the price to accept before any payment.",
    where: "Where?", whereNote: "Set by the package", wherePick: "Choose a package to see where we market your property. We run the ads for you.", whereOn: "The highlighted platforms are in your package. We run the ads for you.", ad: "Paid ads", content: "Photos and video only, without marketing", contentHelp: "We film your property and hand you the content. Our team confirms the price and the date.", choosePlan: "Choose a package first.", choosePurpose: "Choose sell or let first.", chooseDays: "Choose how long first." },
};
const tick = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const Step = ({ n, title, note }: { n: number; title: string; note?: string }) => <div className="mkst"><span className="n">{n}</span><h3>{title}</h3>{note && <em className="fine">{note}</em>}</div>;
type Agreement = { id: number; title: string } | null;
type Done = { order_number: string; order_url: string; payment_url: string | null };

/** "Market my property" as one form (website design, 2026-12-23) on the marketing packages of client brief V5: nothing is chosen in
 *  advance, the platforms come with the package, and a price shows only once it is published. "Photos and video only" goes to the team as a content request. */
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
  const [content, setContent] = useState(false);
  const [asked, setAsked] = useState<Result | null>(null);
  const key = useRef("");
  const agreement = purpose ? agreements[purpose] : null;
  const priceOf = (p: PublicPlan) => p.prices.find((x) => x.purpose === purpose && x.days === days)?.total ?? null;
  const picked = plans.find((p) => p.key === plan);
  const total = picked ? priceOf(picked) : null;
  const channels = [...new Map(plans.flatMap((p) => [...p.paid, ...p.published_on]).map((c) => [c.key, c.name])).entries()];
  const has = (list: PublicPlan["paid"] | undefined, k: string) => !!list?.some((c) => c.key === k && (!purpose || !c.only || c.only === purpose));
  const word = { sale: dict.site.mk.sell, rent: dict.site.mk.let };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const missing = !content && !purpose ? t.choosePurpose : !content && !days ? t.chooseDays : !plan ? t.choosePlan : "";
    if (missing) { setError(missing); return; }
    const d = new FormData(e.currentTarget);
    const s = (k: string) => String(d.get(k) ?? "").trim();
    const typed = s("location").toLowerCase();
    const place = PLAN_LOCATIONS.find(([, ar, en]) => ar === s("location") || en.toLowerCase() === typed);
    key.current ||= crypto.randomUUID();
    const attribution = readAttribution();
    setBusy(true); setError(""); setErrors(undefined);
    try {
      const captchaToken = d.get("cf-turnstile-response") ? { captcha_token: String(d.get("cf-turnstile-response")) } : {};
      if (content) {
        const res = await fetch("/api/forms/property", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          language: lang, request_type: "Content Only", property_type: s("property_type"), governorate: s("governorate"), location_details: s("wilayat") || undefined, asking_price: Number(s("asking_price")) || undefined,
          description: [`Photos and video only (${picked?.name})`, s("description")].filter(Boolean).join("\n"), full_name: s("full_name"), phone: s("phone"), email: s("email") || undefined,
          accuracy_declaration: true, privacy_accepted: d.get("privacy") === "on", marketing_consent: d.get("offers") === "on", ...attribution, source_channel: sourceChannel(attribution), idempotency_key: key.current, ...captchaToken }) });
        const json = await res.json();
        if (!json.ok) { setError(json.error?.message || f.unknownError); setErrors(json.error?.fields ?? undefined); return; }
        track("request_submit", { request_type: "content" });
        setAsked(json.data);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      const res = await fetch("/api/plans/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        plan, purpose, days, language: lang, property_type: s("property_type"), location: place?.[0] ?? "other", ...(place && place[0] !== "other" ? {} : { location_other: s("location") }),
        asking_price: Number(s("asking_price")), description: s("description"), full_name: s("full_name"), phone: s("phone"), email: s("email"),
        ownership_declaration: d.get("ownership") === "on", privacy_accepted: d.get("privacy") === "on", marketing_consent: d.get("offers") === "on",
        ...(agreement && d.get("terms") === "on" ? { terms_id: agreement.id } : {}), ...attribution, source_channel: sourceChannel(attribution), idempotency_key: key.current,
        ...captchaToken }) });
      const json = await res.json();
      if (!json.ok) { setError(json.error?.message || f.unknownError); setErrors(json.error?.fields ?? undefined); return; }
      track("request_submit", { request_type: "plan" });
      if (json.data.payment_url) { window.location.href = json.data.payment_url; return; }
      setDone(json.data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { setError(f.unknownError); } finally { setBusy(false); }
  }

  if (asked) return <FormSuccess lang={lang} dict={dict} result={asked} />;
  if (done) {
    return (
      <div className="form-success" role="status"><h2>{t.done}</h2><p>{t.number}: <span className="request-number" dir="ltr">{done.order_number}</span></p>
        <p>{t.doneText}</p><p><a className="btn primary" href={done.order_url}>{t.follow}</a></p></div>
    );
  }
  return (
    <form className="intake mk" onSubmit={submit}>
      <Step n={1} title={t.property} />
      {!content && <div className="choices" role="radiogroup" aria-label={t.property}>
        {(["sale", "rent"] as const).map((v) => <label className="choice" key={v}><input type="radio" name="purpose" value={v} checked={purpose === v} onChange={() => setPurpose(v)} /><span>{word[v]}</span></label>)}
      </div>}
      <div className="fields three">
        <SelectInput name="property_type" label={f.propertyType} errors={errors} required placeholder={f.select} options={types} labelOf={(v) => optionLabel(dict, v)} />
        {content ? <Place lang={lang} dict={dict} errors={errors} /> : <>
          <Field name="location" label={t.location} errors={errors?.location_other ? { ...errors, location: errors.location_other } : errors}>
            <input id="location" name="location" list="plan-places" placeholder={t.find} required maxLength={120} autoComplete="off" />
            <datalist id="plan-places">{PLAN_LOCATIONS.filter(([v]) => v !== "other").map(([v, ar, en]) => <option key={v} value={lang === "ar" ? ar : en} />)}</datalist>
          </Field>
          <Field name="asking_price" label={purpose === "rent" ? dict.site.mk.monthlyRent : dict.site.mk.askingPrice} errors={errors}>
            <div className="u"><input id="asking_price" name="asking_price" type="number" min={1} step="any" inputMode="decimal" required /><em><RialSign label={dict.site.card.omr} /></em></div></Field></>}
      </div>
      <Field name="description" label={dict.site.mk.describe} errors={errors}><input id="description" name="description" maxLength={2000} placeholder={dict.site.mk.describeHint} /></Field>

      {!content && <><Step n={2} title={t.howLong} />
      <div className="dtl three" role="radiogroup" aria-label={t.howLong} style={{ ["--p" as string]: `${days ? days / 30 * 50 - 50 : 0}%` }}>
        <div className="tlbar"><i /></div>
        {[30, 60, 90].map((v) => <button key={v} type="button" role="radio" aria-checked={days === v} className={days === v ? "on" : undefined} onClick={() => setDays(v)}><b /><span>{v} {t.days}</span></button>)}
      </div></>}

      <Step n={content ? 2 : 3} title={t.pick} />
      <div className="pkgs2" role="radiogroup" aria-label={t.pick}>
        {plans.map((p) => {
          const price = !content && purpose && days ? priceOf(p) : null;
          return (
            <button key={p.key} type="button" role="radio" aria-checked={plan === p.key} className={plan === p.key ? "pk2 on" : "pk2"} onClick={() => setPlan(p.key)}>
              <span className="pkr" /><b>{p.name}</b><span className="pkp">{p.tagline}</span>
              <ul>{p.features.map((x) => <li key={x}>{tick}<span>{x}</span></li>)}</ul>
              <span className="pkt">{price != null ? `${price} ${t.omr}` : t.later}</span>
            </button>
          );
        })}
      </div>
      <div className="mkonly"><label className="check"><input type="checkbox" checked={content} onChange={(e) => { setContent(e.target.checked); setErrors(undefined); setError(""); }} /><span>{t.content}{content && <><br /><small className="muted">{t.contentHelp}</small></>}</span></label></div>

      {!content && <><Step n={4} title={t.where} note={t.whereNote} />
      <div className="plat2">
        {channels.flatMap(([k, name]) => (CHANNEL_MARKS[k] ?? [""]).map((m) => {
          const mark = PLATFORM_MARKS[m] ?? { c: "#86868b", d: null, t: name.slice(0, 2).toUpperCase() };
          const paid = has(picked?.paid, k), on = paid || has(picked?.published_on, k);
          return <span key={k + m} className={on ? "pl on" : "pl"} data-v={m} style={{ ["--c" as string]: mark.c }}><i>{mark.d ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={mark.d} /></svg> : mark.t}</i>
            <span>{CHANNEL_MARKS[k]?.length === 1 || !m ? name : dict.site.mk.platforms.find(([v]) => v === m)?.[1] ?? m}{paid && <><br /><small>{t.ad}</small></>}</span></span>;
        }))}
      </div>
      <p className="fine" role="status" style={{ margin: "16px 0 0" }}>{picked ? t.whereOn : t.wherePick}</p></>}

      <Step n={content ? 3 : 5} title={t.you} />
      <div className="fields">
        <TextInput name="full_name" label={f.fullName} errors={errors} required autoComplete="name" />
        <TextInput name="phone" label={f.phone} errors={errors} required type="tel" inputMode="tel" autoComplete="tel" hint={f.phoneHint} dir="ltr" />
        <TextInput name="email" label={t.email} errors={errors} required={!content} type="email" autoComplete="email" dir="ltr" />
      </div>
      {!content && <Check name="ownership" label={t.own} errors={errors} required />}
      {content ? null : agreement ? <Check name="terms" required errors={errors?.terms_id ? { terms: errors.terms_id } : errors} label={<>{t.terms} <Link href={`/${lang}/market-my-property/agreement/${purpose}`} target="_blank">{agreement.title}</Link></>} />
        : <p className="muted">{t.agreementLater}</p>}
      <Check name="privacy" required errors={errors} label={<>{t.privacy} <Link href={`/${lang}/legal/privacy`} target="_blank">{t.policy}</Link></>} />
      <Check name="offers" errors={errors} label={t.offers} />
      {captcha && turnstileSiteKey && <Turnstile />}
      {!content && purpose && days > 0 && picked && <p className="mkbill" role="status"><span>{t.summary}: {picked.name} · {word[purpose]} · {days} {t.days}</span>{total != null && <span>{t.total}: <strong>{total} {t.omr}</strong></span>}</p>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={busy}>{busy ? f.submitting : !content && total != null && agreement ? t.pay : t.send}</button>
    </form>
  );
}
