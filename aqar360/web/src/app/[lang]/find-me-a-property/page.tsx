import type { Metadata } from "next";

import { FormsClosed } from "@/components/forms/FormStates";
import { SearchRequestForm } from "@/components/forms/SearchRequestForm";
import { home, PageHead } from "@/components/PageHead";
import { FindListings, type FindFilters } from "@/components/site/FindListings";
import { Faq } from "@/components/site/PropertyCards";
import { getDictionary } from "@/i18n/dictionaries";
import { getFormConfig, getProperties } from "@/lib/content";
import { GOVERNORATES } from "@/lib/governorates";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/find-me-a-property";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const t = getDictionary(lang).pages.find;
  return pageMetadata(lang, PATH, getDictionary(lang).site.results.title, t.description);
}

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** "Find me a property" (buy and rent together): the properties with filters, then the request form for anything
 *  we have not listed, then questions. Each property shows its exact area on its own page. */
export default async function FindPropertyPage({ params, searchParams }: LangParams & Search) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const u = dict.ui;
  const q = await searchParams;
  const one = (k: string) => (Array.isArray(q[k]) ? q[k][0] : q[k]) || "";
  const purpose = one("purpose");
  const gov = GOVERNORATES.some((g) => g.slug === one("gov")) ? one("gov") : "";
  const initial: FindFilters = { purpose: purpose === "Buy" || purpose === "Rent" ? purpose : "",
    type: one("type") || one("property_type"), gov, city: gov ? one("city") : "" };
  const [config, all] = await Promise.all([getFormConfig(lang), getProperties(lang)]);
  return (
    <>
      <PageHead lang={lang} title={u.findTitle} summary={u.findSummary}
        crumbs={[home(lang, dict.nav.home), { name: dict.site.results.title, path: `/${lang}${PATH}` }]} />
      <div className="wrap">
        <FindListings lang={lang} dict={dict} all={all} initial={initial}
          types={config?.options["Aqar Search Request"]?.property_type ?? []} />
      </div>
      <section className="sec" id="request">
        <div className="wrap" style={{ maxWidth: 780 }}>
          <h2 style={{ fontSize: "clamp(30px,4vw,40px)" }}>{u.notFoundTitle}<br /><span style={{ color: "var(--mut)" }}>{u.notFoundSub}</span></h2>
          <p className="sub">{u.notFoundText}</p>
          {config ? <SearchRequestForm lang={lang} dict={dict} config={config} /> : <FormsClosed lang={lang} dict={dict} />}
        </div>
      </section>
      <Faq title={dict.site.faqTitle} items={dict.site.faq.find} grey />
    </>
  );
}
