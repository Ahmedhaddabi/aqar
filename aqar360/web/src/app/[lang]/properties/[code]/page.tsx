import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PLATFORM_MARKS } from "@/components/forms/platform-marks";
import { JsonLd } from "@/components/JsonLd";
import { LocationMap } from "@/components/projects/LocationMap";
import { houseArt, WaLogo } from "@/components/site/art";
import { featureIcon, Icon2, type IconName } from "@/components/site/icons";
import { PropertyPhotos } from "@/components/site/PropertyPhotos";
import { governorateName, PriceView, propertyTitle } from "@/components/site/PropertyCards";
import { getDictionary, optionLabel } from "@/i18n/dictionaries";
import { isLocale, type Locale, siteUrl } from "@/lib/config";
import { getContact, getProperty } from "@/lib/content";
import { fill, formatters } from "@/lib/format";
import { splitListingText } from "@/lib/listing-text";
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

/** One property (final design 2026-12-12): title and place; tall photos beside the price, rooms, WhatsApp / call and the
 *  features; then the map and the things to know (contract, viewing). Feature lists come from the "•" lines of the description. */
export default async function PropertyPage({ params }: Props) {
  const { lang, property: p } = await load(params);
  const dict = getDictionary(lang);
  const t = dict.site.property;
  const t2 = dict.site.prop2;
  const c = dict.site.card;
  const u = dict.ui;
  const fmt = formatters(lang);
  const contact = await getContact();
  const title = propertyTitle(dict, p);
  const path = `/${lang}/properties/${encodeURIComponent(p.code)}`;
  const only = p.purpose === "sale_or_rent" ? undefined : p.purpose;
  const rent = p.purpose === "rent";
  const governorate = governorateName(lang, p.governorate);
  const C = lang === "ar" ? "، " : ", ";
  const wa = contact.whatsapp
    ? `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(fill(t.whatsappText, { code: p.code, url: `${siteUrl}${path}` }))}` : null;
  const phone = contact.phone.replace(/[^\d+]/g, "");
  const gmaps = p.point ? `https://www.google.com/maps/search/?api=1&query=${p.point[1]},${p.point[0]}` : null;
  const crumbs = [{ name: dict.nav.home, path: `/${lang}` }, { name: dict.site.results.title, path: `/${lang}/find-me-a-property` }, { name: title, path }];
  const text = splitListingText(p.description);
  const place = [[p.area, p.wilayat].filter(Boolean).join(C), governorate].filter(Boolean).join(" · ");
  const specs = [
    p.bedrooms ? ["bed", fmt.amount(p.bedrooms), p.bedrooms === 1 ? t2.bedroom : t2.bedrooms] : null,
    p.bathrooms ? ["bath", fmt.amount(p.bathrooms), p.bathrooms === 1 ? t2.bathroom : t2.bathrooms] : null,
    p.size_sqm ? ["size", fmt.amount(p.size_sqm), c.sqm] : null,
    ["type", optionLabel(dict, p.kind), t2.type],
  ].filter(Boolean) as [IconName, string, string][];
  const instagram = p.media.find((m) => m.kind === "instagram")?.url ?? null;
  const contract = text.contract.length ? text.contract : rent ? t2.rentTerms : p.purpose === "sale" ? t2.buyTerms : [];

  return (
    <div className="wrap">
      <div className="abh">
        <div className="crumb"><Link href={`/${lang}/find-me-a-property`}>{dict.site.nav.find}</Link> {lang === "ar" ? "‹" : "›"} {title}</div>
        <h1>{title}</h1>
        <div className="abmeta">
          <span className={rent ? "pill r" : "pill s"}>{rent ? c.forRent : p.purpose === "sale" ? c.forSale : c.saleOrRent}</span>
          {place && (gmaps ? <a className="loclink" href={gmaps} target="_blank" rel="noopener noreferrer"><Icon2 name="pin" />{place}</a>
            : <span className="loclink"><Icon2 name="pin" />{place}</span>)}
        </div>
      </div>

      <div className="ab2">
        <PropertyPhotos images={p.gallery} fallback={houseArt(p.kind, rent, p.code)} title={title} illustration={u.illustration}
          instagram={instagram} t={{ prev: c.prev, next: c.next, close: t2.close, swipe: t2.swipe, instagram: t2.instagram }} />
        <div className="abside">
          <div className="abprice"><PriceView lang={lang} t={c} p={p} only={only} /></div>
          <div className="abspecs">{specs.map(([icon, v, l]) => <div key={l}><Icon2 name={icon} /><b>{v}</b><small>{l}</small></div>)}</div>
          <div className="abbtns">
            {wa && <a className="btn big" href={wa} target="_blank" rel="noopener noreferrer"><WaLogo size={18} /><span>{t2.whatsappUs}</span></a>}
            {phone ? <a className="btn ghost big" href={`tel:${phone}`}><Icon2 name="phone" /><span>{t2.call} <span dir="ltr">{contact.phone}</span></span></a>
              : <Link className="btn ghost big" href={`/${lang}/contact`}>{dict.site.nav.contact}</Link>}
          </div>
          <p className="abref">{t2.reference} <span dir="ltr">{p.code}</span></p>
          {text.offers.length > 0 && (
            <div className="absec2"><h2>{t2.offers}</h2>
              {text.offers.map((g, k) => (
                <div key={k}>
                  {g.heading && <p className="offgrp">{g.heading}</p>}
                  <ul className="offers">{g.items.map((it) => <li key={it}><Icon2 name={featureIcon(it)} /><span>{it}</span></li>)}</ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="ab3">
        {p.point && (
          <div className="absec2"><h2>{t2.where}</h2>
            <div className="abmap">
              <LocationMap lang={lang} point={p.point} label={`${t.location}: ${title}`} loadingText={t.loadingMap} />
              {gmaps && <a className="gm" href={gmaps} target="_blank" rel="noopener noreferrer"><Icon2 name="pin" /><span>{t2.openMaps}</span></a>}
            </div>
            {text.location && <p className="knowline">{text.location}</p>}
            {!p.exact && <p className="fine" style={{ marginTop: 10 }}>{t.approx}</p>}
          </div>
        )}
        <div className="absec2"><h2>{t2.know}</h2>
          <div className="know">
            {contract.length > 0 && <div><h3>{rent || text.contract.length ? t2.contract : t2.buying}</h3>{contract.map((l) => <p key={l}>{l}</p>)}</div>}
            <div><h3>{t2.viewing}</h3><p>{text.viewing ?? t2.viewingText}</p></div>
          </div>
        </div>
      </div>

      {[...text.intro, ...text.more].length > 0 && (
        <div className="dsec"><h2>{t2.about}</h2>
          <div className="dprose" dir="auto">{[...text.intro, ...text.more].map((para, i) => <p key={i}>{para}</p>)}</div></div>
      )}

      {p.media.length > 0 && (
        <div className="dsec"><h2>{u.videos}</h2>
          {/* Instagram's embed often stays blank on phones (Safari blocks its cookies), so Instagram posts open in the app instead. */}
          <div className="embeds">{p.media.map((m) => m.kind === "instagram" ? (
            <a key={m.src} className="igcard" href={m.url} target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PLATFORM_MARKS.Instagram.d ?? ""} /></svg>
              <span><b>{t2.watchIg}</b><small>instagram.com</small></span>
            </a>
          ) : (
            <div key={m.src} className={`embed ${m.kind}${m.tall ? " tall" : ""}`}>
              <iframe src={m.src} title={title} loading="lazy" allowFullScreen
                allow="autoplay; encrypted-media; picture-in-picture; clipboard-write" />
            </div>))}
          </div></div>
      )}

      <p style={{ margin: "40px 0 96px" }}><Link className="more" href={`/${lang}/find-me-a-property`}>{u.allProperties}</Link></p>

      <JsonLd data={breadcrumbLd(crumbs)} />
      <JsonLd data={placeLd(path, title, p.description.slice(0, 200), p.area, p.exact ? p.point : null, p.gallery[0])} />
    </div>
  );
}
