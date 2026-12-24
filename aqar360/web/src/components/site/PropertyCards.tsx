import Link from "next/link";

import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import type { PropertyCard } from "@/lib/content";
import { formatters } from "@/lib/format";
import { GOVERNORATES } from "@/lib/governorates";

import { houseArt, Money } from "./art";
import { PhotoStrip } from "./PhotoStrip";

type Card = Dictionary["site"]["card"];

/** "650 OMR / month" for rent, "120,000 OMR" for sale; both when a property is offered either way (plain text, for maps). */
export function propertyPrice(lang: Locale, t: Card, p: Pick<PropertyCard, "purpose" | "sale_price" | "rent_price">, only?: "sale" | "rent") {
  const fmt = formatters(lang);
  const sale = p.sale_price && only !== "rent" ? `${fmt.amount(p.sale_price)} ${t.omr}` : null;
  const rent = p.rent_price && only !== "sale" ? `${fmt.amount(p.rent_price)} ${t.omr} ${t.perMonth}` : null;
  return [sale, rent].filter(Boolean).join(" · ") || t.priceOnRequest;
}

/** The same with the rial sign (final design): "﷼ 650 / month". */
export function PriceView({ lang, t, p, only }: { lang: Locale; t: Card; p: Pick<PropertyCard, "purpose" | "sale_price" | "rent_price">; only?: "sale" | "rent" }) {
  const fmt = formatters(lang);
  const parts = [
    p.sale_price && only !== "rent" ? <span key="s"><b><Money amount={fmt.amount(p.sale_price)} label={t.omr} /></b></span> : null,
    p.rent_price && only !== "sale" ? <span key="r"><b><Money amount={fmt.amount(p.rent_price)} label={t.omr} /></b> {t.perMonth}</span> : null,
  ].filter(Boolean);
  if (!parts.length) return <>{t.priceOnRequest}</>;
  return <>{parts.map((x, k) => <span key={k}>{k > 0 && " · "}{x}</span>)}</>;
}

/** The listing's own name, else "Apartment in Al Mouj": the website never shows the internal title or the owner. */
export const propertyTitle = (dict: Dictionary, p: Pick<PropertyCard, "kind" | "area" | "name">) =>
  p.name || [optionLabel(dict, p.kind), p.area && `${dict.site.card.in} ${p.area}`].filter(Boolean).join(" ");

export const governorateName = (lang: Locale, slug: string | null) => GOVERNORATES.find((g) => g.slug === slug)?.[lang] ?? null;

/** "3 bedrooms · 160 m² · Muscat" */
export function propertyMeta(lang: Locale, dict: Dictionary, p: PropertyCard) {
  const fmt = formatters(lang);
  const beds = p.bedrooms ? fmt.count(dict.pages.map.bedroomsCount, p.bedrooms) : null;
  return [beds, p.size_sqm ? `${fmt.amount(p.size_sqm)} ${dict.site.card.sqm}` : null, governorateName(lang, p.governorate)]
    .filter(Boolean).join(" · ");
}

/** Property card of the final design (2026-12-12): tall swipeable photos, for rent / for sale, title, place, rooms and size, price. */
export function PropertyCardLink({ lang, dict, p, only }: { lang: Locale; dict: Dictionary; p: PropertyCard; only?: "sale" | "rent" }) {
  const t = dict.site.card;
  const fmt = formatters(lang);
  const rent = only ? only === "rent" : p.purpose === "rent";
  const place = [p.area, p.wilayat].filter(Boolean).join(lang === "ar" ? "، " : ", ");
  const facts = [p.bedrooms ? fmt.count(dict.pages.map.bedroomsCount, p.bedrooms) : null,
    p.size_sqm ? `${fmt.amount(p.size_sqm)} ${t.sqm}` : null, p.bedrooms ? null : optionLabel(dict, p.kind)].filter(Boolean).join(" · ");
  return (
    <Link className="pc" href={`/${lang}/properties/${encodeURIComponent(p.code)}`} draggable={false}>
      <div className="im">
        <PhotoStrip images={p.images?.length ? p.images : p.image ? [p.image] : []} fallback={houseArt(p.kind, rent, p.code)}
          prevLabel={t.prev} nextLabel={t.next} />
        <span className={rent ? "badge r" : "badge s"}>{rent ? t.forRent : p.purpose === "sale_or_rent" && !only ? t.saleOrRent : t.forSale}</span>
      </div>
      <div className="bd">
        <h3>{propertyTitle(dict, p)}</h3>
        {place && <p className="cl">{place}</p>}
        {facts && <p className="cl">{facts}</p>}
        <p className="cp"><PriceView lang={lang} t={t} p={p} only={only} /></p>
      </div>
    </Link>
  );
}

/** Questions for one page, in the design's plus/close list. */
export function Faq({ title, items, grey, flush }: { title: string; items: { q: string; a: string }[]; grey?: boolean; /** no space above */ flush?: boolean }) {
  return (
    <section className={grey ? "sec grey" : "sec"} style={flush ? { paddingTop: 0 } : undefined}>
      <div className="wrap">
        <h2 style={{ fontSize: "clamp(28px,4vw,40px)", marginBottom: 16 }}>{title}</h2>
        <div className="faq">
          {items.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
        </div>
      </div>
    </section>
  );
}
