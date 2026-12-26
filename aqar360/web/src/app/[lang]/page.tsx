import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/JsonLd";
import { Carousel } from "@/components/site/Carousel";
import { PropertyCardLink } from "@/components/site/PropertyCards";
import { SearchCard } from "@/components/site/Search";
import { companyName } from "@/lib/config";
import { getFormConfig, getProperties, siteDictionary } from "@/lib/content";
import { type LangParams, langOf } from "@/lib/params";
import { organizationLd, pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  return pageMetadata(lang, "", companyName[lang], (await siteDictionary(lang)).meta.description);
}

/** Home (approved design): the slogan, the villa and the search card; what is available now for rent, then for sale;
 *  nothing else (final design 2026-12-12 dropped the map band). */
export default async function HomePage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = await siteDictionary(lang);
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
            alt={lang === "ar" ? "فيلا عصرية من دور واحد بسقف مائل وباب خشب ومدخنة حجر" : "A modern single-storey villa with a sloped roof, wooden door and stone chimney"} />
          <SearchCard lang={lang} dict={dict} types={config?.options["Aqar Search Request"]?.property_type ?? []} areas={config?.areas ?? []} />
        </div>
      </section>

      {row(t.rentTitle, rent, "rent", `${base}/find-me-a-property?purpose=Rent`)}
      {row(t.saleTitle, sale, "sale", `${base}/find-me-a-property?purpose=Buy`, true)}

      <JsonLd data={organizationLd(lang)} />
    </>
  );
}
