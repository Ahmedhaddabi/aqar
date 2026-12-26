"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { Money, RialSign } from "@/components/site/art";
import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import { readAttribution, sourceChannel, track } from "@/lib/analytics";
import { type Locale, turnstileSiteKey } from "@/lib/config";
import type { FormConfig } from "@/lib/content";
import { formatters } from "@/lib/format";
import { PLAN_LOCATIONS } from "@/lib/plan-locations";
import type { PublicPlan } from "@/lib/plans";

import { Turnstile } from "./ContactAndConsent";
import { Check, Field, SelectInput, TextInput } from "./fields";
import { FormSuccess } from "./FormStates";
import { Place } from "./Place";
import { CHANNEL_MARKS, PLATFORM_MARKS } from "./platform-marks";
import type { Result } from "./useIntakeForm";

type Agreement = { id: number; title: string } | null;
const DAYS = [30, 60, 90];
const tick = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const Step = ({ n, title }: { n: number; title: string }) => <div className="mkst"><span className="n">{n}</span><h3>{title}</h3></div>;

/** "Market my property": the look of the design handoff, the steps of the client's brief V5. The property, how long, one of three packages (each with its
 *  own platforms; nothing is chosen in advance) and the owner's details. A price shows only once it is published. */
export function MarketForm({ lang, dict, config, plans, agreements }: { lang: Locale; dict: Dictionary; config: FormConfig; plans: PublicPlan[]; agreements: { sale: Agreement; rent: Agreement } }) {
  const f = dict.form;
  const t = dict.site.mk;
  const fmt = formatters(lang);
  const [purpose, setPurpose] = useState<"" | "sale" | "rent">("");
  const [days, setDays] = useState(0);
  const [plan, setPlan] = useState("");
  const [content, setContent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>();
  const [done, setDone] = useState<Result | null>(null);
  const key = useRef("");
  const types = config.options["Aqar Opportunity Intake"].property_type.filter((x) => x !== "Project");
  const picked = plans.find((p) => p.key === plan);
  const agreement = purpose && !content ? agreements[purpose] : null;
  const totalOf = (p: PublicPlan) => p.prices.find((x) => x.purpose === purpose && x.days === days)?.total ?? null;
  const total = picked && !content ? totalOf(picked) : null;
  const here = (list: PublicPlan["paid"]) => list.filter((c) => !c.only || c.only === purpose);

  // "Let us rent it out for you" on the calculators page opens the form on Let.
  useEffect(() => { if (new URLSearchParams(window.location.search).get("request_type") === "Let") setPurpose("rent"); }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const missing = !content && !days ? t.chooseDays : !plan ? t.choosePlan : "";
    if (missing) { setError(missing); return; }
    const d = new FormData(e.currentTarget), s = (k: string) => String(d.get(k) ?? "").trim();
    const name = config.areas.find((a) => a.id === s("area"))?.name, location = PLAN_LOCATIONS.find(([, ar, en]) => ar === name || en === name)?.[0] ?? "other";
    key.current ||= crypto.randomUUID();
    const attribution = readAttribution();
    const common = { language: lang, property_type: s("property_type"), asking_price: Number(s("asking_price")) || undefined, full_name: s("full_name"), phone: s("phone"), email: s("email"),
      privacy_accepted: d.get("privacy") === "on", marketing_consent: d.get("offers") === "on", ...attribution, source_channel: sourceChannel(attribution), idempotency_key: key.current,
      ...(s("cf-turnstile-response") ? { captcha_token: s("cf-turnstile-response") } : {}) };
    const [url, body] = content
      ? ["/api/forms/property", { ...common, request_type: "Content Only", area: s("area"), location_details: s("location_details") || undefined, accuracy_declaration: true, description: [`${t.content} (${picked?.name})`, s("description")].filter(Boolean).join("\n") }]
      : ["/api/plans/orders", { ...common, plan, purpose, days, location, ...(location === "other" ? { location_other: s("location_details") } : {}), description: s("description"), ownership_declaration: d.get("ownership") === "on",
        ...(agreement && d.get("terms") === "on" ? { terms_id: agreement.id } : {}) }];
    setBusy(true); setError(""); setErrors(undefined);
    try {
      const res = await fetch(url as string, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!json.ok) {
        const { location_other: other, terms_id: terms, ...fields } = (json.error?.fields ?? {}) as Record<string, string>;
        setError(json.error?.code === "rate_limited" ? f.rateLimited : json.error?.message || f.unknownError);
        setErrors({ ...fields, ...(other ? { location_details: other } : {}), ...(terms ? { terms } : {}) });
        return;
      }
      track("request_submit", { request_type: content ? "content" : "plan" });
      if (json.data.payment_url) { window.location.href = json.data.payment_url; return; }
      setDone(content ? json.data : { request_number: json.data.order_number, status: "", order_url: json.data.order_url });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { setError(f.unknownError); } finally { setBusy(false); }
  }

  if (done) return <FormSuccess lang={lang} dict={dict} result={done} />;
  return (
    <form className="intake mk" onSubmit={submit}>
      <Step n={1} title={t.property} />
      {!content && <div className="choices" role="radiogroup" aria-label={t.property}>
        {([["sale", t.sell], ["rent", t.let]] as const).map(([v, l]) => (
          <label className="choice" key={v}><input type="radio" name="purpose" value={v} required checked={purpose === v} onChange={() => setPurpose(v)} /><span>{l}</span></label>
        ))}
      </div>}
      <div className="fields">
        <SelectInput name="property_type" label={f.propertyType} errors={errors} required placeholder={f.select} options={types} labelOf={(v) => optionLabel(dict, v)} />
        <Place lang={lang} dict={dict} config={config} errors={errors} />
      </div>
      <div className="fields">
        <Field name="asking_price" label={<span className="lt">{purpose === "rent" ? t.monthlyRent : t.askingPrice} <RialSign label={dict.site.card.omr} /></span>} errors={errors}>
          <input id="asking_price" name="asking_price" type="number" lang="en" min={1} step="any" inputMode="decimal" required={!content} />
        </Field>
        <Field name="description" label={t.describe} errors={errors}><input id="description" name="description" maxLength={1500} placeholder={t.describeHint} /></Field>
      </div>

      {!content && <><Step n={2} title={t.howLong} />
        <div className="dtl three" role="radiogroup" aria-label={t.howLong} style={{ ["--p" as string]: `${days ? DAYS.indexOf(days) * 50 : 0}%` }}>
          <div className="tlbar"><i /></div>
          {DAYS.map((v) => (
            <button key={v} type="button" role="radio" aria-checked={days === v} className={days === v ? "on" : undefined} onClick={() => { setDays(v); setError(""); }}><b /><span>{v} {t.days}</span></button>
          ))}
        </div></>}

      <Step n={content ? 2 : 3} title={t.pick} />
      <div className="pkgs2" role="radiogroup" aria-label={t.pick} id="packages">
        {plans.map((p) => {
          const price = content ? null : totalOf(p), ads = here(p.paid).flatMap((c) => CHANNEL_MARKS[c.key] ?? [c.name]);
          return (
            <button key={p.key} type="button" role="radio" aria-checked={plan === p.key} className={plan === p.key ? "pk2 on" : "pk2"} onClick={() => { setPlan(p.key); setError(""); }}>
              <span className="pkr" /><b>{p.name}</b><span className="pkp">{p.tagline}</span>
              <ul>{p.features.map((x) => <li key={x}>{tick}<span>{x}</span></li>)}</ul>
              {!content && ads.length > 0 && <span className="pka"><small>{t.adsOn}</small><span>{ads.map((m) => (
                <i key={m} role="img" aria-label={m} title={m} style={{ ["--c" as string]: PLATFORM_MARKS[m]?.c }}>{PLATFORM_MARKS[m]?.d ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PLATFORM_MARKS[m].d!} /></svg> : PLATFORM_MARKS[m]?.t ?? m.slice(0, 2)}</i>))}</span></span>}
              <span className="pkt">{price != null ? <Money amount={fmt.amount(price)} label={dict.site.card.omr} /> : t.later}</span>
            </button>
          );
        })}
      </div>
      {!content && picked && here(picked.published_on).length > 0 && <p className="fine" style={{ margin: "14px 0 0" }}>{t.alsoOn}: {here(picked.published_on).map((c) => c.name).join(lang === "ar" ? "، " : ", ")}</p>}
      <div className="mkonly"><label className="check"><input type="checkbox" checked={content} onChange={(e) => { setContent(e.target.checked); setErrors(undefined); setError(""); }} />
        <span>{t.content}{content && <><br /><small className="muted">{t.contentHelp}</small></>}</span></label></div>

      <Step n={content ? 3 : 4} title={t.details} />
      <div className="fields">
        <TextInput name="full_name" label={f.fullName} errors={errors} required autoComplete="name" />
        <TextInput name="phone" label={f.phone} errors={errors} required type="tel" inputMode="tel" autoComplete="tel" placeholder="+968 9XXXXXXX" dir="ltr" />
        <TextInput name="email" label={f.email} errors={errors} required type="email" autoComplete="email" dir="ltr" />
      </div>
      {!content && <Check name="ownership" label={t.own} errors={errors} required />}
      {!content && (agreement ? <Check name="terms" required errors={errors} label={<>{t.terms} <Link href={`/${lang}/market-my-property/agreement/${purpose}`} target="_blank">{agreement.title}</Link></>} />
        : purpose && <p className="fine">{t.agreementLater}</p>)}
      <Check name="privacy" required errors={errors} label={<>{t.privacy} <Link href={`/${lang}/legal/privacy`} target="_blank">{f.privacyLink}</Link></>} />
      <Check name="offers" errors={errors} label={t.offers} />
      {config.captcha_required && turnstileSiteKey && <Turnstile />}
      {picked && purpose && days > 0 && !content && <p className="mkbill" role="status"><span>{t.summary}: {picked.name} · {purpose === "sale" ? t.sell : t.let} · {days} {t.days}</span>
        {total != null && <span>{t.total}: <strong><Money amount={fmt.amount(total)} label={dict.site.card.omr} /></strong></span>}</p>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={busy}>{busy ? f.submitting : total != null && agreement ? t.pay : f.submit}</button>
    </form>
  );
}
