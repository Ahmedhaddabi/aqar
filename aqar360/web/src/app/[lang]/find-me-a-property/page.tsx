import type { Metadata } from "next";
import Link from "next/link";

import { FormsClosed } from "@/components/forms/FormStates";
import { SearchRequestForm } from "@/components/forms/SearchRequestForm";
import { home, PageHead } from "@/components/PageHead";
import { SearchBox } from "@/components/site/SearchBox";
import { Faq, PropertyCardLink } from "@/components/site/PropertyCards";
import { getDictionary } from "@/i18n/dictionaries";
import { getFormConfig, getProperties } from "@/lib/content";
import { formatters } from "@/lib/format";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/find-me-a-property";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const t = getDictionary(lang).pages.find;
  return pageMetadata(lang, PATH, getDictionary(lang).site.results.title, t.description);
}

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** "Find me a property" (buy and rent together): the matching properties first, then the request form for anything
 *  we have not listed. Search by buy/rent, type and governorate; each property shows its exact area. */
export default async function FindPropertyPage({ params, searchParams }: LangParams & Search) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const t = dict.site.results;
  const q = await searchParams;
  const one = (k: string) => (Array.isArray(q[k]) ? q[k][0] : q[k]) || "";
  const values = { purpose: one("purpose"), property_type: one("property_type"), gov: one("gov") };
  const [config, all] = await Promise.all([getFormConfig(lang), getProperties(lang)]);
  const rent = values.purpose === "Rent";
  const found = all.filter((p) => (rent ? p.purpose !== "sale" : values.purpose === "Buy" ? p.purpose !== "rent" : true)
    && (!values.property_type || p.kind === values.property_type) && (!values.gov || p.governorate === values.gov));
  const only = values.purpose === "Rent" ? "rent" : values.purpose === "Buy" ? "sale" : undefined;
  return (
    <>
      <PageHead lang={lang} title={t.title} summary={t.summary} compact
        crumbs={[home(lang, dict.nav.home), { name: t.title, path: `/${lang}${PATH}` }]} />
      <section className="container section">
        <SearchBox lang={lang} dict={dict} types={config?.options["Aqar Search Request"]?.property_type ?? []} values={values} compact />
        <p className="rcount muted">{formatters(lang).count(t.count, found.length)}</p>
        {found.length === 0 ? <p className="notice">{t.none}</p> : (
          <div className="pgrid">{found.map((p) => <PropertyCardLink key={p.code} lang={lang} dict={dict} p={p} only={only} />)}</div>
        )}
        {!rent && <p><Link className="link" href={`/${lang}/projects`}>{t.projectsLink} →</Link></p>}
      </section>
      <section className="container section" id="request">
        <h2>{t.requestTitle}</h2>
        <p className="muted">{t.requestText}</p>
        <div style={{ marginTop: 20 }}>
          {config ? <SearchRequestForm lang={lang} dict={dict} config={config} /> : <FormsClosed lang={lang} dict={dict} />}
        </div>
      </section>
      <Faq title={dict.site.faqTitle} items={dict.site.faq.find} />
    </>
  );
}
