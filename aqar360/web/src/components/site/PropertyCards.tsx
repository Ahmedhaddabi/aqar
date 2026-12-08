import Link from "next/link";

import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import type { PropertyCard } from "@/lib/content";
import { formatters } from "@/lib/format";

import { Icon } from "../Icon";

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

export function PropertyCardLink({ lang, dict, p, only }: { lang: Locale; dict: Dictionary; p: PropertyCard; only?: "sale" | "rent" }) {
  const t = dict.site.card;
  const tag = p.purpose === "rent" ? t.forRent : p.purpose === "sale" ? t.forSale : t.saleOrRent;
  return (
    <Link className="pcard" href={`/${lang}/properties/${encodeURIComponent(p.code)}`}>
      <span className="ph" style={p.image ? { backgroundImage: `url(${p.image})` } : undefined}>
        {!only && <span className="ltag">{tag}</span>}
      </span>
      <span className="pbody">
        <span className="pprice">{propertyPrice(lang, t, p, only)}</span>
        <h3>{propertyTitle(dict, p)}</h3>
        <span className="pfacts muted">
          {p.bedrooms ? <span><Icon name="bed" size={15} />{p.bedrooms}</span> : null}
          {p.bathrooms ? <span><Icon name="bath" size={15} />{p.bathrooms}</span> : null}
          {p.size_sqm ? <span dir="ltr">{formatters(lang).amount(p.size_sqm)} {t.sqm}</span> : null}
          {p.wilayat && <span><Icon name="pin" size={15} />{p.wilayat}</span>}
        </span>
      </span>
    </Link>
  );
}

export function Faq({ title, items }: { title: string; items: { q: string; a: string }[] }) {
  return (
    <section className="container section faqmini">
      <h2>{title}</h2>
      <div className="qas">
        {items.map((f) => <details className="qa" key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
      </div>
    </section>
  );
}
