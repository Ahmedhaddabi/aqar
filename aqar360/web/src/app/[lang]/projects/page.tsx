import type { Metadata } from "next";
import Link from "next/link";

import { home, PageHead } from "@/components/PageHead";
import { Art, skyArt } from "@/components/site/art";
import { type MapItem, ProjectsMap } from "@/components/site/ProjectsMap";
import { Faq, propertyPrice, propertyTitle } from "@/components/site/PropertyCards";
import { ScrollButton } from "@/components/site/ScrollButton";
import { getDictionary } from "@/i18n/dictionaries";
import { getProjects, getProperties } from "@/lib/content";
import { fill, formatters } from "@/lib/format";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/projects";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  return pageMetadata(lang, PATH, dict.site.projects.title, dict.pages.projects.description);
}

/** "Available projects" (approved design): the floor-plan hero, the projects, then one map of projects and
 *  properties ("Where they are", which replaced the separate map page), then questions. */
export default async function ProjectsPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const u = dict.ui;
  const m = dict.pages.map;
  const c = dict.site.card;
  const fmt = formatters(lang);
  const [projects, properties] = await Promise.all([getProjects(lang), getProperties(lang)]);
  const from = (n: number) => `${u.from} ${fmt.amount(n)} ${c.omr}`;
  const k = (n: number) => (n >= 1000 ? `${fmt.amount(Math.round(n / 1000))}K` : fmt.amount(n));
  const items: MapItem[] = [
    ...projects.filter((p) => p.point).map((p): MapItem => ({ key: `p-${p.id}`, kind: "project", label: p.title ?? "", area: p.area_name ?? "",
      sub: p.price_from ? from(p.price_from) : m.priceOnRequest, short: "", href: `/${lang}/projects/${p.slug}`, point: p.point! })),
    ...properties.filter((p) => p.point).map((p): MapItem => {
      const rent = p.purpose === "rent";
      const price = rent ? p.rent_price : p.sale_price;
      return { key: `r-${p.code}`, kind: rent ? "rent" : "sale", label: propertyTitle(dict, p), area: p.area ?? "",
        sub: propertyPrice(lang, c, p, rent ? "rent" : "sale"), short: price ? `${k(price)} ${c.omr}${rent ? ` ${c.perMonth}` : ""}` : c.priceOnRequest,
        href: `/${lang}/properties/${encodeURIComponent(p.code)}`, point: p.point! };
    }),
  ];
  return (
    <div className="prjpage">
      <PageHead lang={lang} title={u.projectsTitle} summary={dict.site.projects.summary}
        crumbs={[home(lang, dict.nav.home), { name: dict.site.projects.title, path: `/${lang}${PATH}` }]}>
        <div className="phacts">
          <ScrollButton className="btn" target="prjSec">{u.browse}</ScrollButton>
          <a className="more" href="#projects-map">{u.seeOnMap}</a>
        </div>
        <img className="phimg" src="/img/floorplan.webp" width={1400} height={698}
          alt={lang === "ar" ? "مخطط مفروش لمنزل عصري يضم صالة ومطبخًا وغرف نوم وتراسًا" : "A furnished floor plan of a modern home with living area, kitchen, bedrooms and terrace"} />
      </PageHead>
      <section className="sec grey" id="prjSec">
        <div className="wrap">
          <div className="mhead"><h2>{u.ourProjects}</h2><span className="cnt">{fmt.count(u.projectsCount, projects.length)}</span></div>
          {projects.length === 0 ? <p className="muted">{dict.pages.projects.empty}</p> : (
            <div className="grid3 two">
              {projects.map((p) => (
                <Link key={p.id} className="prj" href={`/${lang}/projects/${p.slug}`}>
                  <div className="im">{p.image ? <img src={p.image} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Art svg={skyArt(p.id)} />}</div>
                  <div className="bd">
                    {p.construction_status && <div className="k">{m.statuses[p.construction_status] || p.construction_status}</div>}
                    <h3>{p.title}</h3>
                    <div className="m">{[p.area_name, p.developer].filter(Boolean).join(" · ")}</div>
                    <div className="fr">{[p.price_from ? from(p.price_from) : m.priceOnRequest,
                      p.available_units ? fill(u.unitsAvailable, { n: fmt.amount(p.available_units) }) : null].filter(Boolean).join(" · ")}</div>
                    <span className="more">{u.viewProject}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
      <section className="sec" id="projects-map">
        <div className="wrap"><ProjectsMap lang={lang} dict={dict} items={items} /></div>
      </section>
      <Faq title={dict.site.faqTitle} items={dict.site.faq.projects} grey />
    </div>
  );
}
