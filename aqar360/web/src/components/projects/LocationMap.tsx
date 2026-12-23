"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { useEffect, useRef, useState } from "react";

import type { Locale } from "@/lib/config";
import { addPlaces } from "@/components/map/places";
import { mapStyleUrl } from "@/lib/config";
import type { Point } from "@/lib/content";
import { loadMapLibre } from "@/lib/format";

/** Small location map, loaded only when scrolled into view so the page stays light. `still`: a picture that opens the
 *  full-screen map; `onMap` hands over the map so the page can draw its own zoom buttons. */
export function LocationMap({ lang, point, label, loadingText, still, onMap }: {
  lang: Locale; point: Point; label: string; loadingText: string; still?: boolean; onMap?: (map: import("maplibre-gl").Map) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let map: import("maplibre-gl").Map | undefined;
    let cancelled = false;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        const ml = await loadMapLibre();
        if (cancelled) return;
        map = new ml.Map({ container: el, style: mapStyleUrl, center: point, zoom: 14.5, cooperativeGestures: !still && !onMap,
          interactive: !still, attributionControl: false });
        map.addControl(new ml.AttributionControl({ compact: true }), still || onMap ? (lang === "ar" ? "bottom-right" : "bottom-left") : undefined);
        if (onMap) onMap(map);
        else if (!still) map.addControl(new ml.NavigationControl({ showCompass: false }), lang === "ar" ? "bottom-left" : "bottom-right");
        const pin = document.createElement("div");
        pin.className = "mpin";
        pin.innerHTML = '<span class="dot" style="background:#1020f0;box-shadow:0 0 0 18px rgba(16,32,240,.12)"></span>';
        new ml.Marker({ element: pin, anchor: "center" }).setLngLat(point).addTo(map);
        addPlaces(map, lang);
        map.on("load", () => setReady(true));
      } catch {
        /* the "view on the property map" link and the area name remain */
      }
    }, { rootMargin: "200px" });
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
      map?.remove();
    };
  }, [lang, point, still, onMap]);

  return (
    <div className="mapwrap">
      <div ref={container} className="mlcanvas" role="region" aria-label={label} />
      {!ready && <p className="mstatus">{loadingText}</p>}
    </div>
  );
}
