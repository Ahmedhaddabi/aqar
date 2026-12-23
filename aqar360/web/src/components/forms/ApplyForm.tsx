"use client";

import { type FormEvent, useRef, useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import { type Locale, turnstileSiteKey } from "@/lib/config";

import { Turnstile } from "./ContactAndConsent";
import { Check, Field, TextArea, TextInput } from "./fields";

type State = { status: "idle" | "submitting" | "done" } | { status: "error"; message: string; fields?: Record<string, string> };

/** Careers application or supplier registration, with an optional file (sent as multipart to /api/apply). */
export function ApplyForm({ kind, lang, dict, jobs = [], captcha, note }: {
  kind: "job" | "supplier"; lang: Locale; dict: Dictionary; jobs?: { id: number; title: string }[]; captcha: boolean; note?: string;
}) {
  const a = dict.apply;
  const f = dict.form;
  const key = useRef("");
  const [state, setState] = useState<State>({ status: "idle" });

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (file instanceof File && file.size > 4 * 1024 * 1024) return setState({ status: "error", message: a.tooBig, fields: { file: a.tooBig } });
    key.current ||= crypto.randomUUID();
    data.set("idempotency_key", key.current);
    setState({ status: "submitting" });
    try {
      const res = await fetch("/api/apply", { method: "POST", body: data });
      const json = await res.json().catch(() => ({}));
      if (json.ok) {
        setState({ status: "done" });
        window.scrollTo({ top: form.offsetTop - 80, behavior: "smooth" });
        return;
      }
      const fields: Record<string, string> = {};
      for (const [name, code] of Object.entries((json.error?.fields ?? {}) as Record<string, string>)) {
        fields[name] = code === "phone" ? a.phoneInvalid : code === "too_big" ? a.tooBig : name === "file" ? a.badFile : a.error;
      }
      setState({ status: "error", fields, message: res.status === 429 ? a.rateLimited : Object.keys(fields).length ? a.error : a.unknownError });
    } catch {
      setState({ status: "error", message: a.unknownError });
    }
  };

  if (state.status === "done") return <div className="notice" role="status">{kind === "job" ? a.doneJob : a.doneSupplier}</div>;
  const errors = state.status === "error" ? state.fields : undefined;
  const file = (
    <Field name="file" label={kind === "job" ? a.cv : a.profile} errors={errors}>
      <input id="file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" />
    </Field>
  );
  const name = <TextInput name="full_name" label={f.fullName} errors={errors} required autoComplete="name" />;
  const phone = <TextInput name="phone" label={f.phone} errors={errors} required type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="9XXXXXXX" />;
  const email = <TextInput name="email" label={f.email} errors={errors} type="email" inputMode="email" autoComplete="email" dir="ltr" />;
  const years = <TextInput name="experience" label={a.experience} errors={errors} type="number" inputMode="numeric" min={0} />;
  return (
    <form className="intake" onSubmit={onSubmit} encType="multipart/form-data">
      <h3>{kind === "job" ? a.jobTitle : a.supplierTitle}</h3>
      {state.status === "error" && <div className="form-error" role="alert">{state.message}</div>}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="language" value={lang} />
      {/* Honeypot: hidden from people, filled in by bots. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hp" />
      {kind === "job" ? (
        <>
          <div className="fields">
            <Field name="job_id" label={a.job} errors={errors}>
              <select id="job_id" name="job_id" defaultValue="">
                <option value="">{a.general}</option>
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
              </select>
            </Field>
            {years}
          </div>
          <div className="fields three">{name}{phone}{email}</div>
          <TextArea name="message" label={a.message} errors={errors} />
        </>
      ) : (
        <>
          <div className="fields three">{name}{phone}{email}</div>
          <div className="fields three">
            <TextInput name="company" label={a.company} errors={errors} autoComplete="organization" />
            <TextInput name="cr_number" label={a.crNumber} errors={errors} dir="ltr" />
            {years}
          </div>
          <div className="fields two">
            <TextInput name="areas" label={a.areas} errors={errors} />
            <TextInput name="services" label={a.services} errors={errors} placeholder={a.servicesHint} />
          </div>
        </>
      )}
      {file}
      <Check name="privacy" required errors={errors}
        label={a.privacy} />
      {captcha && turnstileSiteKey && <Turnstile />}
      <button className="btn primary" type="submit" disabled={state.status === "submitting"}>
        {state.status === "submitting" ? a.submitting : a.submit}
      </button>
      {note && <p className="fine note">{note}</p>}
    </form>
  );
}
