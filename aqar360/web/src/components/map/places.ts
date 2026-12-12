// Everyday places on our maps (mosques, malls and supermarkets, clinics, schools, cafés), so a map feels alive.
// Shown as small white icon badges, never as coloured dots: coloured dots are our own listings.
// They come from the map tiles themselves (OpenStreetMap data in the OpenMapTiles "poi" layer): no extra service or cost.
import type { Map as MapLibreMap } from "maplibre-gl";

import type { Locale } from "@/lib/config";

/** Each kind of place is a small white badge with an icon, so it can't be mistaken for a listing (listings are coloured dots). */
const ICONS = { mosque: "🕌", shopping: "🛒", health: "🏥", school: "🎓", restaurant: "🍽️", cafe: "☕" } as const;
type Cat = keyof typeof ICONS;

const CLASSES: Record<Cat, string[]> = {
  mosque: ["place_of_worship"],
  shopping: ["shop", "grocery", "clothing_store", "department_store", "mall", "supermarket"],
  health: ["hospital", "pharmacy", "doctors", "clinic", "dentist"],
  school: ["school", "college", "kindergarten", "university"],
  restaurant: ["restaurant", "fast_food", "food_court"],
  cafe: ["cafe", "bakery", "ice_cream"],
};
// Some tiles file a restaurant under a broader class (e.g. "shop") and keep "restaurant" only in its subclass,
// so the subclass is checked first: a restaurant must never show the shopping cart.
const BY_SUBCLASS: Cat[] = ["restaurant", "cafe"];

/** A 26 px white round badge with a thin grey ring and the icon in the middle (drawn at 2x for sharp screens). */
function badge(icon: string) {
  const r = 2, size = 26 * r;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return null;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - 2 * r, 0, Math.PI * 2);
  g.fillStyle = "#fff";
  g.shadowColor = "rgba(0,0,0,.18)";
  g.shadowBlur = 3 * r;
  g.fill();
  g.shadowBlur = 0;
  g.lineWidth = 1 * r;
  g.strokeStyle = "#d2d2d7";
  g.stroke();
  g.font = `${14 * r}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(icon, size / 2, size / 2 + r);
  return { image: g.getImageData(0, 0, size, size), pixelRatio: r };
}

/** Adds the places once the style is loaded. Safe to call on any OpenMapTiles-based style; does nothing otherwise. */
export function addPlaces(map: MapLibreMap, lang: Locale) {
  const add = () => {
    try {
      const style = map.getStyle();
      const source = Object.entries(style.sources).find(([, s]) => s.type === "vector")?.[0];
      if (!source || map.getLayer("aqar-places")) return;
      // Reuse the style's own label font so Arabic and English names render.
      const font = style.layers.map((l) => (l.type === "symbol" ? l.layout?.["text-font"] : undefined))
        .find((f): f is string[] => Array.isArray(f)) ?? ["Noto Sans Regular"];
      const icon: unknown[] = ["match", ["get", "class"]];
      for (const [cat, classes] of Object.entries(CLASSES)) {
        const b = badge(ICONS[cat as Cat]);
        if (!b) return;
        if (!map.hasImage(`aqar-${cat}`)) map.addImage(`aqar-${cat}`, b.image, { pixelRatio: b.pixelRatio });
        icon.push(classes, `aqar-${cat}`);
      }
      icon.push("aqar-shopping");
      const sub = ["coalesce", ["get", "subclass"], ""];
      const iconExpr: unknown[] = ["case"];
      for (const cat of BY_SUBCLASS) iconExpr.push(["in", sub, ["literal", CLASSES[cat]]], `aqar-${cat}`);
      iconExpr.push(icon);
      const all = Object.values(CLASSES).flat();
      const filter = ["any", ["in", ["get", "class"], ["literal", all]], ["in", sub, ["literal", all]]] as const;
      const name = lang === "ar"
        ? ["coalesce", ["get", "name:ar"], ["get", "name"]]
        : ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
      map.addLayer({
        id: "aqar-places", type: "symbol", source, "source-layer": "poi", minzoom: 13,
        filter: filter as never,
        layout: {
          "icon-image": iconExpr as never, "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.7, 16, 1] as never,
          "icon-allow-overlap": false, "symbol-sort-key": ["get", "rank"] as never,
          // Names only when zoomed in close; the icon stays even when its name has no room.
          "text-field": ["step", ["zoom"], "", 14.5, name] as never, "text-font": font, "text-size": 11.5,
          "text-offset": [0, 1.2], "text-anchor": "top", "text-max-width": 9, "text-optional": true,
        },
        paint: { "icon-opacity": 0.92, "text-color": "#515154", "text-halo-color": "#fff", "text-halo-width": 1.4 },
      });
    } catch {
      /* the map still shows our listings */
    }
  };
  if (map.isStyleLoaded()) add();
  else map.once("load", add);
}
