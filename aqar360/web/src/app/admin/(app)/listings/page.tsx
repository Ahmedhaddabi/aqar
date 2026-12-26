import Link from "next/link";

import { money, siteDict } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { areaChoices, listAreas, listingCounts, listProjects, listProperties } from "@/admin/listings";
import { Empty, Head, pick } from "@/admin/ui";
import { optionLabel } from "@/i18n/dictionaries";
import { requireApp } from "@/lib/auth";

export default async function ListingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; area?: string; offer?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const t = adminDict(lang).listings;
  const L = pick(lang), S = adminDict(lang).site;
  const site = siteDict(lang);
  const { tab: rawTab, q, area: rawArea, offer: rawOffer } = await searchParams;
  const areaId = Number(rawArea) || undefined;
  const [counts, areas] = await Promise.all([listingCounts(), areaChoices(lang)]);
  const tab = rawTab === "projects" || rawTab === "properties" || rawTab === "areas" ? rawTab : counts.projects ? "projects" : "properties";
  const offer = tab === "properties" && (rawOffer === "rent" || rawOffer === "sale") ? rawOffer : undefined;
  // For rent / For sale, with the area and the words of the search kept.
  const offerLink = (v?: string) => `/admin/listings?${new URLSearchParams({ tab: "properties", ...(v ? { offer: v } : {}), ...(areaId ? { area: String(areaId) } : {}), ...(q?.trim() ? { q: q.trim() } : {}) })}`;
  const name = (ar: string | null | undefined, en: string | null | undefined) => (lang === "ar" ? ar || en : en || ar) ?? "";
  const live = (p: { public: boolean; verified: boolean }) => (p.public && p.verified ? <span className="a-state on">{L("ظاهر", "Live")}</span>
    : p.public ? <span className="a-state warn">{L("ينتظر التحقق", "Needs checking")}</span> : <span className="a-state off">{L("غير ظاهر", "Not shown")}</span>);
  const thumb = (src: string | null) => (src ? <img className="a-thumb" src={src} alt="" loading="lazy" /> : <span className="a-av" aria-hidden="true"><Ic name="building" size={16} /></span>);
  const empty = <Empty icon="building">{q?.trim() || areaId || offer ? <>{L("لا نتائج لهذا البحث.", "Nothing matches this search.")} <Link href={`/admin/listings?tab=${tab}`}>{L("إظهار الكل", "Show all")}</Link></> : t.none}</Empty>;
  return (
    <>
      <Head title={t.title} sub={t.intro}>
        {tab !== "areas" && <Link className="a-btn" href={tab === "projects" ? "/admin/projects/new" : "/admin/properties/new"}><Ic name="plus" size={16} />{tab === "projects" ? t.newProject : t.newProperty}</Link>}
        <Link className="a-btn primary" href="/admin/listings/photos"><Ic name="camera" size={16} />{L("إضافة بالصور", "Add by photos")}</Link>
      </Head>
      <section className="a-panel">
        <div className="a-toolbar">
          <nav className="a-tabs">
            <Link href="/admin/listings?tab=projects" aria-current={tab === "projects" ? "page" : undefined}>{t.projects} <span className="n">{counts.projects}</span></Link>
            <Link href="/admin/listings?tab=properties" aria-current={tab === "properties" ? "page" : undefined}>{t.properties} <span className="n">{counts.properties}</span></Link>
            <Link href="/admin/listings?tab=areas" aria-current={tab === "areas" ? "page" : undefined}>{S.tabs.areas} <span className="n">{counts.areas}</span></Link>
          </nav>
          <form className="a-inline" action="/admin/listings">
            <input type="hidden" name="tab" value={tab} />
            {offer && <input type="hidden" name="offer" value={offer} />}
            {tab !== "areas" && <select name="area" defaultValue={areaId ?? ""} aria-label={t.area}>
              <option value="">{L("المنطقة: الكل", "Area: All")}</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>}
            <input name="q" type="search" defaultValue={q} placeholder={L("ابحث بالاسم أو المنطقة", "Search by name or area")} aria-label={L("بحث", "Search")} />
            <button className="a-btn small">{L("بحث", "Search")}</button>
          </form>
        </div>
        {tab === "properties" && <nav className="a-tabs" aria-label={L("نوع العرض", "Offer")} style={{ marginBottom: 12 }}>
          {([[undefined, L("الكل", "All"), counts.properties], ["rent", L("للإيجار", "For rent"), counts.rent], ["sale", L("للبيع", "For sale"), counts.sale]] as const).map(([v, label, n]) => (
            <Link key={label} href={offerLink(v)} aria-current={offer === v ? "page" : undefined}>{label} <span className="n">{n}</span></Link>
          ))}
        </nav>}
        {tab === "areas" && <p className="a-muted">{L("قائمة المناطق المعتمدة من عقار، كلها في محافظة مسقط، وهي نفسها في الموقع والبحث وواتساب", "The areas agreed for AQAR, all in Muscat. The website, the search and WhatsApp use the same list")}</p>}
        {tab === "areas" ? <AreasTable rows={await listAreas(q)} /> : tab === "projects" ? <ProjectsTable rows={await listProjects(q, areaId)} /> : <PropertiesTable rows={await listProperties(q, areaId, offer)} />}
      </section>
    </>
  );

  function AreasTable({ rows }: { rows: Awaited<ReturnType<typeof listAreas>> }) {
    if (!rows.length) return empty;
    return (
      <table className="a-table">
        <thead><tr><th>{t.area}</th><th>{S.wilayat}</th><th>{t.properties}</th><th>{t.onWebsite}</th></tr></thead>
        <tbody>
          {rows.map(({ area, wilayat, n }) => (
            <tr key={area.id}>
              <td data-label={t.area}><Link className="a-row-link" href={`/admin/site/areas/${area.id}`}><strong>{name(area.nameAr, area.nameEn)}</strong></Link></td>
              <td data-label={S.wilayat}>{name(wilayat?.nameAr, wilayat?.nameEn)}</td>
              <td data-label={t.properties}>{n ? L(`العقارات: ${n}`, `${n} ${n === 1 ? "property" : "properties"}`) : <span className="a-muted">{L("لا عقارات بعد", "No properties yet")}</span>}</td>
              <td data-label={t.onWebsite}><span className={`a-state ${area.active ? "on" : "off"}`}>{area.active ? L("ظاهرة", "Live") : L("غير ظاهرة", "Not shown")}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  function ProjectsTable({ rows }: { rows: Awaited<ReturnType<typeof listProjects>> }) {
    if (!rows.length) return empty;
    return (
      <table className="a-table">
        <thead><tr><th>{t.name}</th><th>{t.area}</th><th>{t.priceFrom}</th><th>{t.availability}</th><th>{t.onWebsite}</th></tr></thead>
        <tbody>
          {rows.map(({ project: p, area }) => (
            <tr key={p.id}>
              <td data-label={t.name}>
                <div className="a-who">{thumb(p.coverImage)}<div><Link className="a-row-link" href={`/admin/projects/${p.id}`}><strong><bdi>{name(p.nameAr, p.nameEn)}</bdi></strong></Link>
                  <div className="a-muted"><bdi>{p.developer}</bdi></div></div></div>
              </td>
              <td data-label={t.area}>{area ? name(area.nameAr, area.nameEn) : ""}</td>
              <td data-label={t.priceFrom}>{money(p.priceFrom, lang)}</td>
              <td data-label={t.availability}><span className={`a-state ${p.availability === "sold_out" ? "off" : p.availability === "active" ? "on" : "warn"}`}>{t.availabilityValues[p.availability]}</span></td>
              <td data-label={t.onWebsite}>{live(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  function PropertiesTable({ rows }: { rows: Awaited<ReturnType<typeof listProperties>> }) {
    if (!rows.length) return empty;
    return (
      <table className="a-table">
        <thead><tr><th>{t.name}</th><th>{t.area}</th><th>{t.price}</th><th>{t.status}</th><th>{t.onWebsite}</th></tr></thead>
        <tbody>
          {rows.map(({ property: p, area }) => (
            <tr key={p.id}>
              <td data-label={t.name}>
                <div className="a-who">{thumb(p.coverImage)}<div><Link className="a-row-link" href={`/admin/properties/${p.id}`}><strong>{name(p.titleAr, p.titleEn) || optionLabel(site, p.kind)} · <bdi>{p.code}</bdi></strong></Link>
                  <div className="a-muted"><bdi>{p.title}</bdi></div></div></div>
              </td>
              <td data-label={t.area}>{area ? name(area.nameAr, area.nameEn) : ""}</td>
              <td data-label={t.price}>{money(p.purpose === "rent" ? p.rentPrice : p.salePrice ?? p.rentPrice, lang)}</td>
              <td data-label={t.status}><span className={`a-state ${p.status === "available" ? "on" : p.status === "reserved" ? "warn" : "off"}`}>{t.statuses[p.status]}</span> {t.purposes[p.purpose]}</td>
              <td data-label={t.onWebsite}>{live(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
}
