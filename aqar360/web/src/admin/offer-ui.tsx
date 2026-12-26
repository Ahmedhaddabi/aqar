"use client";

// The parts of the property form that change while it is filled in: rent or sale (each shows only its own boxes), links one by one, breaks.
import { createContext, type ReactNode, useContext, useState } from "react";

type Purpose = "rent" | "sale" | "sale_or_rent";
const Offer = createContext<{ purpose: Purpose; set: (p: Purpose) => void }>({ purpose: "rent", set: () => undefined });

export function OfferForm({ initial, children }: { initial: Purpose; children: ReactNode }) {
  const [purpose, set] = useState<Purpose>(initial);
  return <Offer.Provider value={{ purpose, set }}>{children}</Offer.Provider>;
}

/** "Rent" or "Sale": the first choice of the form. A listing saved as both keeps that choice. */
export function OfferPicker({ label, names, both }: { label: string; names: Record<string, string>; both: boolean }) {
  const { purpose, set } = useContext(Offer);
  return (
    <div className="a-field wide"><span>{label}</span>
      <div className="a-tabs a-segs" role="radiogroup" aria-label={label}>
        {(["rent", "sale", ...(both ? ["sale_or_rent"] : [])] as Purpose[]).map((v) => (
          <label key={v} data-on={purpose === v || undefined}><input type="radio" name="purpose" value={v} checked={purpose === v} onChange={() => set(v)} />{names[v]}</label>
        ))}
      </div>
    </div>
  );
}

/** Boxes of one offer. The other one's are neither seen nor sent, and what was typed in them is still there when it is chosen again. */
export function WhenOffer({ is, children }: { /** "rent": a rent, or both. "sale": a sale, or both. "saleOnly": only a sale. */ is: "rent" | "sale" | "saleOnly"; children: ReactNode }) {
  const { purpose } = useContext(Offer);
  const on = purpose === "sale_or_rent" ? is !== "saleOnly" : is === "rent" ? purpose === "rent" : purpose === "sale";
  return <fieldset className="a-offer" disabled={!on} hidden={!on}>{children}</fieldset>;
}

/** Links, each in its own box: change or remove one without touching the others. Sent as one text, a link per line. */
export function LinkRows({ name, label, help, initial, placeholder, add, remove, atLeast = 1 }: { name: string; label: string; help?: string; initial: string[]; placeholder: string; add: string; remove: string; atLeast?: number }) {
  const [rows, setRows] = useState<{ id: number; url: string }[]>(() => [...initial, ...Array(Math.max(0, atLeast - initial.length)).fill("")].map((url, id) => ({ id, url })));
  const [next, setNext] = useState(rows.length);
  return (
    <div className="a-field wide a-links">
      <span>{label}</span>
      {rows.map((r, i) => (
        <div className="a-linkrow" key={r.id}>
          <input type="url" value={r.url} onChange={(e) => setRows((all) => all.map((x) => (x.id === r.id ? { ...x, url: e.target.value } : x)))} placeholder={placeholder} aria-label={`${label} ${i + 1}`} dir="ltr" />
          <button type="button" className="a-btn small" onClick={() => setRows((all) => { const left = all.filter((x) => x.id !== r.id); return left.length ? left : [{ id: r.id, url: "" }]; })} aria-label={`${remove} ${i + 1}`}>{remove}</button>
        </div>
      ))}
      <button type="button" className="a-btn small a-add" disabled={rows.length >= 10} onClick={() => { setRows((all) => [...all, { id: next, url: "" }]); setNext(next + 1); }}>+ {add}</button>
      {help && <small>{help}</small>}
      <input type="hidden" name={name} value={rows.map((r) => r.url.trim()).filter(Boolean).join("\n")} />
    </div>
  );
}

/** Breaks inside the viewing hours, as many as needed. Sent as "13-16,19-20". */
export function BreakRows({ initial, hours, t }: { initial: [number, number][]; /** Names of the hours 0 to 24. */ hours: string[]; t: { breaks: string; breaksHelp: string; breakFrom: string; breakTo: string; addBreak: string; remove: string } }) {
  const [rows, setRows] = useState(initial.map(([from, to], id) => ({ id, from: String(from), to: String(to) })));
  const [next, setNext] = useState(initial.length);
  const set = (id: number, key: "from" | "to", v: string) => setRows((all) => all.map((x) => (x.id === id ? { ...x, [key]: v } : x)));
  const pick = (r: (typeof rows)[number], key: "from" | "to", label: string) => (
    <label className="a-field"><span>{label}</span>
      <select value={r[key]} onChange={(e) => set(r.id, key, e.target.value)}><option value="">—</option>{hours.map((h, i) => (key === "from" ? i < 24 : i > (r.from === "" ? 0 : Number(r.from))) && <option key={i} value={i}>{h}</option>)}</select>
    </label>
  );
  return (
    <div className="a-field wide a-links">
      <span>{t.breaks}</span>
      {rows.map((r) => (
        <div className="a-linkrow" key={r.id}>{pick(r, "from", t.breakFrom)}{pick(r, "to", t.breakTo)}
          <button type="button" className="a-btn small" onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))}>{t.remove}</button></div>
      ))}
      <button type="button" className="a-btn small a-add" onClick={() => { setRows((all) => [...all, { id: next, from: "", to: "" }]); setNext(next + 1); }}>+ {t.addBreak}</button>
      <small>{t.breaksHelp}</small>
      <input type="hidden" name="viewingBreaks" value={rows.filter((r) => r.from !== "" || r.to !== "").map((r) => `${r.from}-${r.to}`).join(",")} />
    </div>
  );
}
