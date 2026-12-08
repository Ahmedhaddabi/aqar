import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Icon } from "@/components/Icon";
import { JsonLd } from "@/components/JsonLd";
import { LocationMap } from "@/components/projects/LocationMap";
import { ProjectGallery } from "@/components/projects/ProjectGallery";
import { propertyPrice, propertyTitle } from "@/components/site/PropertyCards";
import { getDictionary, optionLabel } from "@/i18n/dictionaries";
import { isLocale, type Locale, siteUrl } from "@/lib/config";
import { getContact, getProperty } from "@/lib/content";
import { fill, formatters } from "@/lib/format";
import { GOVERNORATES } from "@/lib/governorates";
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

/** One property: photos, price, the facts, the exact area and governorate, a map, and WhatsApp / call to ask about it. */
export default async function PropertyPage({ params }: Props) {
  const { lang, property: p } = await load(params);
  const dict = getDictionary(lang);
  const t = dict.site.property;
  const c = dict.site.card;
  const fmt = formatters(lang);
  const contact = await getContact();
  const title = propertyTitle(dict, p);
  const path = `/${lang}/properties/${encodeURIComponent(p.code)}`;
  const only = p.purpose === "sale_or_rent" ? undefined : p.purpose;
  const price = propertyPrice(lang, c, p, only);
  const governorate = GOVERNORATES.find((g) => g.slug === p.governorate)?.[lang];
  const wa = contact.whatsapp
    ? `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(fill(t.whatsappText, { code: p.code, url: `${siteUrl}${path}` }))}` : null;
  const crumbs = [{ name: dict.nav.home, path: `/${lang}` }, { name: dict.site.results.title, path: `/${lang}/find-me-a-property` }, { name: title, path }];
  const facts = [
    [t.type, optionLabel(dict, p.kind)],
    [t.area, [p.area, p.wilayat].filter(Boolean).join(lang === "ar" ? "، " : ", ") || null],
    [t.governorate, governorate ?? null],
    [c.beds, p.bedrooms ? String(p.bedrooms) : null],
    [c.baths, p.bathrooms ? String(p.bathrooms) : null],
    [t.size, p.size_sqm ? `${fmt.amount(p.size_sqm)} ${c.sqm}` : null],
    [t.furnished, p.furnished ? optionLabel(dict, p.furnished) : null],
    [t.ref, p.code],
  ].filter(([, v]) => v) as [string, string][];
  const actions = (
    <>
      {wa && <a className="btn primary" href={wa} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" size={18} /> {t.askWhatsapp}</a>}
      {contact.phone && <a className="btn secondary" href={`tel:${contact.phone.replace(/\s/g, "")}`}><Icon name="phone" size={18} /> {t.call}</a>}
    </>
  );

  return (
    <>
      <section className="project-hero">
        <div className="container">
          <nav className="breadcrumbs" aria-label="breadcrumbs">
            {crumbs.map((cr, i) => (
              <span key={cr.path}>{i > 0 && " / "}{i < crumbs.length - 1 ? <Link href={cr.path}>{cr.name}</Link> : cr.name}</span>
            ))}
          </nav>
          <div className="project-top">
            <ProjectGallery dict={dict} title={title} images={p.gallery.map((image) => ({ image, caption: null }))} />
            <aside className="project-summary card">
              <span className="tag">{p.purpose === "rent" ? c.forRent : p.purpose === "sale" ? c.forSale : c.saleOrRent}</span>
              <h1>{title}</h1>
              <p className="muted">{[p.area, p.wilayat, governorate].filter(Boolean).join(lang === "ar" ? "، " : ", ")}</p>
              <p className="price">{price}</p>
              <div className="project-actions">{actions}</div>
            </aside>
          </div>
        </div>
      </section>

      <div className="container project-body">
        <section>
          <h2>{t.details}</h2>
          <dl className="project-facts">
            {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </section>

        {p.description && (
          <section>
            <h2>{t.description}</h2>
            <div className="prose" dir="auto">{p.description.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}</div>
          </section>
        )}

        {p.point && (
          <section>
            <h2>{t.location}</h2>
            <LocationMap lang={lang} point={p.point} label={`${t.location}: ${title}`} loadingText={t.loadingMap} />
            {!p.exact && <p className="muted" style={{ marginTop: 10 }}>{t.approx}</p>}
          </section>
        )}

        <p><Link className="link" href={`/${lang}/find-me-a-property?purpose=${p.purpose === "rent" ? "Rent" : "Buy"}`}>← {t.back}</Link></p>
      </div>

      {/* Phones: the main action stays reachable while scrolling. */}
      {wa && (
        <div className="project-sticky">
          <span><strong>{title}</strong><span>{price}</span></span>
          <a className="btn primary" href={wa} target="_blank" rel="noopener noreferrer">{t.askWhatsapp}</a>
        </div>
      )}

      <JsonLd data={breadcrumbLd(crumbs)} />
      <JsonLd data={placeLd(path, title, p.description.slice(0, 200), p.area, p.exact ? p.point : null, p.gallery[0])} />
    </>
  );
}
