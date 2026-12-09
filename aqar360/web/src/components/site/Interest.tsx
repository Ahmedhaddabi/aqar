"use client";

import { useEffect, useRef, useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import { fill } from "@/lib/format";

type Ask = { unit?: string };
const EVENT = "aqar-interest";

/** "Register interest" / "Ask" buttons open the dialog below. */
export function InterestButton({ className, unit, children }: { className?: string; unit?: string; children: React.ReactNode }) {
  return <button type="button" className={className} onClick={() => dispatchEvent(new CustomEvent<Ask>(EVENT, { detail: { unit } }))}>{children}</button>;
}

/** Register interest in a project (or one of its units): name, mobile and a message. It becomes a request in the CRM
 *  linked to the project, like the longer form. */
export function InterestDialog({ lang, dict, name, projectId, source }: {
  lang: Locale; dict: Dictionary; name: string; projectId: string; source: string;
}) {
  const u = dict.ui;
  const [ask, setAsk] = useState<Ask | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "error" | { ref: string }>("idle");
  const msg = useRef<HTMLTextAreaElement>(null);
  const key = useRef("");

  useEffect(() => {
    const open = (e: Event) => { setAsk((e as CustomEvent<Ask>).detail); setState("idle"); key.current = crypto.randomUUID(); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAsk(null);
    addEventListener(EVENT, open);
    addEventListener("keydown", esc);
    return () => { removeEventListener(EVENT, open); removeEventListener("keydown", esc); };
  }, []);
  useEffect(() => {
    if (ask && msg.current) msg.current.value = ask.unit ? fill(u.unitMsg, { name, unit: ask.unit }) : fill(u.interestMsg, { name });
  }, [ask, name, u]);
  if (!ask) return null;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setState("sending");
    try {
      const res = await fetch("/api/forms/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        full_name: d.get("full_name"), phone: d.get("phone"), notes: d.get("notes"), language: lang, purpose: "Buy", property_type: "Project",
        interest_type: "project", interest_id: projectId, ...(ask.unit ? { interest_unit: ask.unit } : {}), source_page: source,
        source_channel: "Website", idempotency_key: key.current }) });
      const json = await res.json();
      setState(json.ok ? { ref: json.data.request_number } : "error");
    } catch {
      setState("error");
    }
  };

  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && setAsk(null)}>
      <form className="form" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="int-title">
        <h3 id="int-title">{u.register}</h3>
        {typeof state === "object" ? (
          <>
            <div className="ok on" role="status">{fill(u.thanks, { ref: state.ref })}</div>
            <button type="button" className="btn full" style={{ marginTop: 16 }} onClick={() => setAsk(null)}>OK</button>
          </>
        ) : (
          <>
            {state === "error" && <p className="err" role="alert">{u.failed}</p>}
            <label className="lbl" style={{ marginBottom: 14 }}>{dict.form.fullName}<input className="in" name="full_name" required autoComplete="name" /></label>
            <label className="lbl" style={{ marginBottom: 14 }}>{dict.form.phone}<input className="in" name="phone" type="tel" required inputMode="tel" autoComplete="tel" dir="ltr" placeholder="9XXXXXXX" /></label>
            <label className="lbl" style={{ marginBottom: 18 }}>{u.message}<textarea className="in" name="notes" ref={msg} maxLength={1000} /></label>
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" className="btn ghost" onClick={() => setAsk(null)}>{u.cancel}</button>
              <button className="btn" style={{ flex: 1 }} disabled={state === "sending"}>{state === "sending" ? u.sending : u.send}</button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
