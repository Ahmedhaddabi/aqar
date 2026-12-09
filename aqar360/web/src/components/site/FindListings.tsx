"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import type { PropertyCard } from "@/lib/content";
import { fill, formatters } from "@/lib/format";
import { GOVERNORATES, samePlace, WILAYATS } from "@/lib/governorates";

import { PropertyCardLink } from "./PropertyCards";
import { CityOptions, GovOptions, TypeOptions } from "./Search";

export type FindFilters = { purpose: "" | "Buy" | "Rent"; type: string; gov: string; city: string };
const PER = 6;

/** Results of "Find me a property": All / Buy / Rent tabs, type, governorate and wilayat, six per page.
 *  The address keeps the filters so a search can be shared. */
export function FindListings({ lang, dict, all, types, initial }: {
  lang: Locale; dict: Dictionary; all: PropertyCard[]; types: string[]; initial: FindFilters;
}) {
  const u = dict.ui;
  const fmt = useMemo(() => formatters(lang), [lang]);
  const [f, setF] = useState<FindFilters>(initial);
  const [page, setPage] = useState(1);
  const countRef = useRef<HTMLParagraphElement>(null);
  const set = (patch: Partial<FindFilters>) => { setF((x) => ({ ...x, ...patch })); setPage(1); };

  useEffect(() => {
    const q = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => v && q.set(k, v));
    history.replaceState(null, "", `${location.pathname}${q.size ? `?${q}` : ""}`);
  }, [f]);

  const found = all.filter((p) => (f.purpose === "Rent" ? p.purpose !== "sale" : f.purpose === "Buy" ? p.purpose !== "rent" : true)
    && (!f.type || p.kind === f.type) && (!f.gov || p.governorate === f.gov) && (!f.city || samePlace(p.wilayat_en, f.city)));
  const pages = Math.max(1, Math.ceil(found.length / PER));
  const current = Math.min(page, pages);
  const slice = found.slice((current - 1) * PER, current * PER);
  const only = f.purpose === "Rent" ? "rent" : f.purpose === "Buy" ? "sale" : undefined;
  const govName = GOVERNORATES.find((g) => g.slug === f.gov)?.[lang];
  const cityName = (WILAYATS[f.gov] ?? []).find((w) => w.en === f.city)?.[lang];
  const place = cityName ? `${cityName}${lang === "ar" ? "، " : ", "}${govName}` : govName;
  const go = (n: number) => { setPage(n); countRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const tabs: [FindFilters["purpose"], string][] = [["", u.all], ["Buy", dict.site.search.buy], ["Rent", dict.site.search.rent]];
  const arrows = lang === "ar" ? ["›", "‹"] : ["‹", "›"];

  return (
    <>
      <form className={f.gov ? "fbar has-city" : "fbar"} onSubmit={(e) => e.preventDefault()}>
        <div className="ftabs" role="tablist">
          {tabs.map(([v, label]) => (
            <button key={v || "all"} type="button" role="tab" aria-selected={f.purpose === v} className={f.purpose === v ? "on" : undefined}
              onClick={() => set({ purpose: v })}>{label}</button>
          ))}
        </div>
        <div className="fpill">
          <select aria-label={dict.site.search.type} value={f.type} onChange={(e) => set({ type: e.target.value })}>
            <TypeOptions dict={dict} types={types} />
          </select>
          <i />
          <select aria-label={dict.site.search.governorate} value={f.gov} onChange={(e) => set({ gov: e.target.value, city: "" })}>
            <GovOptions lang={lang} dict={dict} />
          </select>
          {f.gov && <><i /><select aria-label={u.city} value={f.city} onChange={(e) => set({ city: e.target.value })}>
            <CityOptions lang={lang} dict={dict} gov={f.gov} /></select></>}
        </div>
      </form>
      <p className="fcount" ref={countRef} aria-live="polite">
        {fmt.count(dict.site.results.count, found.length)}{place ? ` ${fill(u.inGov, { place })}` : ""}
      </p>
      <div className="grid3">
        {slice.length ? slice.map((p) => <PropertyCardLink key={p.code} lang={lang} dict={dict} p={p} only={only} />)
          : <div className="empty">{u.noMatch}</div>}
      </div>
      {pages > 1 && (
        <nav className="pager" aria-label={u.page}>
          <button type="button" className="nx" disabled={current === 1} onClick={() => go(current - 1)}>{arrows[0]} {u.prev}</button>
          {Array.from({ length: pages }, (_, k) => (
            <button key={k} type="button" className={k + 1 === current ? "on" : undefined} aria-current={k + 1 === current ? "page" : undefined}
              aria-label={`${u.page} ${k + 1}`} onClick={() => go(k + 1)}>{fmt.amount(k + 1)}</button>
          ))}
          <button type="button" className="nx" disabled={current === pages} onClick={() => go(current + 1)}>{u.next} {arrows[1]}</button>
          <div className="info">{fill(u.showing, { from: fmt.amount((current - 1) * PER + 1), to: fmt.amount(Math.min(current * PER, found.length)), n: fmt.amount(found.length) })}</div>
        </nav>
      )}
    </>
  );
}
