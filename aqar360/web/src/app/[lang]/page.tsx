import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/JsonLd";
import { Carousel } from "@/components/site/Carousel";
import { PropertyCardLink } from "@/components/site/PropertyCards";
import { SearchCard } from "@/components/site/Search";
import { getDictionary } from "@/i18n/dictionaries";
import { companyName } from "@/lib/config";
import { getFormConfig, getProperties } from "@/lib/content";
import { type LangParams, langOf } from "@/lib/params";
import { organizationLd, pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  return pageMetadata(lang, "", companyName[lang], getDictionary(lang).meta.description);
}

/** Home (approved design): the slogan, the villa and the search card; what is available now for rent, then for sale;
 *  then the map. Nothing else. */
export default async function HomePage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const t = dict.site;
  const base = `/${lang}`;
  const [all, config] = await Promise.all([getProperties(lang), getFormConfig(lang)]);
  const rent = all.filter((p) => p.purpose !== "sale").sort((a, b) => (b.rent_price ?? 0) - (a.rent_price ?? 0)).slice(0, 9);
  const sale = all.filter((p) => p.purpose !== "rent").sort((a, b) => (a.sale_price ?? 0) - (b.sale_price ?? 0)).slice(0, 9);
  const row = (title: string, items: typeof all, only: "sale" | "rent", href: string, grey?: boolean) => (
    <section className={grey ? "sec grey" : "sec"}>
      <div className="wrap">
        <div className="sh c"><h2>{title}</h2>{items.length > 0 && <Link className="more" href={href}>{t.viewAll}</Link>}</div>
        {items.length === 0 && <p className="muted" style={{ textAlign: "center" }}>{t.comingSoon}</p>}
      </div>
      {items.length > 0 && (
        <Carousel label={title} itemLabel={dict.ui.listing}>
          {items.map((p) => <PropertyCardLink key={p.code} lang={lang} dict={dict} p={p} only={only} />)}
        </Carousel>
      )}
    </section>
  );

  return (
    <>
      <section className="hhero">
        <div className="in-h">
          <h1>{t.slogan1}<br /><span className="grad">{t.slogan2}</span></h1>
          <img className="villa" src="/img/villa.webp" width={1600} height={720} fetchPriority="high"
            alt={lang === "ar" ? "فيلا عصرية من طابق واحد بسقف مائل وباب خشبي ومدخنة حجرية" : "A modern single-storey villa with a sloped roof, wooden door and stone chimney"} />
          <SearchCard lang={lang} dict={dict} types={config?.options["Aqar Search Request"]?.property_type ?? []} />
        </div>
      </section>

      {row(t.rentTitle, rent, "rent", `${base}/find-me-a-property?purpose=Rent`)}
      {row(t.saleTitle, sale, "sale", `${base}/find-me-a-property?purpose=Buy`, true)}

      <section className="sec">
        <div className="wrap">
          <div className="mapband">
            <div>
              <h2>{dict.ui.mapTitle}</h2>
              <p>{t.mapText}</p>
              <Link className="btn" href={`${base}/projects#projects-map`}>{dict.ui.openMap}</Link>
            </div>
            <svg viewBox="0 0 420 260" aria-hidden="true"><rect width="420" height="260" fill="#e9e8e4" /><path d="M0 0h420v70c-60 10-120 40-200 38S60 80 0 96z" fill="#c9d6dd" /><path d="M0 190C120 170 260 200 420 160" stroke="#fff" strokeWidth="10" fill="none" /><path d="M150 260 230 110" stroke="#fff" strokeWidth="6" /><g fill="#1020f0" stroke="#fff" strokeWidth="3"><circle cx="96" cy="150" r="9" /><circle cx="210" cy="140" r="9" /><circle cx="300" cy="172" r="9" /><circle cx="356" cy="128" r="9" /></g></svg>
          </div>
        </div>
      </section>
      <JsonLd data={organizationLd(lang)} />
    </>
  );
}
