import Link from "next/link";

import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import type { PropertyCard } from "@/lib/content";
import { formatters } from "@/lib/format";
import { GOVERNORATES } from "@/lib/governorates";

import { Art, houseArt } from "./art";

type Card = Dictionary["site"]["card"];

/** "650 OMR / month" for rent, "120,000 OMR" for sale; both when a property is offered either way. */
export function propertyPrice(lang: Locale, t: Card, p: Pick<PropertyCard, "purpose" | "sale_price" | "rent_price">, only?: "sale" | "rent") {
  const fmt = formatters(lang);
  const sale = p.sale_price && only !== "rent" ? `${fmt.amount(p.sale_price)} ${t.omr}` : null;
  const rent = p.rent_price && only !== "sale" ? `${fmt.amount(p.rent_price)} ${t.omr} ${t.perMonth}` : null;
  return [sale, rent].filter(Boolean).join(" · ") || t.priceOnRequest;
}

/** "Apartment in Al Mouj": the website never shows the internal title or the owner. */
export const propertyTitle = (dict: Dictionary, p: Pick<PropertyCard, "kind" | "area">) =>
  [optionLabel(dict, p.kind), p.area && `${dict.site.card.in} ${p.area}`].filter(Boolean).join(" ");

export const governorateName = (lang: Locale, slug: string | null) => GOVERNORATES.find((g) => g.slug === slug)?.[lang] ?? null;

/** "3 bedrooms · 160 m² · Muscat" */
export function propertyMeta(lang: Locale, dict: Dictionary, p: PropertyCard) {
  const fmt = formatters(lang);
  const beds = p.bedrooms ? fmt.count(dict.pages.map.bedroomsCount, p.bedrooms) : null;
  return [beds, p.size_sqm ? `${fmt.amount(p.size_sqm)} ${dict.site.card.sqm}` : null, governorateName(lang, p.governorate)]
    .filter(Boolean).join(" · ");
}

/** Property card of the approved design: photo (or a drawing until photos arrive), for rent / for sale, title, price, facts. */
export function PropertyCardLink({ lang, dict, p, only }: { lang: Locale; dict: Dictionary; p: PropertyCard; only?: "sale" | "rent" }) {
  const t = dict.site.card;
  const rent = only ? only === "rent" : p.purpose === "rent";
  return (
    <Link className="pc" href={`/${lang}/properties/${encodeURIComponent(p.code)}`} draggable={false}>
      <div className="im">
        {p.image ? <img src={p.image} alt="" loading="lazy" draggable={false} /> : <Art svg={houseArt(p.kind, rent, p.code)} />}
        <span className={rent ? "badge r" : "badge s"}>{rent ? t.forRent : p.purpose === "sale_or_rent" && !only ? t.saleOrRent : t.forSale}</span>
      </div>
      <div className="bd">
        <h3>{propertyTitle(dict, p)}</h3>
        <div className="pr">{propertyPrice(lang, t, p, only)}</div>
        <div className="mt">{propertyMeta(lang, dict, p)}</div>
      </div>
    </Link>
  );
}

/** Questions for one page, in the design's plus/close list. */
export function Faq({ title, items, grey }: { title: string; items: { q: string; a: string }[]; grey?: boolean }) {
  return (
    <section className={grey ? "sec grey" : "sec"}>
      <div className="wrap">
        <h2 style={{ fontSize: "clamp(28px,4vw,40px)", marginBottom: 16 }}>{title}</h2>
        <div className="faq">
          {items.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
        </div>
      </div>
    </section>
  );
}
