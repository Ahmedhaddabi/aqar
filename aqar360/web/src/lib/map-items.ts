import type { MapItem } from "@/components/site/ProjectsMap";
import { propertyPrice, propertyTitle } from "@/components/site/PropertyCards";
import type { Dictionary } from "@/i18n/dictionaries";

import type { Locale } from "./config";
import type { ProjectCard, PropertyCard } from "./content";
import { formatters } from "./format";

/** The pins and rows of the website's map: projects first, then properties for sale or rent. */
export function mapItems(lang: Locale, dict: Dictionary, projects: ProjectCard[], properties: PropertyCard[]): MapItem[] {
  const c = dict.site.card;
  const fmt = formatters(lang);
  const k = (n: number) => (n >= 1000 ? `${fmt.amount(Math.round(n / 1000))}K` : fmt.amount(n));
  return [
    ...projects.filter((p) => p.point).map((p): MapItem => ({ key: `p-${p.id}`, kind: "project", label: p.title ?? "", area: p.area_name ?? "",
      sub: p.price_from ? `${dict.ui.from} ${fmt.amount(p.price_from)} ${c.omr}` : dict.pages.map.priceOnRequest, short: "",
      href: `/${lang}/projects/${p.slug}`, point: p.point! })),
    ...properties.filter((p) => p.point).map((p): MapItem => {
      const rent = p.purpose === "rent";
      const price = rent ? p.rent_price : p.sale_price;
      return { key: `r-${p.code}`, kind: rent ? "rent" : "sale", label: propertyTitle(dict, p), area: p.area ?? "",
        sub: propertyPrice(lang, c, p, rent ? "rent" : "sale"), short: price ? `${k(price)} ${c.omr}${rent ? ` ${c.perMonth}` : ""}` : c.priceOnRequest,
        href: `/${lang}/properties/${encodeURIComponent(p.code)}`, point: p.point! };
    }),
  ];
}
