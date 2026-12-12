"use client";

import { useRef } from "react";

import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import type { FormConfig } from "@/lib/content";
import { RialSign } from "@/components/site/art";

import { CONTACT_SPEC, ContactAndConsent } from "./ContactAndConsent";
import { Check, Choices, Field, SelectInput, TextArea } from "./fields";
import { FormSuccess } from "./FormStates";
import { Place, wilayatOf } from "./MarketForms";
import { type Spec, useIntakeForm, usePrefill } from "./useIntakeForm";

const SPEC: Spec = {
  ...CONTACT_SPEC, purpose: "text", property_type: "text", areas: "list", governorate: "text", budget_min: "number", budget_max: "number",
  strict_budget: "bool", bedrooms_min: "number", timing: "text", preferred_channel: "text", notes: "text",
  match_alerts: "bool", request_kind: "text", company_name: "text", units_needed: "number", investment_goal: "text",
  foreign_ownership_required: "bool",
  // Set from the map / project pages: the listing the customer asked about (stored on the request in the CRM).
  interest_type: "text", interest_id: "text", interest_unit: "text", source_page: "text",
};
const INTEREST = ["interest_type", "interest_id", "interest_unit", "source_page"];
const PREFILL = ["purpose", "property_type", "areas", "governorate", "budget_max", "bedrooms_min", "notes", ...INTEREST];

export function SearchRequestForm({ lang, dict, config }: { lang: Locale; dict: Dictionary; config: FormConfig }) {
  const f = dict.form;
  const options = config.options["Aqar Search Request"];
  const label = (v: string) => optionLabel(dict, v);
  const ref = useRef<HTMLFormElement>(null);
  const { state, errors, onSubmit, onStart } = useIntakeForm("search", SPEC, f, { request_type: "search" }, (p, form) => {
    // The design asks for the wilayat too; the team reads it in the notes.
    const w = wilayatOf(form);
    return w ? { ...p, notes: [`${dict.site.mk.wilayat}: ${w}`, p.notes].filter(Boolean).join("\n") } : p;
  });
  usePrefill(ref, PREFILL);

  if (state.status === "done") return <FormSuccess lang={lang} dict={dict} result={state.result} />;

  // The approved design keeps this short: buy or rent, type, governorate, when, budget, notes; then contact details.
  return (
    <form ref={ref} className="intake" onSubmit={onSubmit} onFocus={onStart}>
      {state.status === "error" && <div className="form-error" role="alert">{state.message}</div>}
      {INTEREST.map((name) => <input key={name} type="hidden" name={name} />)}
      <fieldset>
        <legend>{f.requirementsSection}</legend>
        <Choices name="purpose" label={f.purpose} errors={errors} required defaultValue="Buy"
          options={options.purpose.map((value) => ({ value }))} labelOf={label} />
        <div className="fields">
          <SelectInput name="property_type" label={f.propertyType} errors={errors} required options={options.property_type}
            labelOf={label} placeholder={f.select} />
        </div>
        <div className="fields">
          <Place lang={lang} dict={dict} errors={errors} required={false} anyLabel={dict.site.search.anyGovernorate} />
        </div>
        <div className="fields">
          <SelectInput name="timing" label={f.timing} errors={errors} options={options.timing} labelOf={label} placeholder={f.select} />
          <Field name="budget_max" label={f.budgetMax.replace(/\s*\((OMR|ر\.ع)\)/, "")} errors={errors}>
            <div className="u"><input id="budget_max" name="budget_max" type="number" inputMode="numeric" min={0} /><em><RialSign label={dict.site.card.omr} /></em></div>
          </Field>
        </div>
        <TextArea name="notes" label={f.notes} errors={errors} />
      </fieldset>
      <ContactAndConsent lang={lang} dict={dict} config={config} errors={errors} noEmail>
        <div className="fields">
          <SelectInput name="preferred_channel" label={f.preferredChannel} errors={errors}
            options={options.preferred_channel} labelOf={label} placeholder={f.select} />
        </div>
        <Check name="match_alerts" label={f.matchAlerts} />
      </ContactAndConsent>
      <button className="btn primary" type="submit" disabled={state.status === "submitting"}>
        {state.status === "submitting" ? f.submitting : f.submit}
      </button>
    </form>
  );
}
