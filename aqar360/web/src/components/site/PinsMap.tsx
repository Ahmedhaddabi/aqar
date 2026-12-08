"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { useEffect, useRef, useState } from "react";

import type { Locale } from "@/lib/config";
import { mapStyleUrl } from "@/lib/config";
import type { Point } from "@/lib/content";
import { loadMapLibre } from "@/lib/format";

export type Pin = { point: Point; label: string; href: string };

const BUILDING = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V5l7-3v19M11 21V9l9 3v9M2 21h20M7 8h1M7 12h1M7 16h1M14 14h2M14 17h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

/** Display-only map of several places (projects): one pin each, framed to fit; a pin opens its page. Loads when scrolled into view. */
export function PinsMap({ lang, pins, label, loadingText }: { lang: Locale; pins: Pin[]; label: string; loadingText: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = container.current;
    if (!el || !pins.length) return;
    let map: import("maplibre-gl").Map | undefined;
    let cancelled = false;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        const ml = await loadMapLibre();
        if (cancelled) return;
        map = new ml.Map({ container: el, style: mapStyleUrl, center: pins[0].point, zoom: 11, cooperativeGestures: true,
          attributionControl: { compact: true } });
        map.addControl(new ml.NavigationControl({ showCompass: false }), lang === "ar" ? "bottom-left" : "bottom-right");
        const bounds = new ml.LngLatBounds();
        for (const pin of pins) {
          const a = document.createElement("a");
          a.className = "map-pin project";
          a.href = pin.href;
          a.title = pin.label;
          a.setAttribute("aria-label", pin.label);
          a.innerHTML = BUILDING;
          new ml.Marker({ element: a, anchor: "bottom" }).setLngLat(pin.point).addTo(map);
          bounds.extend(pin.point);
        }
        if (pins.length > 1) map.fitBounds(bounds, { padding: 70, maxZoom: 13, duration: 0 });
        map.on("load", () => setReady(true));
      } catch {
        /* the project cards above remain */
      }
    }, { rootMargin: "200px" });
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
      map?.remove();
    };
  }, [lang, pins]);

  if (!pins.length) return null;
  return (
    <div className="location-map pins-map">
      <div ref={container} className="location-canvas" role="region" aria-label={label} />
      {!ready && <p className="map-status">{loadingText}</p>}
    </div>
  );
}
