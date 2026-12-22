"use client";

import { useState } from "react";

import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import type { FormConfig } from "@/lib/content";
import { fill } from "@/lib/format";
import { GOVERNORATES, WILAYATS } from "@/lib/governorates";
import { RialSign } from "@/components/site/art";
import { ICONS } from "@/components/site/icons";

import { CONTACT_SPEC, ContactAndConsent } from "./ContactAndConsent";
import { Check, Field, SelectInput } from "./fields";
import { FormSuccess } from "./FormStates";
import { PLATFORM_MARKS } from "./platform-marks";
import { type Spec, useIntakeForm } from "./useIntakeForm";

const SPEC: Spec = { ...CONTACT_SPEC, request_type: "text", property_type: "text", governorate: "text", location_details: "text",
  asking_price: "number", description: "text", accuracy_declaration: "bool" };

type Props = { lang: Locale; dict: Dictionary; config: FormConfig };
const Step = ({ n, title, note }: { n: number; title: string; note?: string }) =>
  <div className="mkst"><span className="n">{n}</span><h3>{title}</h3>{note && <em className="fine">{note}</em>}</div>;
const tick = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;

/** Governorate, then its wilayats. */
export function Place({ lang, dict, errors, required = true, anyLabel }: Pick<Props, "lang" | "dict"> & { config?: FormConfig; errors: Record<string, string> | undefined; required?: boolean; anyLabel?: string }) {
  const [gov, setGov] = useState("");
  const f = dict.form;
  const t = dict.site.mk;
  return (
    <>
      <Field name="governorate" label={dict.site.search.governorate} errors={errors}>
        <select id="governorate" name="governorate" required={required} defaultValue="" onChange={(e) => setGov(e.target.value)}>
          <option value="" disabled={required}>{anyLabel ?? f.select}</option>
          {GOVERNORATES.map((g) => <option key={g.slug} value={g.slug}>{g[lang]}</option>)}
        </select>
      </Field>
      <Field name="wilayat" label={t.wilayat} errors={errors}>
        <select id="wilayat" name="wilayat" disabled={!gov} defaultValue="" key={gov}>
          <option value="">{f.select}</option>
          {(WILAYATS[gov] ?? []).map((w) => <option key={w.en} value={w.en}>{w[lang]}</option>)}
        </select>
      </Field>
    </>
  );
}

export const wilayatOf = (form: HTMLFormElement) => String(new FormData(form).get("wilayat") ?? "");

/** "Market my property" (final design 2026-12-12): Marketing or Content creation, each its own short form.
 *  Both send a property request; the period, platforms, wilayat and package go into its description for the team. */
export function MarketForms(props: Props) {
  const t = props.dict.site.mk;
  const [svc, setSvc] = useState<"mk" | "ct">("mk");
  return (
    <>
      <div className="svc" role="tablist">
        <button type="button" role="tab" aria-selected={svc === "mk"} className={svc === "mk" ? "svcc on" : "svcc"} onClick={() => setSvc("mk")}>
          <span className="svci"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12" /></svg></span>
          <b>{t.marketing}</b><small>{t.marketingText}</small></button>
        <button type="button" role="tab" aria-selected={svc === "ct"} className={svc === "ct" ? "svcc on" : "svcc"} onClick={() => setSvc("ct")} id="packages">
          <span className="svci" dangerouslySetInnerHTML={{ __html: ICONS.cam }} />
          <b>{t.content}</b><small>{t.contentText}</small></button>
      </div>
      <section className="sec svcpane on" style={{ paddingTop: "clamp(36px,5vw,56px)" }}>
        <div className="wrap" style={{ maxWidth: 780 }}>{svc === "mk" ? <MarketingForm {...props} /> : <ContentForm {...props} />}</div>
      </section>
    </>
  );
}

function MarketingForm({ lang, dict, config }: Props) {
  const f = dict.form;
  const t = dict.site.mk;
  const types = config.options["Aqar Opportunity Intake"].property_type.filter((x) => x !== "Project");
  const [type, setType] = useState("Sell");
  const [dur, setDur] = useState("1m");
  const [plats, setPlats] = useState<string[]>(["AQAR website", "Instagram"]);
  const [warn, setWarn] = useState(false);
  const durLabel = t.durations.find(([v]) => v === dur)?.[1] ?? "";
  const platLabels = t.platforms.filter(([v]) => plats.includes(v)).map(([, l]) => l);
  const { state, errors, onSubmit, onStart } = useIntakeForm("property", SPEC, f, { request_type: "property" }, (p, form) => ({
    ...p, location_details: wilayatOf(form) || undefined,
    description: [p.description, `${t.period}: ${t.durations.find(([v]) => v === dur)?.[1]}`, `${t.on}: ${platLabels.join(", ")}`].filter(Boolean).join("\n"),
  }));
  if (state.status === "done") return <FormSuccess lang={lang} dict={dict} result={state.result} />;
  const idx = t.durations.findIndex(([v]) => v === dur);
  return (
    <form className="intake mk" onFocus={onStart} onSubmit={(e) => { if (!plats.length) { e.preventDefault(); setWarn(true); return; } onSubmit(e); }}>
      {state.status === "error" && <div className="form-error" role="alert">{state.message}</div>}
      <Step n={1} title={t.property} />
      <div className="choices" role="radiogroup">
        {[["Sell", t.sell], ["Let", t.let]].map(([v, l]) => (
          <label className="choice" key={v}><input type="radio" name="request_type" value={v} checked={type === v} onChange={() => setType(v)} /><span>{l}</span></label>
        ))}
      </div>
      <div className="fields three">
        <SelectInput name="property_type" label={f.propertyType} errors={errors} required placeholder={f.select} options={types} labelOf={(v) => optionLabel(dict, v)} />
        <Place lang={lang} dict={dict} config={config} errors={errors} />
      </div>
      <div className="fields">
        <Field name="asking_price" label={type === "Let" ? t.monthlyRent : t.askingPrice} errors={errors}>
          <div className="u"><input id="asking_price" name="asking_price" type="number" min={0} inputMode="decimal" /><em><RialSign label={dict.site.card.omr} /></em></div>
        </Field>
        <Field name="description" label={t.describe} errors={errors}><input id="description" name="description" maxLength={2000} placeholder={t.describeHint} /></Field>
      </div>

      <Step n={2} title={t.howLong} />
      <div className="dtl" role="radiogroup" aria-label={t.howLong} style={{ ["--p" as string]: `${(idx / (t.durations.length - 1)) * 100}%` }}>
        <div className="tlbar"><i /></div>
        {t.durations.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={dur === v} className={dur === v ? "on" : undefined} onClick={() => setDur(v)}><b /><span>{l}</span></button>
        ))}
      </div>

      <Step n={3} title={t.where} note={t.chooseAll} />
      <div className="plat2">
        {t.platforms.map(([v, l]) => {
          const m = PLATFORM_MARKS[v];
          const on = plats.includes(v);
          return (
            <button key={v} type="button" aria-pressed={on} className={on ? "on" : undefined} data-v={v} style={{ ["--c" as string]: m?.c }}
              onClick={() => { setPlats(on ? plats.filter((x) => x !== v) : [...plats, v]); setWarn(false); }}>
              <i>{m?.d ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={m.d} /></svg> : m?.t}</i><span>{l}</span>
            </button>
          );
        })}
      </div>
      <p className={warn || !plats.length ? "mksum warn" : "mksum"} role="status">
        {plats.length ? fill(t.summary, { d: durLabel, p: platLabels.join(lang === "ar" ? "، " : ", ") }) : t.pickOne}</p>

      <ContactAndConsent lang={lang} dict={dict} config={config} errors={errors} noEmail legend={<Step n={4} title={t.details} />}>
        <Check name="accuracy_declaration" label={f.accuracy} errors={errors} required />
      </ContactAndConsent>
      <button className="btn primary" type="submit" disabled={state.status === "submitting"}>{state.status === "submitting" ? f.submitting : t.send}</button>
    </form>
  );
}

/** `plain`: photos and video only, without the older content packages (used next to the marketing packages). */
export function ContentForm({ lang, dict, config, plain }: Props & { plain?: boolean }) {
  const f = dict.form;
  const t = dict.site.mk;
  const m = dict.site.market;
  const types = config.options["Aqar Opportunity Intake"].property_type.filter((x) => x !== "Project");
  const [pkg, setPkg] = useState(m.packages[1]?.name ?? "");
  const { state, errors, onSubmit, onStart } = useIntakeForm("property", SPEC, f, { request_type: "content" }, (p, form) => ({
    ...p, request_type: "Content Only", accuracy_declaration: true, location_details: wilayatOf(form) || undefined,
    description: [plain ? "Photos and video only" : fill(m.packageNote, { name: pkg }), p.description].filter(Boolean).join("\n"),
  }));
  if (state.status === "done") return <FormSuccess lang={lang} dict={dict} result={state.result} />;
  return (
    <form className="intake mk" onFocus={onStart} onSubmit={onSubmit}>
      {state.status === "error" && <div className="form-error" role="alert">{state.message}</div>}
      {!plain && <><Step n={1} title={t.choosePackage} />
      <div className="pkgs2" role="radiogroup">
        {m.packages.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={pkg === p.name} className={pkg === p.name ? "pk2 on" : "pk2"} onClick={() => setPkg(p.name)}>
            <span className="pkr" /><b>{p.name}</b><span className="pkp">{p.price ? fill(m.from, { price: p.price }) : m.tbd}</span>
            <ul>{p.features.map((x) => <li key={x}>{tick}<span>{x}</span></li>)}</ul>
          </button>
        ))}
      </div>
      <p className="fine" style={{ margin: "12px 0 0" }}>{m.note}</p></>}

      <Step n={plain ? 1 : 2} title={t.property} />
      <div className="fields three">
        <SelectInput name="property_type" label={f.propertyType} errors={errors} required placeholder={f.select} options={types} labelOf={(v) => optionLabel(dict, v)} />
        <Place lang={lang} dict={dict} config={config} errors={errors} />
      </div>
      <Field name="description" label={t.describe} errors={errors}><input id="description" name="description" maxLength={2000} placeholder={t.describeHint} /></Field>

      <ContactAndConsent lang={lang} dict={dict} config={config} errors={errors} noEmail legend={<Step n={plain ? 2 : 3} title={t.details} />} />
      <button className="btn primary" type="submit" disabled={state.status === "submitting"}>{state.status === "submitting" ? f.submitting : t.book}</button>
    </form>
  );
}
