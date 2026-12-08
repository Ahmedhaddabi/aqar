import type { Metadata } from "next";
import Link from "next/link";

import { Swipe } from "@/components/HomeParts";
import { Icon } from "@/components/Icon";
import { JsonLd } from "@/components/JsonLd";
import { SearchBox } from "@/components/site/SearchBox";
import { PropertyCardLink } from "@/components/site/PropertyCards";
import { getDictionary } from "@/i18n/dictionaries";
import { companyName } from "@/lib/config";
import { getFormConfig, getProperties } from "@/lib/content";
import { type LangParams, langOf } from "@/lib/params";
import { organizationLd, pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  return pageMetadata(lang, "", companyName[lang], getDictionary(lang).meta.description);
}

/** Home page (client feedback 2026-12-08): full-screen photo with the slogan and the search, then what is available
 *  now for rent, then for sale, then the map. Nothing else. */
export default async function HomePage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const t = dict.site;
  const base = `/${lang}`;
  const [all, config] = await Promise.all([getProperties(lang), getFormConfig(lang)]);
  const rent = all.filter((p) => p.purpose !== "sale").slice(0, 9);
  const sale = all.filter((p) => p.purpose !== "rent").slice(0, 9);
  const arrows = { prev: dict.home.prev, next: dict.home.next };
  const row = (title: string, items: typeof all, only: "sale" | "rent", href: string) => (
    <section className="container blk">
      <div className="shead"><h2>{title}</h2>{items.length > 0 && <Link className="link" href={href}>{t.viewAll}</Link>}</div>
      {items.length === 0 ? <p className="muted">{t.comingSoon}</p> : (
        <Swipe labels={arrows}>
          {items.map((p) => <PropertyCardLink key={p.code} lang={lang} dict={dict} p={p} only={only} />)}
        </Swipe>
      )}
    </section>
  );

  return (
    <div className="home">
      <section className="hero3" aria-label={`${t.slogan1} ${t.slogan2}`}>
        <div className="hphoto" style={{ backgroundImage: "url(/img/photo-1.jpg)" }} aria-hidden="true" />
        <div className="h3in">
          <h1 className="hero-h">{t.slogan1}<br />{t.slogan2}</h1>
          <SearchBox lang={lang} dict={dict} types={config?.options["Aqar Search Request"]?.property_type ?? []} />
        </div>
      </section>

      {row(t.rentTitle, rent, "rent", `${base}/find-me-a-property?purpose=Rent`)}
      {row(t.saleTitle, sale, "sale", `${base}/find-me-a-property?purpose=Buy`)}

      <section className="container blk">
        <Link className="mapcta" href={`${base}/map`}>
          <span className="mctext">
            <span className="mcic"><Icon name="map" size={22} /></span>
            <span><strong>{t.mapTitle}</strong><span className="muted">{t.mapText}</span></span>
          </span>
          <span className="mcmap" aria-hidden="true" />
          <span className="btn primary mcbtn">{t.mapCta} <span aria-hidden="true">→</span></span>
        </Link>
      </section>
      <JsonLd data={organizationLd(lang)} />
    </div>
  );
}
