import type { Metadata } from "next";
import Link from "next/link";

import { FormsClosed } from "@/components/forms/FormStates";
import { MarketForms } from "@/components/forms/MarketForms";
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

/** "Market my property" (final design 2026-12-12): pick Marketing or Content creation, then that short form; questions below. */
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
      <PageHead lang={lang} title={u.marketTitle} summary={dict.site.mk.intro}
        crumbs={[home(lang, dict.nav.home), { name: dict.site.nav.market, path: `/${lang}${PATH}` }]} />
      <div className="wrap" id="form">
        {config ? <MarketForms lang={lang} dict={dict} config={config} /> : <FormsClosed lang={lang} dict={dict} />}
      </div>
      <Faq title={dict.site.faqTitle} items={dict.site.faq.market} />
    </>
  );
}
