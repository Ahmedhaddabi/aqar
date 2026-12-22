"use client";

import { useState } from "react";

type Text = { admins: string; adminsHelp: string; adminName: string; adminNumber: string; adminAdd: string; adminRemove: string };

/** The people who run the agent from their own WhatsApp: a row each (name and number), saved with the rest of the form. */
export function AdminNumbers({ list, max, t }: { list: { phone: string; name: string }[]; max: number; t: Text }) {
  const [rows, setRows] = useState(() => (list.length ? list : [{ phone: "", name: "" }]).map((a, id) => ({ ...a, id })));
  const [next, setNext] = useState(rows.length);
  return (
    <fieldset className="a-field wide" id="admins">
      <legend>{t.admins}</legend>
      {rows.map((a) => (
        <div key={a.id} className="a-inline" style={{ marginBottom: 8 }}>
          <input name="adminName" defaultValue={a.name} maxLength={60} placeholder={t.adminName} aria-label={t.adminName} dir="auto" />
          <input name="adminPhone" type="tel" defaultValue={a.phone ? `+${a.phone}` : ""} maxLength={30} placeholder="9xxxxxxx" aria-label={t.adminNumber} dir="ltr" />
          <button type="button" className="a-btn small" onClick={() => setRows(rows.filter((x) => x.id !== a.id))}>{t.adminRemove}</button>
        </div>
      ))}
      {rows.length < max && <button type="button" className="a-btn small" onClick={() => { setRows([...rows, { phone: "", name: "", id: next }]); setNext(next + 1); }}>+ {t.adminAdd}</button>}
      <small style={{ display: "block", marginTop: 8 }}>{t.adminsHelp}</small>
    </fieldset>
  );
}
