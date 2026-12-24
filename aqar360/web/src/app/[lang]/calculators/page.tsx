import type { Metadata } from "next";

import { Calculators } from "@/components/Calculators";
import { home, PageHead } from "@/components/PageHead";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";
import { siteDictionary } from "@/lib/content";

const PATH = "/calculators";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const t = (await siteDictionary(lang)).pages.calculators;
  return pageMetadata(lang, PATH, t.title, t.description);
}

/** Affordability, mortgage and rental-yield calculators; everything is worked out in the browser, nothing is sent. */
export default async function CalculatorsPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = await siteDictionary(lang);
  const t = dict.pages.calculators;
  return (
    <>
      <PageHead lang={lang} title={dict.ui.calcTitle} summary={dict.ui.calcSummary} crumbs={[home(lang, dict.nav.home), { name: t.title, path: `/${lang}${PATH}` }]} />
      <div className="wrap">
        <Calculators lang={lang} t={t} u={dict.ui} />
        <p className="fine" style={{ textAlign: "center", margin: "48px 0 96px" }}>{t.note}</p>
      </div>
    </>
  );
}
