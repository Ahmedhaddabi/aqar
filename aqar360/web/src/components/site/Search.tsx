"use client";

import { useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import { optionLabel } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import { GOVERNORATES, WILAYATS } from "@/lib/governorates";

/** Property types offered in the search (projects have their own page). */
export const searchTypes = (types: string[]) => types.filter((t) => t !== "Project");

export function TypeOptions({ dict, types }: { dict: Dictionary; types: string[] }) {
  return <>
    <option value="">{dict.site.search.anyType}</option>
    {searchTypes(types).map((t) => <option key={t} value={t}>{optionLabel(dict, t)}</option>)}
  </>;
}

export function GovOptions({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  return <>
    <option value="">{dict.site.search.anyGovernorate}</option>
    {GOVERNORATES.map((g) => <option key={g.slug} value={g.slug}>{g[lang]}</option>)}
  </>;
}

export function CityOptions({ lang, dict, gov }: { lang: Locale; dict: Dictionary; gov: string }) {
  return <>
    <option value="">{dict.ui.anyCity}</option>
    {(WILAYATS[gov] ?? []).map((w) => <option key={w.en} value={w.en}>{w[lang]}</option>)}
  </>;
}

/** Home page search card: buy or rent, type, governorate (and the wilayat once a governorate is chosen).
 *  A plain GET form to the results page, so it also works without JavaScript. */
export function SearchCard({ lang, dict, types }: { lang: Locale; dict: Dictionary; types: string[] }) {
  const t = dict.site.search;
  const [purpose, setPurpose] = useState<"Buy" | "Rent">("Buy");
  const [gov, setGov] = useState("");
  return (
    <form className="scard" action={`/${lang}/find-me-a-property`} method="get">
      <h2>{t.title}</h2>
      <input type="hidden" name="purpose" value={purpose} />
      <div className={gov ? "sgrid has-city" : "sgrid"}>
        <div className="seg" role="radiogroup" aria-label={t.purpose}>
          {(["Buy", "Rent"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={purpose === v} className={purpose === v ? "on" : undefined}
              onClick={() => setPurpose(v)}>{v === "Buy" ? t.buy : t.rent}</button>
          ))}
        </div>
        <select className="in" name="type" aria-label={t.type}><TypeOptions dict={dict} types={types} /></select>
        <select className="in" name="gov" aria-label={t.governorate} value={gov} onChange={(e) => setGov(e.target.value)}>
          <GovOptions lang={lang} dict={dict} />
        </select>
        {gov && <select className="in" name="city" aria-label={dict.ui.city} key={gov} style={{ animation: "pop .35s ease" }}>
          <CityOptions lang={lang} dict={dict} gov={gov} /></select>}
        <button className="btn" type="submit">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <span>{t.go}</span>
        </button>
      </div>
    </form>
  );
}
