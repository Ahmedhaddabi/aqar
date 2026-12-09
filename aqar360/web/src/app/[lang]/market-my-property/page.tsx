import type { Metadata } from "next";
import Link from "next/link";

import { FormsClosed } from "@/components/forms/FormStates";
import { PropertyIntakeForm } from "@/components/forms/PropertyIntakeForm";
import { home, PageHead } from "@/components/PageHead";
import { Faq } from "@/components/site/PropertyCards";
import { getDictionary } from "@/i18n/dictionaries";
import { getContact, getFormConfig } from "@/lib/content";
import { fill } from "@/lib/format";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/market-my-property";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  return pageMetadata(lang, PATH, dict.site.nav.market, dict.pages.marketProperty.description);
}

/** "Market my property" (approved design): three steps beside the form, then the three content packages.
 *  Choosing a package fills the form with "content only" and the package name. */
export default async function MarketPropertyPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const t = dict.site.market;
  const u = dict.ui;
  const [config, contact] = await Promise.all([getFormConfig(lang), getContact()]);
  const choose = (name: string) =>
    `/${lang}${PATH}?request_type=${encodeURIComponent("Content Only")}&description=${encodeURIComponent(fill(t.packageNote, { name }))}#form`;
  return (
    <>
      <PageHead lang={lang} title={u.marketTitle} summary={u.marketSummary}
        crumbs={[home(lang, dict.nav.home), { name: dict.site.nav.market, path: `/${lang}${PATH}` }]} />
      <section className="sec" style={{ paddingTop: 0 }} id="form">
        <div className="wrap mgrid">
          <aside className="mside">
            <h2>{u.sendTitle}</h2>
            <p>{u.sendText}</p>
            <ol className="msteps">{u.steps.map((s) => <li key={s.t}><b>{s.t}</b><span>{s.d}</span></li>)}</ol>
            <a className="more" href="#packages">{u.onlyContent}</a>
          </aside>
          {config ? <PropertyIntakeForm lang={lang} dict={dict} config={config} /> : <FormsClosed lang={lang} dict={dict} />}
        </div>
      </section>
      <section className="sec grey" id="packages">
        <div className="wrap">
          <div style={{ textAlign: "center", marginBottom: 40 }}>
            <h2 style={{ fontSize: "clamp(30px,4.4vw,48px)" }}>{u.packagesTitle}</h2>
            <p className="sub" style={{ marginBottom: 0 }}>{u.packagesSub}</p>
          </div>
          <div className="pkgs">
            {t.packages.map((p) => (
              <div key={p.id} className="pk">
                <h3>{p.name}</h3>
                <div className="p">{p.price ? fill(t.from, { price: p.price }) : t.tbd}</div>
                <ul>{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
                <a className="btn full" href={choose(p.name)}>{fill(u.choosePkg, { name: p.name })}</a>
              </div>
            ))}
          </div>
          <div className="pkcta">
            <p>{u.notSure}</p>
            <div className="pkacts">
              {contact.whatsapp && <a className="btn" href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noopener noreferrer">{u.askWhatsapp}</a>}
              <Link className="more" href={`/${lang}/contact`}>{u.otherWays}</Link>
            </div>
          </div>
          <p className="fine" style={{ textAlign: "center", marginTop: 24 }}>{t.note}</p>
        </div>
      </section>
      <Faq title={dict.site.faqTitle} items={dict.site.faq.market} />
    </>
  );
}
