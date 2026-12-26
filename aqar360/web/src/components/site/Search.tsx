"use client";

import { useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import { optionLabel } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import { FURNISHING } from "@/lib/furnishing";

/** Property types offered in the search (projects have their own page). */
export const searchTypes = (types: string[]) => types.filter((t) => t !== "Project");

export function TypeOptions({ dict, types }: { dict: Dictionary; types: string[] }) {
  return <>
    <option value="">{dict.site.search.anyType}</option>
    {searchTypes(types).map((t) => <option key={t} value={t}>{optionLabel(dict, t)}</option>)}
  </>;
}

/** The agreed list of areas. */
export function AreaOptions({ dict, areas }: { dict: Dictionary; areas: { id: string; name: string }[] }) {
  return <>
    <option value="">{dict.site.search.anyArea}</option>
    {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
  </>;
}

export function FurnishingOptions({ dict }: { dict: Dictionary }) {
  return <>
    <option value="">{dict.site.search.anyFurnishing}</option>
    {FURNISHING.map((v) => <option key={v} value={v}>{optionLabel(dict, v)}</option>)}
  </>;
}

/** Home page search card: buy or rent, type and area.
 *  A plain GET form to the results page, so it also works without JavaScript. */
export function SearchCard({ lang, dict, types, areas }: { lang: Locale; dict: Dictionary; types: string[]; areas: { id: string; name: string }[] }) {
  const t = dict.site.search;
  const [purpose, setPurpose] = useState<"Buy" | "Rent">("Buy");
  return (
    <form className="scard" action={`/${lang}/find-me-a-property`} method="get">
      <h2>{t.title}</h2>
      <input type="hidden" name="purpose" value={purpose} />
      <div className="sgrid">
        <div className="seg" role="radiogroup" aria-label={t.purpose}>
          {(["Buy", "Rent"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={purpose === v} className={purpose === v ? "on" : undefined}
              onClick={() => setPurpose(v)}>{v === "Buy" ? t.buy : t.rent}</button>
          ))}
        </div>
        <select className="in" name="type" aria-label={t.type}><TypeOptions dict={dict} types={types} /></select>
        <select className="in" name="area" aria-label={t.area}><AreaOptions dict={dict} areas={areas} /></select>
        <button className="btn" type="submit">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <span>{t.go}</span>
        </button>
      </div>
    </form>
  );
}
