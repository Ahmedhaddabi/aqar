import type { Metadata } from "next";

import { home, PageHead } from "@/components/PageHead";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";
import { siteDictionary } from "@/lib/content";

const PATH = "/about";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const t = (await siteDictionary(lang)).pages.about;
  return pageMetadata(lang, PATH, t.title, t.description);
}

export default async function AboutPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = await siteDictionary(lang);
  const t = dict.pages.about;
  const [first, ...rest] = t.paragraphs;
  return (
    <>
      <PageHead lang={lang} title={dict.ui.aboutTitle} summary={first} crumbs={[home(lang, dict.nav.home), { name: t.title, path: `/${lang}${PATH}` }]} />
      <div className="wrap">
        <div className="dprose" style={{ maxWidth: 700, margin: "0 auto", paddingBottom: 96 }}>
          {rest.map((p) => <p key={p}>{p}</p>)}
          <ul>{dict.home.trust.map((item) => <li key={item} style={{ margin: "14px 0" }}>{item}</li>)}</ul>
        </div>
      </div>
    </>
  );
}
