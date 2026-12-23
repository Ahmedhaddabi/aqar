"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import { addPlaces } from "@/components/map/places";
import { mapStyleUrl } from "@/lib/config";
import type { Point } from "@/lib/content";
import { fill, loadMapLibre } from "@/lib/format";

export type MapItem = { key: string; kind: "project" | "sale" | "rent"; label: string; sub: string; short: string; area: string; href: string; point: Point };
const COL = { project: "#1d1d1f", sale: "#1020f0", rent: "#bf4800" } as const;

/** "Where they are" (approved design): projects as named pins, properties as blue (sale) or orange (rent) dots
 *  with their price on hover; a filter above, a legend, and the list below that highlights its pin. Display only. */
export function ProjectsMap({ lang, dict, items, heading }: { lang: Locale; dict: Dictionary; items: MapItem[]; heading?: boolean }) {
  const u = dict.ui;
  const box = useRef<HTMLDivElement>(null);
  const markers = useRef(new Map<string, HTMLElement>());
  const mapRef = useRef<import("maplibre-gl").Map | null>(null);
  const [filter, setFilter] = useState<"" | MapItem["kind"]>("");
  const [all, setAll] = useState(false);
  const [ready, setReady] = useState(false);
  const projects = items.some((i) => i.kind === "project");
  const shown = items.filter((i) => !filter || i.kind === filter);

  useEffect(() => {
    const el = box.current;
    if (!el || !items.length) return;
    let cancelled = false;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        const ml = await loadMapLibre();
        if (cancelled) return;
        const map = new ml.Map({ container: el, style: mapStyleUrl, center: items[0].point, zoom: 11, cooperativeGestures: true,
          attributionControl: { compact: true } });
        mapRef.current = map;
        map.addControl(new ml.NavigationControl({ showCompass: false }), lang === "ar" ? "bottom-left" : "bottom-right");
        const bounds = new ml.LngLatBounds();
        for (const i of items) {
          const a = document.createElement("a");
          a.href = i.href;
          a.className = `mpin ${i.kind}`;
          a.dataset.k = i.key;
          a.setAttribute("aria-label", `${i.label} · ${i.sub}`);
          a.style.color = COL[i.kind];
          const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
          a.innerHTML = i.kind === "project"
            ? `<span class="lab">${esc(i.label)}</span><span class="dot" style="background:${COL.project}"></span>`
            : `<span class="tip">${esc(i.short)}</span><span class="dot" style="background:${COL[i.kind]}"></span>`;
          a.addEventListener("mouseenter", () => document.querySelector(`.mrow[data-k="${i.key}"]`)?.classList.add("hl"));
          a.addEventListener("mouseleave", () => document.querySelector(`.mrow[data-k="${i.key}"]`)?.classList.remove("hl"));
          new ml.Marker({ element: a, anchor: i.kind === "project" ? "bottom" : "center" }).setLngLat(i.point).addTo(map);
          markers.current.set(i.key, a);
          bounds.extend(i.point);
        }
        if (items.length > 1) map.fitBounds(bounds, { padding: 70, maxZoom: 13, duration: 0 });
        addPlaces(map, lang);
        map.on("load", () => setReady(true));
      } catch {
        /* the list below remains */
      }
    }, { rootMargin: "200px" });
    observer.observe(el);
    const pins = markers.current;
    return () => {
      cancelled = true;
      observer.disconnect();
      mapRef.current?.remove();
      pins.clear();
    };
  }, [lang, items]);

  // The filter hides the other pins.
  useEffect(() => {
    for (const i of items) {
      const m = markers.current.get(i.key);
      if (m) m.style.display = !filter || i.kind === filter ? "" : "none";
    }
  }, [filter, items, ready]);

  const hl = (key: string, on: boolean) => markers.current.get(key)?.classList.toggle("hl", on);
  const filters: ["" | MapItem["kind"], string][] = [["", u.filterAll], ...(projects ? [["project", u.filterProjects] as ["project", string]] : []), ["sale", u.forSale], ["rent", u.forRent]];
  const list = all ? shown : shown.slice(0, 6);

  return (
    <>
      <div className="mhead">
        {heading && <h2>{u.whereTitle}</h2>}
        <div className="seg" role="radiogroup">
          {filters.map(([v, label]) => (
            <button key={v || "all"} type="button" role="radio" aria-checked={filter === v} className={filter === v ? "on" : undefined}
              onClick={() => { setFilter(v); setAll(false); }}>{label}</button>
          ))}
        </div>
      </div>
      <div className="bigmap">
        <div ref={box} className="mlcanvas" role="region" aria-label={u.whereTitle} />
        {!ready && <p className="mstatus">{dict.pages.map.loading}</p>}
        <div className="legend" aria-hidden="true">
          {projects && <span><i style={{ background: COL.project }} />{u.project}</span>}
          <span><i style={{ background: COL.sale }} />{u.forSale}</span>
          <span><i style={{ background: COL.rent }} />{u.forRent}</span>
        </div>
      </div>
      <div className="mlist">
        {list.map((i) => (
          <Link key={i.key} className="mrow" href={i.href} data-k={i.key} onMouseEnter={() => hl(i.key, true)} onMouseLeave={() => hl(i.key, false)}
            onFocus={() => hl(i.key, true)} onBlur={() => hl(i.key, false)}>
            <i style={{ background: COL[i.kind] }} />
            <div><b>{i.label}</b><small>{[i.area, i.kind === "project" ? u.project : i.kind === "rent" ? u.forRent : u.forSale].filter(Boolean).join(" · ")}</small></div>
            <span>{i.sub}</span>
          </Link>
        ))}
      </div>
      {shown.length > 6 && (
        <div className="mmore">
          <button type="button" className="btn ghost" onClick={() => setAll(!all)}>{all ? u.showLess : fill(u.showAll, { n: shown.length })}</button>
        </div>
      )}
    </>
  );
}
