// Everyday places on our maps (mosques, malls and supermarkets, clinics, schools, cafés), so a map feels alive.
// They come from the map tiles themselves (OpenStreetMap data in the OpenMapTiles "poi" layer): no extra service or cost.
import type { Map as MapLibreMap } from "maplibre-gl";

import type { Locale } from "@/lib/config";

/** Category colours: kept clear of the listing pins (blue for sale, orange for rent, black for projects). */
export const PLACE_COLOURS = {
  mosque: "#2f8f5b",
  shopping: "#8a4fd0",
  health: "#e0245e",
  school: "#c9971b",
  food: "#8b5e3c",
} as const;

const CLASSES: Record<keyof typeof PLACE_COLOURS, string[]> = {
  mosque: ["place_of_worship"],
  shopping: ["shop", "grocery", "clothing_store", "department_store", "mall", "supermarket"],
  health: ["hospital", "pharmacy", "doctors", "clinic", "dentist"],
  school: ["school", "college", "kindergarten", "university"],
  food: ["cafe", "restaurant", "fast_food", "bakery", "ice_cream"],
};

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
      const colour: unknown[] = ["match", ["get", "class"]];
      for (const [cat, classes] of Object.entries(CLASSES)) colour.push(classes, PLACE_COLOURS[cat as keyof typeof PLACE_COLOURS]);
      colour.push("#8e8e93");
      const all = Object.values(CLASSES).flat();
      const filter = ["in", ["get", "class"], ["literal", all]] as const;
      const name = lang === "ar"
        ? ["coalesce", ["get", "name:ar"], ["get", "name"]]
        : ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
      map.addLayer({
        id: "aqar-places", type: "circle", source, "source-layer": "poi", minzoom: 12.5,
        filter: filter as never,
        paint: {
          "circle-color": colour as never,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 12.5, 3, 16, 5.5],
          "circle-stroke-color": "#fff", "circle-stroke-width": 1.5, "circle-opacity": 0.9,
        },
      });
      map.addLayer({
        id: "aqar-places-names", type: "symbol", source, "source-layer": "poi", minzoom: 14.5,
        filter: filter as never,
        layout: {
          "text-field": name as never, "text-font": font, "text-size": 11.5, "text-offset": [0, 0.9], "text-anchor": "top",
          "text-max-width": 9, "text-optional": true,
        },
        paint: { "text-color": "#515154", "text-halo-color": "#fff", "text-halo-width": 1.4 },
      });
    } catch {
      /* the map still shows our listings */
    }
  };
  if (map.isStyleLoaded()) add();
  else map.once("load", add);
}
