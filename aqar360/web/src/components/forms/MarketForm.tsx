"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { Money, RialSign } from "@/components/site/art";
import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import { readAttribution, sourceChannel, track } from "@/lib/analytics";
import { type Locale, turnstileSiteKey } from "@/lib/config";
import type { FormConfig } from "@/lib/content";
import { formatters } from "@/lib/format";

import { ApprovedTerms, Turnstile } from "./ContactAndConsent";
import { Check, Field, SelectInput, TextInput } from "./fields";
import { FormSuccess } from "./FormStates";
import { Place } from "./Place";
import { PLATFORM_MARKS } from "./platform-marks";
import type { Result } from "./useIntakeForm";

/** `prices`: only what is published (Admin → Marketing packages); without one the card says "to be confirmed". */
export type PackageCard = { key: string; name: string; features: string[]; prices: { purpose: "sale" | "rent"; total: number }[] };

const tick = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const Step = ({ n, title, note, id }: { n: number; title: string; note?: string; id?: string }) => (
  <div className="mkst" id={id}><span className="n">{n}</span><h3>{title}</h3>{note && <em className="fine">{note}</em>}</div>
);

/** "Market my property" (design handoff): the property, how long, where, an optional package and two contact fields, in one request. */
export function MarketForm({ lang, dict, config, packages }: { lang: Locale; dict: Dictionary; config: FormConfig; packages: PackageCard[] }) {
  const f = dict.form;
  const t = dict.site.mk;
  const fmt = formatters(lang);
  const [purpose, setPurpose] = useState<"sale" | "rent">("sale");
  const [duration, setDuration] = useState("1m");
  const [platforms, setPlatforms] = useState<string[]>(["AQAR website", "Instagram"]);
  const [pkg, setPkg] = useState(packages.find((p) => p.key === "advanced")?.key ?? "");
  const [warn, setWarn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>();
  const [done, setDone] = useState<Result | null>(null);
  const where = useRef<HTMLDivElement>(null);
  const key = useRef("");
  const types = config.options["Aqar Opportunity Intake"].property_type.filter((x) => x !== "Project");
  const step = t.durations.findIndex(([v]) => v === duration);

  // "Let us rent it out for you" on the calculators page opens the form on Let.
  useEffect(() => { if (new URLSearchParams(window.location.search).get("request_type") === "Let") setPurpose("rent"); }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!platforms.length) { setWarn(true); where.current?.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    const d = new FormData(e.currentTarget);
    const s = (k: string) => String(d.get(k) ?? "").trim();
    key.current ||= crypto.randomUUID();
    const attribution = readAttribution();
    setBusy(true); setError(""); setErrors(undefined);
    try {
      const res = await fetch("/api/market", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        language: lang, purpose, duration, platforms, package: pkg || undefined, property_type: s("property_type"), governorate: s("governorate"), wilayat: s("wilayat") || undefined,
        asking_price: s("asking_price") ? Number(s("asking_price")) : undefined, description: s("description") || undefined, full_name: s("full_name"), phone: s("phone"),
        accuracy_declaration: d.get("accuracy_declaration") === "on", ...attribution, source_channel: sourceChannel(attribution), idempotency_key: key.current,
        ...(s("cf-turnstile-response") ? { captcha_token: s("cf-turnstile-response") } : {}) }) });
      const json = await res.json();
      if (!json.ok) { setError(json.error?.code === "rate_limited" ? f.rateLimited : json.error?.message || f.unknownError); setErrors(json.error?.fields ?? undefined); return; }
      track("request_submit", { request_type: "property" });
      setDone(json.data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { setError(f.unknownError); } finally { setBusy(false); }
  }

  if (done) return <FormSuccess lang={lang} dict={dict} result={done} />;
  return (
    <form className="intake mk" onSubmit={submit}>
      <Step n={1} title={t.property} />
      <div className="choices" role="radiogroup" aria-label={t.property}>
        {([["sale", t.sell], ["rent", t.let]] as const).map(([v, l]) => (
          <label className="choice" key={v}><input type="radio" name="purpose" value={v} checked={purpose === v} onChange={() => setPurpose(v)} /><span>{l}</span></label>
        ))}
      </div>
      <div className="fields three">
        <SelectInput name="property_type" label={f.propertyType} errors={errors} required placeholder={f.select} options={types} labelOf={(v) => optionLabel(dict, v)} />
        <Place lang={lang} dict={dict} errors={errors} />
      </div>
      <div className="fields">
        <Field name="asking_price" label={<span className="lt">{purpose === "rent" ? t.monthlyRent : t.askingPrice} <RialSign label={dict.site.card.omr} /></span>} errors={errors}>
          <input id="asking_price" name="asking_price" type="number" min={0} step="any" inputMode="decimal" />
        </Field>
        <Field name="description" label={t.describe} errors={errors}><input id="description" name="description" maxLength={1500} placeholder={t.describeHint} /></Field>
      </div>

      <Step n={2} title={t.howLong} />
      <div className="dtl" role="radiogroup" aria-label={t.howLong} style={{ ["--p" as string]: `${(step / (t.durations.length - 1)) * 100}%` }}>
        <div className="tlbar"><i /></div>
        {t.durations.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={duration === v} className={duration === v ? "on" : undefined} onClick={() => setDuration(v)}><b /><span>{l}</span></button>
        ))}
      </div>

      <Step n={3} title={t.where} note={t.chooseAll} />
      <div className="plat2" ref={where} role="group" aria-label={t.where}>
        {t.platforms.map(([v, l]) => {
          const mark = PLATFORM_MARKS[v];
          const on = platforms.includes(v);
          return (
            <button key={v} type="button" aria-pressed={on} className={on ? "on" : undefined} data-v={v} style={{ ["--c" as string]: mark?.c }}
              onClick={() => { setPlatforms(on ? platforms.filter((x) => x !== v) : [...platforms, v]); setWarn(false); }}>
              <i>{mark?.d ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={mark.d} /></svg> : mark?.t}</i><span>{l}</span>
            </button>
          );
        })}
      </div>
      {warn && <p className="mksum warn" role="alert">{t.pickOne}</p>}

      {packages.length > 0 && <>
        <Step n={4} title={t.contentPackage} note={t.optional} id="packages" />
        <div className="pkgs2" role="group" aria-label={t.contentPackage}>
          {packages.map((p) => {
            const prices = p.prices.filter((x) => x.purpose === purpose).map((x) => x.total);
            return (
              <button key={p.key} type="button" aria-pressed={pkg === p.key} className={pkg === p.key ? "pk2 on" : "pk2"} onClick={() => setPkg(pkg === p.key ? "" : p.key)}>
                <span className="pkr" /><b>{p.name}</b>
                <span className="pkp">{prices.length ? <span className="lt">{t.from} <Money amount={fmt.amount(Math.min(...prices))} label={dict.site.card.omr} /></span> : t.tbd}</span>
                <ul>{p.features.map((x) => <li key={x}>{tick}<span>{x}</span></li>)}</ul>
              </button>
            );
          })}
        </div>
        <p className="fine" style={{ margin: "12px 0 0" }}>{t.note}</p>
      </>}

      <Step n={packages.length ? 5 : 4} title={t.details} />
      <div className="fields">
        <TextInput name="full_name" label={f.fullName} errors={errors} required autoComplete="name" />
        <TextInput name="phone" label={f.phone} errors={errors} required type="tel" inputMode="tel" autoComplete="tel" placeholder="9XXXXXXX" dir="ltr" />
      </div>
      <Check name="accuracy_declaration" label={t.confirm} errors={errors} required />
      <ApprovedTerms lang={lang} dict={dict} config={config} errors={errors} />
      {config.captcha_required && turnstileSiteKey && <Turnstile />}
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={busy}>{busy ? f.submitting : f.submit}</button>
    </form>
  );
}
