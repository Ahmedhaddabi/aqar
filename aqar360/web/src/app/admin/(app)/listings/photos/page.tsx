import { desc, eq } from "drizzle-orm";
import Link from "next/link";

import { ago, siteDict } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { areaChoices } from "@/admin/listings";
import { PhotoIntake } from "@/admin/PhotoIntake";
import { Back, Head, pick } from "@/admin/ui";
import { db } from "@/db";
import { areas, properties, propertyIntakes, users } from "@/db/schema";
import { optionLabel } from "@/i18n/dictionaries";
import { aiReady } from "@/lib/ai";
import { requireApp } from "@/lib/auth";
import { storageConfigured } from "@/lib/storage";

// A photo is read in a few seconds, but a busy AI service can take longer.
export const maxDuration = 120;

export default async function PhotoIntakePage() {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const T = adminDict(lang), t = T.listings, L = pick(lang), site = siteDict(lang);
  const [choices, ai, recent] = await Promise.all([areaChoices(lang, true), aiReady(),
    db.select({ intake: propertyIntakes, p: { id: properties.id, code: properties.code, kind: properties.kind, public: properties.public, verified: properties.verified }, ar: areas.nameAr, en: areas.nameEn, by: users.name })
      .from(propertyIntakes).innerJoin(properties, eq(propertyIntakes.propertyId, properties.id)).leftJoin(areas, eq(properties.areaId, areas.id)).leftJoin(users, eq(propertyIntakes.createdBy, users.id))
      .orderBy(desc(propertyIntakes.id)).limit(10)]);
  return (
    <>
      <Head title={L("إضافة عقار بالصور", "Add a property by photos")} back={<Back href="/admin/listings">{t.title}</Back>}
        sub={L("صوّر الكروكي وسند الملكية والعقار نفسه. يقرأ الذكاء الاصطناعي ما هو مكتوب ويملأ الحقول، وأنت تراجع قبل الحفظ.", "Photograph the croquis, the title deed and the property itself. AI reads what is written and fills in the fields; you check them before saving.")}>
        <Link className="a-btn" href="/admin/properties/new">{L("إضافة بدون صور", "Add without photos")}</Link>
      </Head>
      <PhotoIntake lang={lang} areas={choices} ai={ai} storage={storageConfigured()} />
      {recent.length > 0 && (
        <section className="a-panel" style={{ marginTop: 16 }}><h2>{L("آخر الإضافات بالصور", "Recently added by photos")}</h2>
          <table className="a-table"><thead><tr><th>{L("العقار", "Property")}</th><th>{L("المنطقة", "Area")}</th><th>{L("الصور", "Photos")}</th><th>{L("الحقول المقروءة", "Fields read")}</th><th>{L("أضافه", "Added by")}</th><th>{L("الحالة", "Status")}</th></tr></thead>
            <tbody>{recent.map(({ intake, p, ar, en, by }) => (
              <tr key={intake.id}><td data-label={L("العقار", "Property")}><Link className="a-row-link" href={`/admin/properties/${p.id}`}>{optionLabel(site, p.kind)} · <bdi>{p.code}</bdi></Link></td>
                <td data-label={L("المنطقة", "Area")}>{(lang === "ar" ? ar : en) ?? "–"}</td><td data-label={L("الصور", "Photos")}>{intake.photos}</td>
                <td data-label={L("الحقول المقروءة", "Fields read")}><bdi dir="ltr">{intake.fieldsRead}/{intake.fieldsTotal}</bdi></td><td data-label={L("أضافه", "Added by")}>{by ?? "–"} <span className="a-muted">{ago(intake.createdAt, lang)}</span></td>
                <td data-label={L("الحالة", "Status")}>{p.public && p.verified ? <span className="a-state on">{L("على الموقع", "On the website")}</span> : p.verified ? <span className="a-state off">{L("غير معروض", "Not shown")}</span> : <span className="a-state warn">{L("يحتاج تحقق", "Needs checking")}</span>}</td></tr>))}</tbody></table>
        </section>
      )}
    </>
  );
}
