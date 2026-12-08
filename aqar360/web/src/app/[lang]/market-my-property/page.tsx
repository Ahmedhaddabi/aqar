import type { Metadata } from "next";

import { FormsClosed } from "@/components/forms/FormStates";
import { PropertyIntakeForm } from "@/components/forms/PropertyIntakeForm";
import { home, PageHead } from "@/components/PageHead";
import { Faq } from "@/components/site/PropertyCards";
import { getDictionary } from "@/i18n/dictionaries";
import { getFormConfig } from "@/lib/content";
import { fill } from "@/lib/format";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/market-my-property";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  return pageMetadata(lang, PATH, dict.site.nav.market, dict.pages.marketProperty.description);
}

/** "Market my property": send a property to sell or let, and the three content packages (photos and video) on the same page.
 *  Choosing a package fills the form with "content only" and the package name. */
export default async function MarketPropertyPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const t = dict.site.market;
  const config = await getFormConfig(lang);
  const choose = (name: string) =>
    `/${lang}${PATH}?request_type=${encodeURIComponent("Content Only")}&description=${encodeURIComponent(fill(t.packageNote, { name }))}#form`;
  return (
    <>
      <PageHead lang={lang} title={dict.site.nav.market} summary={t.summary} compact
        crumbs={[home(lang, dict.nav.home), { name: dict.site.nav.market, path: `/${lang}${PATH}` }]} />
      <section className="container section" id="form">
        <h2>{t.formTitle}</h2>
        <p className="notice">{dict.pages.marketProperty.reviewNotice}</p>
        {config ? <PropertyIntakeForm lang={lang} dict={dict} config={config} /> : <FormsClosed lang={lang} dict={dict} />}
      </section>
      <section className="container section" id="packages">
        <h2>{t.packagesTitle}</h2>
        <p className="muted">{t.packagesText}</p>
        <div className="packages">
          {t.packages.map((p, i) => (
            <div key={p.id} className={i === 1 ? "package featured" : "package"}>
              <h3>{p.name}</h3>
              <p className="pkprice">{p.price ? fill(t.from, { price: p.price }) : t.tbd}</p>
              <ul>{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
              <a className={i === 1 ? "btn primary" : "btn secondary"} href={choose(p.name)}>{t.choose}</a>
            </div>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 16 }}>{t.note}</p>
      </section>
      <Faq title={dict.site.faqTitle} items={dict.site.faq.market} />
    </>
  );
}
