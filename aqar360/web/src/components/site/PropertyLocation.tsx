"use client";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";

import { LocationMap } from "@/components/projects/LocationMap";
import type { Locale } from "@/lib/config";
import type { Point } from "@/lib/content";

import { ICONS } from "./icons";

const svg = (k: keyof typeof ICONS) => <span className="ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[k] }} />;

/** "Where it is" (approved design): a map card; a tap opens the map full screen with the place, + and −, and Google Maps. */
export function PropertyLocation({ lang, point, title, place, gmaps, t }: {
  lang: Locale; point: Point; title: string; place: string; gmaps: string;
  t: { label: string; loading: string; open: string; full: string; close: string; zoomIn: string; zoomOut: string };
}) {
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const keep = useCallback((m: MapLibreMap) => { map.current = m; }, []);
  useEffect(() => {
    if (!open) return;
    const opener = card.current;
    document.documentElement.style.overflow = "hidden";
    closeButton.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("keydown", key);
    return () => {
      document.documentElement.style.overflow = "";
      removeEventListener("keydown", key);
      opener?.focus();
    };
  }, [open]);
  const google = (cls: string) => (
    <a className={cls} href={gmaps} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{svg("pin")}<span>{t.open}</span></a>
  );
  return (
    <>
      <div className="abmap" ref={card} role="button" tabIndex={0} aria-label={t.full} onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setOpen(true); } }}>
        <LocationMap lang={lang} point={point} label={t.label} loadingText={t.loading} still />
        {google("gm")}
        <span className="xpand" aria-hidden="true">{svg("expand")}</span>
      </div>
      {open && (
        <div className="lb on mp" role="dialog" aria-modal="true" aria-label={t.label}>
          <div className="lbmap">
            <LocationMap lang={lang} point={point} label={t.label} loadingText={t.loading} onMap={keep} />
            <div className="lbtag"><b>{title}</b><span>{place}</span></div>
            <div className="lbzoom">
              <button type="button" aria-label={t.zoomIn} onClick={() => map.current?.zoomIn()}>+</button>
              <button type="button" aria-label={t.zoomOut} onClick={() => map.current?.zoomOut()}>−</button>
            </div>
            {google("gm lbgm")}
          </div>
          <button type="button" className="lbx" ref={closeButton} aria-label={t.close} onClick={() => setOpen(false)}>{svg("close")}</button>
        </div>
      )}
    </>
  );
}
