import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { LocationMap } from "@/components/projects/LocationMap";
import { houseArt, WaLogo } from "@/components/site/art";
import { Gallery } from "@/components/site/Gallery";
import { governorateName, propertyPrice, propertyTitle } from "@/components/site/PropertyCards";
import { getDictionary, optionLabel } from "@/i18n/dictionaries";
import { isLocale, type Locale, siteUrl } from "@/lib/config";
import { getContact, getProperty } from "@/lib/content";
import { fill, formatters } from "@/lib/format";
import { breadcrumbLd, pageMetadata, placeLd } from "@/lib/seo";

type Props = { params: Promise<{ lang: string; code: string }> };

async function load(params: Props["params"]) {
  const { lang, code } = await params;
  if (!isLocale(lang)) notFound();
  const property = await getProperty(lang, decodeURIComponent(code));
  if (!property) notFound();
  return { lang: lang as Locale, property };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, property: p } = await load(params);
  const dict = getDictionary(lang);
  const text = p.description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
  return pageMetadata(lang, `/properties/${encodeURIComponent(p.code)}`, propertyTitle(dict, p), text || dict.meta.description);
}

/** One property (approved design): title block with price and WhatsApp, photos, details, description and the map. */
export default async function PropertyPage({ params }: Props) {
  const { lang, property: p } = await load(params);
  const dict = getDictionary(lang);
  const t = dict.site.property;
  const c = dict.site.card;
  const u = dict.ui;
  const fmt = formatters(lang);
  const contact = await getContact();
  const title = propertyTitle(dict, p);
  const path = `/${lang}/properties/${encodeURIComponent(p.code)}`;
  const only = p.purpose === "sale_or_rent" ? undefined : p.purpose;
  const governorate = governorateName(lang, p.governorate);
  const C = lang === "ar" ? "، " : ", ";
  const wa = contact.whatsapp
    ? `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(fill(t.whatsappText, { code: p.code, url: `${siteUrl}${path}` }))}` : null;
  const crumbs = [{ name: dict.nav.home, path: `/${lang}` }, { name: dict.site.results.title, path: `/${lang}/find-me-a-property` }, { name: title, path }];
  const facts = [
    [t.type, optionLabel(dict, p.kind)], [t.governorate, governorate], [t.area, [p.area, p.wilayat].filter(Boolean).join(C) || null],
    [c.beds, p.bedrooms ? fmt.amount(p.bedrooms) : null], [c.baths, p.bathrooms ? fmt.amount(p.bathrooms) : null],
    [t.size, p.size_sqm ? `${fmt.amount(p.size_sqm)} ${c.sqm}` : null], [t.furnished, p.furnished ? optionLabel(dict, p.furnished) : null],
    [u.reference, p.code],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <div className="wrap">
      <div className="dh">
        <div className="crumb"><Link href={`/${lang}/find-me-a-property`}>{dict.site.nav.find}</Link> {lang === "ar" ? "‹" : "›"} {title}</div>
        <div className="k">{p.purpose === "rent" ? c.forRent : p.purpose === "sale" ? c.forSale : c.saleOrRent}</div>
        <h1>{title}</h1>
        <div className="loc">{[[p.area, p.wilayat].filter(Boolean).join(C), governorate].filter(Boolean).join(" · ")}</div>
        <div className="pr">{propertyPrice(lang, c, p, only)}</div>
        <div className="acts">
          {wa && <a className="btn" href={wa} target="_blank" rel="noopener noreferrer"><WaLogo size={18} /> {t.askWhatsapp}</a>}
          <Link className="btn ghost" href={`/${lang}/contact`}>{dict.site.nav.contact}</Link>
        </div>
      </div>

      <Gallery images={p.gallery} title={title} fallback={[houseArt(p.kind, p.purpose === "rent", p.code)]}
        illustration={u.illustration} photoLabel={t.photos} />

      <div className="dsec"><h2>{u.details}</h2><div className="specs">{facts.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div></div>

      {p.description && (
        <div className="dsec"><h2>{t.description}</h2>
          <div className="dprose" dir="auto">{p.description.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}</div></div>
      )}

      {p.media.length > 0 && (
        <div className="dsec"><h2>{u.videos}</h2>
          <div className="embeds">{p.media.map((m) => (
            <div key={m.src} className={`embed ${m.kind}${m.tall ? " tall" : ""}`}>
              <iframe src={m.src} title={title} loading="lazy" allowFullScreen
                allow="autoplay; encrypted-media; picture-in-picture; clipboard-write" />
            </div>))}
          </div></div>
      )}

      {p.point && (
        <div className="dsec">
          <h2>{t.location}</h2>
          <LocationMap lang={lang} point={p.point} label={`${t.location}: ${title}`} loadingText={t.loadingMap} />
          {!p.exact && <p className="fine" style={{ marginTop: 10 }}>{t.approx}</p>}
        </div>
      )}

      <p style={{ margin: "40px 0 96px" }}><Link className="more" href={`/${lang}/find-me-a-property`}>{u.allProperties}</Link></p>

      <JsonLd data={breadcrumbLd(crumbs)} />
      <JsonLd data={placeLd(path, title, p.description.slice(0, 200), p.area, p.exact ? p.point : null, p.gallery[0])} />
    </div>
  );
}
