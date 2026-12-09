"use client";

import { useMemo, useState } from "react";

import { InterestButton } from "@/components/site/Interest";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import type { ProjectUnit } from "@/lib/content";
import { formatters, unitTypeLabel } from "@/lib/format";

const STATE = { available: "a", reserved: "r", sold: "s" } as Record<string, string>;

/** Registry units of a project with live state; filter by type and availability; "Ask" opens the interest dialog. */
export function UnitList({ lang, dict, units }: { lang: Locale; dict: Dictionary; units: ProjectUnit[] }) {
  const t = dict.pages.projects;
  const m = dict.pages.map;
  const fmt = useMemo(() => formatters(lang), [lang]);
  const [type, setType] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const types = [...new Set(units.map((u) => u.type).filter(Boolean))] as string[];
  const shown = units.filter((u) => (!type || u.type === type) && (!availableOnly || u.state === "available"));

  return (
    <>
      <div className="ufil">
        <select className="in" aria-label={t.allTypes} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">{t.allTypes}</option>
          {types.map((v) => <option key={v} value={v}>{unitTypeLabel(dict, lang, v)}</option>)}
        </select>
        <label className="chk" style={{ margin: 0 }}>
          <input type="checkbox" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} />{t.availableOnly}
        </label>
      </div>
      {shown.length === 0 ? <p className="muted">{t.noUnits}</p> : (
        <div className="scroll">
          <table className="units">
            <thead><tr><th>{t.unit}</th><th>{t.floor}</th><th>{t.type}</th><th>{t.size}</th><th>{t.price}</th><th>{t.status}</th><th /></tr></thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.number} className={u.state === "sold" ? "sold" : undefined}>
                  <td>{u.number}</td>
                  <td>{u.floor ?? "—"}</td>
                  <td>{u.type ? unitTypeLabel(dict, lang, u.type, u.bedrooms) : "—"}</td>
                  <td>{u.size ? `${fmt.amount(u.size)} ${m.sizeUnit}` : "—"}</td>
                  <td>{u.price && u.state !== "sold" ? `${fmt.amount(u.price)} ${m.currency}${u.purpose === "Rent" ? ` ${m.perMonth}` : ""}` : "—"}</td>
                  <td><span className={`st ${STATE[u.state] ?? ""}`}>{t.states[u.state]}</span></td>
                  <td>{u.state === "available" && <InterestButton className="ask" unit={u.number}>{t.askUnit} {lang === "ar" ? "‹" : "›"}</InterestButton>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
