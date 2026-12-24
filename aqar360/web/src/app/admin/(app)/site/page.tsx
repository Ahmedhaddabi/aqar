import { asc, desc, eq } from "drizzle-orm";
import Link from "next/link";

import { saveText } from "@/app/admin/site-actions";
import { dateOnly, siteDict } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { db } from "@/db";
import { areas, pages, wilayats } from "@/db/schema";
import { requireApp } from "@/lib/auth";
import { allTexts } from "@/lib/site-texts";
import { Ic } from "@/admin/icons";

export default async function SitePage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; saved?: string; error?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const t = adminDict(lang).site;
  const { tab: rawTab, q = "", saved, error } = await searchParams;
  const tab = rawTab === "pages" || rawTab === "texts" ? rawTab : "areas";
  const plain = (x: string) => x.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[\u064B-\u0652]/g, "");
  const texts = tab === "texts" ? (await allTexts()).filter((x) => (q.trim() ? plain(`${x.ar} ${x.en}`).includes(plain(q.trim())) : x.changed)) : [];
  const name = (ar: string | null | undefined, en: string | null | undefined) => (lang === "ar" ? ar || en : en || ar) ?? "";
  return (
    <>
      <header className="a-head a-request-head">
        <div><h1>{t.title}</h1><p className="a-muted">{t.intro}</p></div>
        {tab !== "texts" && <Link className="a-btn primary" href={tab === "areas" ? "/admin/site/areas/new" : "/admin/site/pages/new"}>
          + {tab === "areas" ? t.addArea : t.addPage}</Link>}
      </header>
      <nav className="a-tabs a-toolbar">
        {(["areas", "pages", "texts"] as const).map((k) => <Link key={k} href={`/admin/site?tab=${k}`} aria-current={k === tab ? "page" : undefined}>{t.tabs[k]}</Link>)}
      </nav>
      {saved && <p className="a-ok">{t.saved}</p>}
      {error && <p className="a-alert">{error === "parts" ? t.keepParts : t.invalid}</p>}
      <section className="a-panel">
        {tab === "texts" ? (
          <>
            <p className="a-muted">{t.textsHelp}</p>
            <form className="a-inline" method="get">
              <input type="hidden" name="tab" value="texts" />
              <input type="search" name="q" defaultValue={q} placeholder={t.textsSearch} aria-label={t.textsSearch} dir="auto" />
              <button className="a-btn primary">{lang === "ar" ? "بحث" : "Search"}</button>
            </form>
            {(q.trim() || texts.length > 0) && <p className="a-muted">{q.trim() ? t.textsFound.replace("{n}", String(texts.length)) : t.changedText}</p>}
            {texts.slice(0, 40).map((x) => (
              <form key={x.path} action={saveText} className="a-text-row">
                <input type="hidden" name="path" value={x.path} /><input type="hidden" name="q" value={q} />
                <textarea name="ar" rows={x.ar.length > 90 ? 3 : 1} defaultValue={x.ar} maxLength={1500} dir="rtl" aria-label={t.nameAr} />
                <textarea name="en" rows={x.en.length > 90 ? 3 : 1} defaultValue={x.en} maxLength={1500} dir="ltr" aria-label={t.nameEn} />
                <div className="a-inline"><button className="a-btn small primary">{t.save}</button>
                  {x.changed && <button className="a-btn small" name="original" value="1">{t.original}</button>}</div>
              </form>
            ))}
          </>
        ) : tab === "areas" ? (
          <table className="a-table">
            <tbody>
              {(await db.select({ area: areas, wilayat: wilayats }).from(areas).leftJoin(wilayats, eq(areas.wilayatId, wilayats.id))
                .orderBy(asc(areas.nameEn))).map(({ area, wilayat }) => (
                <tr key={area.id} className={area.active ? "" : "muted"}>
                  <td><Link className="a-row-link" href={`/admin/site/areas/${area.id}`}><strong>{name(area.nameAr, area.nameEn)}</strong></Link>
                    <div className="a-muted">{name(wilayat?.nameAr, wilayat?.nameEn)}</div></td>
                  <td>{area.lat != null && <Ic name="pin" size={16} />} {area.boundary && <Ic name="pen" size={16} />}</td>
                  <td><span className={`a-state ${area.active ? "on" : "off"}`}>{area.active ? t.active : t.hidden}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="a-table">
            <tbody>
              {(await db.select().from(pages).orderBy(desc(pages.updatedAt))).map((p) => (
                <tr key={p.id}>
                  <td><Link className="a-row-link" href={`/admin/site/pages/${p.id}`}><strong>{name(p.titleAr, p.titleEn)}</strong></Link>
                    <div className="a-muted">{siteDict(lang).pageTypes[p.type] ?? p.type}</div></td>
                  <td>{p.lastReviewed ? dateOnly(p.lastReviewed, lang) : ""}</td>
                  <td><span className={`a-state ${p.published ? "on" : "off"}`}>{p.published ? t.published : t.hidden}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
