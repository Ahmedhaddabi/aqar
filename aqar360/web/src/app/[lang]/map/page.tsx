import type { Metadata } from "next";

import { home, PageHead } from "@/components/PageHead";
import { ProjectsMap } from "@/components/site/ProjectsMap";
import { getDictionary } from "@/i18n/dictionaries";
import { getProjects, getProperties } from "@/lib/content";
import { mapItems } from "@/lib/map-items";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/map";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const t = getDictionary(lang).pages.map;
  return pageMetadata(lang, PATH, t.title, t.description);
}

/** The property map (approved design): a filter, the pins, and the list below. */
export default async function MapPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const t = dict.pages.map;
  const [projects, properties] = await Promise.all([getProjects(lang), getProperties(lang)]);
  return (
    <>
      <PageHead lang={lang} title={lang === "ar" ? t.title : `${t.title}.`} summary={t.summary}
        crumbs={[home(lang, dict.nav.home), { name: t.title, path: `/${lang}${PATH}` }]} />
      <section className="sec" id="projects-map" style={{ paddingTop: 0 }}>
        <div className="wrap"><ProjectsMap lang={lang} dict={dict} items={mapItems(lang, dict, projects, properties)} /></div>
      </section>
    </>
  );
}
