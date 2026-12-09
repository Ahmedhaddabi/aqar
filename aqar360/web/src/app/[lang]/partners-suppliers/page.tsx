import type { Metadata } from "next";

import { ApplyForm } from "@/components/forms/ApplyForm";
import { home, PageHead } from "@/components/PageHead";
import { getDictionary } from "@/i18n/dictionaries";
import { formatters } from "@/lib/format";
import { captchaRequired } from "@/lib/intake";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/partners-suppliers";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const t = getDictionary(lang).pages.partners;
  return pageMetadata(lang, PATH, t.title, t.description);
}

/** Suppliers and technicians (approved design): what we need, four steps, the registration form. */
export default async function PartnersPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const t = dict.pages.partners;
  const fmt = formatters(lang);
  return (
    <>
      <PageHead lang={lang} title={dict.ui.partnersTitle} summary={t.summary}
        crumbs={[home(lang, dict.nav.home), { name: t.title, path: `/${lang}${PATH}` }]}>
        <div className="chips" style={{ marginTop: 28 }}>{t.categories.map((c) => <span key={c}>{c}</span>)}</div>
      </PageHead>
      <section className="sec">
        <div className="wrap"><div className="psteps">{t.steps.map((s, i) => <div key={s}><b>{fmt.amount(i + 1)}</b><span>{s}</span></div>)}</div></div>
      </section>
      <section className="sec" style={{ paddingTop: 0 }}>
        <div className="wrap" style={{ maxWidth: 780 }}>
          <ApplyForm kind="supplier" lang={lang} dict={dict} captcha={captchaRequired()} />
          <p className="fine" style={{ textAlign: "center", margin: "14px 0 0" }}>{t.notPromise}</p>
        </div>
      </section>
    </>
  );
}
