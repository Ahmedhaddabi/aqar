import type { Metadata } from "next";
import Link from "next/link";

import { FormsClosed } from "@/components/forms/FormStates";
import { ContentForm, MarketForms } from "@/components/forms/MarketForms";
import { PlanForm } from "@/components/forms/PlanForm";
import { home, PageHead } from "@/components/PageHead";
import { Faq } from "@/components/site/PropertyCards";
import { getDictionary } from "@/i18n/dictionaries";
import { getAgreement, getFormConfig, getPlans } from "@/lib/content";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/market-my-property";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  return pageMetadata(lang, PATH, dict.site.nav.market, dict.pages.marketProperty.description);
}

/** "Market my property": the marketing packages (client brief V5, set in Admin → Marketing packages). While none is public,
 *  the earlier Marketing / Content creation forms stay. */
export default async function MarketPropertyPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const u = dict.ui;
  const [config, plans, sale, rent] = await Promise.all([getFormConfig(lang), getPlans(lang), getAgreement("sale"), getAgreement("rent")]);
  const brief = (a: typeof sale) => a && { id: a.id, title: a.title };
  return (
    <>
      <PageHead lang={lang} title={u.marketTitle} summary={plans.length ? dict.site.market.planIntro : dict.site.mk.intro}
        crumbs={[home(lang, dict.nav.home), { name: dict.site.nav.market, path: `/${lang}${PATH}` }]} />
      <div className="wrap" id="form">
        {!config ? <FormsClosed lang={lang} dict={dict} /> : !plans.length ? <MarketForms lang={lang} dict={dict} config={config} /> : (
          <section className="sec" id="packages" style={{ paddingTop: "clamp(24px,4vw,40px)" }}><div className="wrap" style={{ maxWidth: 960 }}>
            <PlanForm lang={lang} dict={dict} plans={plans} types={config.options["Aqar Opportunity Intake"].property_type.filter((x) => x !== "Project")}
              agreements={{ sale: brief(sale), rent: brief(rent) }} captcha={config.captcha_required} />
            <details style={{ marginTop: 32 }}><summary style={{ cursor: "pointer", fontWeight: 600, marginBottom: 16 }}>{dict.site.market.contentOnly}</summary>
              <ContentForm lang={lang} dict={dict} config={config} plain /></details></div></section>)}
      </div>
      <Faq title={dict.site.faqTitle} items={plans.length ? dict.site.faq.plans : dict.site.faq.market} />
    </>
  );
}
