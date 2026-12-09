import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { LocationMap } from "@/components/projects/LocationMap";
import { UnitList } from "@/components/projects/UnitList";
import { skyArt } from "@/components/site/art";
import { Gallery } from "@/components/site/Gallery";
import { InterestButton, InterestDialog } from "@/components/site/Interest";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale, type Locale } from "@/lib/config";
import { getProject } from "@/lib/content";
import { fill, formatters, unitTypeLabel } from "@/lib/format";
import { breadcrumbLd, pageMetadata, placeLd } from "@/lib/seo";

type Props = { params: Promise<{ lang: string; slug: string }> };

async function load(params: Props["params"]) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const project = await getProject(lang, slug);
  if (!project) notFound();
  return { lang: lang as Locale, slug, project };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug, project } = await load(params);
  const t = getDictionary(lang).pages.projects;
  return pageMetadata(lang, `/projects/${slug}`, project.title || t.title, project.summary || t.description);
}

/** "10% booking" lines become a proportional bar when every line starts with a percentage adding up to 100. */
function planSteps(plan: string | null | undefined) {
  const lines = (plan || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const steps = lines.map((line) => /^(\d+(?:\.\d+)?)\s*%\s*(.*)$/.exec(line));
  if (!lines.length || steps.some((s) => !s)) return { lines, steps: null };
  const parsed = steps.map((s) => ({ pct: Number(s![1]), text: s![2] }));
  return { lines, steps: Math.abs(parsed.reduce((a, s) => a + s.pct, 0) - 100) < 0.5 ? parsed : null };
}

/** One project (approved design): title block, photos, key facts, about, unit types, units, payment plan, location,
 *  and "Register interest" (a short dialog that becomes a request linked to the project). */
export default async function ProjectPage({ params }: Props) {
  const { lang, slug, project: p } = await load(params);
  const dict = getDictionary(lang);
  const t = dict.pages.projects;
  const m = dict.pages.map;
  const u = dict.ui;
  const fmt = formatters(lang);
  const path = `/${lang}/projects/${slug}`;
  const title = p.title || "";
  const crumbs = [{ name: dict.nav.home, path: `/${lang}` }, { name: dict.site.projects.title, path: `/${lang}/projects` }, { name: title, path }];
  const price = p.price_from && p.price_to && p.price_to > p.price_from
    ? fill(t.priceRange, { from: fmt.amount(p.price_from), to: fmt.amount(p.price_to), currency: m.currency })
    : p.price_from ? `${m.from} ${fmt.amount(p.price_from)} ${m.currency}` : m.priceOnRequest;
  const plan = planSteps(p.payment_plan);
  const status = p.construction_status ? m.statuses[p.construction_status] || p.construction_status : null;
  const place = [p.area?.name, p.area?.wilayat].filter(Boolean).join(lang === "ar" ? "، " : ", ");
  const facts = [
    [t.status, status], [t.handover, p.handover], [t.location, place || null], [t.price, price],
    [m.availability, p.available_units ? fmt.count(m.unitsAvailable, p.available_units) : null], [t.developer, p.developer],
    [t.category, p.category ? t.categories[p.category] || p.category : null],
    [t.foreignOwnership, p.foreign_ownership_eligible ? t.foreignEligible : null],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <div className="wrap">
      <div className="dh">
        <div className="crumb"><Link href={`/${lang}/projects`}>{dict.site.projects.title}</Link> {lang === "ar" ? "‹" : "›"} {title}</div>
        {status && <div className="k">{status}</div>}
        <h1>{title}</h1>
        {place && <div className="loc">{place}</div>}
        <div className="pr">{price}</div>
        <div className="acts">
          <InterestButton className="btn">{u.register}</InterestButton>
          <Link className="btn ghost" href={`/${lang}/projects#projects-map`}>{u.seeMap}</Link>
          {p.brochure && <a className="btn ghost" href={p.brochure} download>{t.brochure}</a>}
        </div>
      </div>

      <Gallery images={p.gallery.map((g) => g.image)} title={title} fallback={[skyArt(p.id, 0), skyArt(p.id, 3)]}
        illustration={u.illustration} photoLabel={dict.site.property.photos} />

      <div className="dsec"><h2>{u.keyFacts}</h2><div className="specs">{facts.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div></div>

      {p.description && <div className="dsec"><h2>{u.aboutProject}</h2><div className="dprose" dangerouslySetInnerHTML={{ __html: p.description }} /></div>}

      {p.units && p.units.length > 0 && (
        <div className="dsec">
          <h2>{u.unitTypes}</h2>
          <div className="ut">
            {p.units.map((x, i) => (
              <div key={i}>
                <b>{unitTypeLabel(dict, lang, x.type, x.bedrooms)}</b>
                <span>{[x.size_from ? `${fmt.amount(x.size_from)}${x.size_to ? `–${fmt.amount(x.size_to)}` : ""} ${m.sizeUnit}` : null,
                  x.price_from ? `${m.from} ${fmt.amount(x.price_from)} ${m.currency}` : m.priceOnRequest,
                  x.available ? fill(u.availableN, { n: x.available }) : null].filter(Boolean).join(" · ")}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {p.unit_list.length > 0 && <div className="dsec"><h2>{t.units}</h2><UnitList lang={lang} dict={dict} units={p.unit_list} /></div>}

      {plan.lines.length > 0 && (
        <div className="dsec">
          <h2>{t.paymentPlan}</h2>
          {plan.steps ? (
            <div className="plan">{plan.steps.map((s, i) => <div key={i} style={{ flex: s.pct }}><b>{fmt.amount(s.pct)}%</b><span>{s.text}</span></div>)}</div>
          ) : <ul>{plan.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
        </div>
      )}

      {p.point && <div className="dsec"><h2>{t.location}</h2><LocationMap lang={lang} point={p.point} label={`${t.location}: ${title}`} loadingText={m.loading} /></div>}

      <div className="cta">
        <h2>{u.interested}</h2>
        <p>{u.interestedText}</p>
        <InterestButton className="btn">{u.register}</InterestButton>
      </div>

      <InterestDialog lang={lang} dict={dict} name={title} projectId={p.id} source={path} />
      <JsonLd data={breadcrumbLd(crumbs)} />
      <JsonLd data={placeLd(path, title, p.summary || "", p.area?.name, p.point, p.gallery[0]?.image)} />
    </div>
  );
}
