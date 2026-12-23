import type { Metadata } from "next";

import { FormsClosed } from "@/components/forms/FormStates";
import { MarketForm } from "@/components/forms/MarketForm";
import { home, PageHead } from "@/components/PageHead";
import { Faq } from "@/components/site/PropertyCards";
import { getDictionary } from "@/i18n/dictionaries";
import { getFormConfig, getPlans } from "@/lib/content";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/market-my-property";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  return pageMetadata(lang, PATH, dict.site.nav.market, dict.pages.marketProperty.description);
}

/** "Market my property" (design handoff): one form. The packages, their contents and any published price come from
 *  Admin → Marketing packages; until one is public the design's own three cards show, without a price. */
export default async function MarketPropertyPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const [config, plans] = await Promise.all([getFormConfig(lang), getPlans(lang)]);
  const packages = plans.length ? plans.map((p) => ({ key: p.key, name: p.name, features: p.features, prices: p.prices.map((x) => ({ purpose: x.purpose, total: x.total })) }))
    : dict.site.market.packages.map((p) => ({ key: p.id, name: p.name, features: p.features, prices: [] }));
  return (
    <>
      <PageHead lang={lang} title={dict.ui.marketTitle} summary={dict.site.market.planIntro}
        crumbs={[home(lang, dict.nav.home), { name: dict.site.nav.market, path: `/${lang}${PATH}` }]} />
      <section className="sec" id="form" style={{ padding: "clamp(36px,5vw,56px) 0 clamp(48px,6vw,72px)" }}>
        <div className="wrap" style={{ maxWidth: 780 }}>
          {config ? <MarketForm lang={lang} dict={dict} config={config} packages={packages} /> : <FormsClosed lang={lang} dict={dict} />}
        </div>
      </section>
      <Faq title={dict.site.faqTitle} items={dict.site.faq.market} flush />
    </>
  );
}
