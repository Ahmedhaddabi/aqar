import { optionLabel } from "@/i18n/dictionaries";

import { money, siteDict } from "./format";
import type { AdminDict, AdminLang } from "./i18n";
import { fill } from "./i18n";

type Row = { kind: string; subtype: string | null; propertyType: string | null; budgetMax: number | null; areaIds: number[]; bedroomsMin: number | null };

/** What the customer wants in one line: "Rent · Villa · 3+ bedrooms · Qurum · up to 500 OMR". */
export function wantLine(r: Row, t: AdminDict["crm"], lang: AdminLang, areas?: Map<number, string>) {
  const site = siteDict(lang);
  return [
    r.subtype ? optionLabel(site, r.subtype) : t.kinds[r.kind], r.propertyType && optionLabel(site, r.propertyType),
    r.bedroomsMin ? fill(lang === "ar" ? "{n}+ غرف" : "{n}+ bedrooms", { n: r.bedroomsMin }) : null,
    areas && r.areaIds.map((id) => areas.get(id)).filter(Boolean).join(lang === "ar" ? "، " : ", "),
    r.budgetMax && r.kind === "listing" ? money(r.budgetMax, lang) : r.budgetMax ? fill(lang === "ar" ? "حتى {n}" : "up to {n}", { n: money(r.budgetMax, lang) }) : null,
  ].filter(Boolean).join(" · ");
}
