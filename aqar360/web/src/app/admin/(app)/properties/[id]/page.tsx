import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DescribeButton } from "@/admin/AiParts";
import { Documents } from "@/admin/Documents";
import { siteDict } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { Field, Photos, Section, Toggle } from "@/admin/ListingParts";
import { ListingForm, MapPicker } from "@/admin/listing-ui";
import { OwnerReportPanel } from "@/admin/OwnerReportPanel";
import { areaChoices, getPropertyForEdit } from "@/admin/listings";
import { MarketingKit } from "@/admin/MarketingKit";
import { Ic } from "@/admin/icons";
import { PlotEditor } from "@/admin/PlotEditor";
import { Back, Head } from "@/admin/ui";
import { db } from "@/db";
import { plots, PROPERTY_STATUS, propertyIntakes, REST_PAYMENTS } from "@/db/schema";
import { optionLabel } from "@/i18n/dictionaries";
import { aiReady } from "@/lib/ai";
import { requireApp } from "@/lib/auth";
import { daysOf, daysSay, USUAL_TERMS } from "@/lib/listing-message";
import { listingCard } from "@/lib/marketing";
import { INTAKE_KEYS } from "@/lib/photo-intake";
import { htmlToText } from "@/lib/text";
import { viewingRules } from "@/lib/viewings";
import { LISTING_TYPES } from "@/lib/wa-admin-listing";

const s = (v: number | null | undefined) => (v == null ? "" : String(v));

export default async function PropertyEditor({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; photo?: string; month?: string }>;
}) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const T = adminDict(lang);
  const t = T.listings;
  const site = siteDict(lang);
  const { id: rawId } = await params;
  const { saved, photo, month } = await searchParams;
  const isNew = rawId === "new";
  const data = isNew ? null : await getPropertyForEdit(Number(rawId));
  if (!isNew && !data) notFound();
  const p = data?.property;
  const [ai, card, [plot], [intake]] = await Promise.all([aiReady(), p ? listingCard(p.id) : Promise.resolve(null),
    p ? db.select().from(plots).where(eq(plots.propertyId, p.id)) : Promise.resolve([]),
    p ? db.select().from(propertyIntakes).where(eq(propertyIntakes.propertyId, p.id)).orderBy(desc(propertyIntakes.id)).limit(1) : Promise.resolve([])]);
  const [areas, rules] = await Promise.all([areaChoices(lang), viewingRules()]);
  return (
    <>
      <Head title={p ? <>{optionLabel(site, p.kind)} · <bdi>{p.code}</bdi></> : t.newProperty} back={<Back href="/admin/listings?tab=properties">{t.back}</Back>}>
        {isNew && <Link className="a-btn" href="/admin/listings/photos"><Ic name="camera" size={16} />{T.nav.photos}</Link>}
        {p?.public && p.verified && <a className="a-btn" href={`/${lang}/properties/${encodeURIComponent(p.code)}`} target="_blank" rel="noreferrer"><Ic name="ext" size={16} />{t.viewOnSite}</a>}
      </Head>
      {saved && <p className="a-ok">{t.saved}</p>}
      <ListingForm kind="property" t={t} checkText={T.errors.required}>
        {p && <input type="hidden" name="id" value={p.id} />}
        <Section title={t.sections.basics}>
          <Field label={t.kind}>
            <select name="kind" defaultValue={p?.kind ?? "Apartment"}>{[...new Set([...LISTING_TYPES, ...(p ? [p.kind] : [])])].map((k) => <option key={k} value={k}>{optionLabel(site, k)}</option>)}</select>
          </Field>
          <Field label={t.purpose}>
            <select name="purpose" defaultValue={p?.purpose ?? "rent"}>
              {Object.entries(t.purposes).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </Field>
          <Field label={t.area}>
            <select name="areaId" defaultValue={p?.areaId ?? ""}><option value="">—</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </Field>
          <Field label={t.nameAr} help={t.nameHelp}><input name="titleAr" maxLength={120} defaultValue={p?.titleAr} dir="rtl" /></Field>
          <Field label={t.nameEn}><input name="titleEn" maxLength={120} defaultValue={p?.titleEn} dir="ltr" /></Field>
          <Field label={t.internalTitle}><input name="title" defaultValue={p?.title} dir="auto" /></Field>
          <Field label={t.bedrooms}><input type="number" min={0} name="bedrooms" defaultValue={s(p?.bedrooms)} /></Field>
          <Field label={t.bathrooms}><input type="number" min={0} name="bathrooms" defaultValue={s(p?.bathrooms)} /></Field>
          <Field label={t.floor}><input type="number" min={0} name="floor" defaultValue={s(p?.floor)} /></Field>
          <Field label={t.size}><input type="number" min={0} name="sizeSqm" defaultValue={s(p?.sizeSqm)} /></Field>
          <Field label={t.furnished}>
            <select name="furnished" defaultValue={p?.furnished ?? ""}>
              <option value="">—</option>
              {["Furnished", "Unfurnished"].map((f) => <option key={f} value={f}>{optionLabel(site, f)}</option>)}
            </select>
          </Field>
        </Section>
        <Section title={t.sections.prices}>
          <Field label={t.salePrice}><input type="number" min={0} name="salePrice" defaultValue={s(p?.salePrice)} /></Field>
          <Field label={t.rentPrice}><input type="number" min={0} name="rentPrice" defaultValue={s(p?.rentPrice)} /></Field>
          <Field label={t.lowestRent} help={t.lowestHelp}><input type="number" min={0} name="lowestRent" defaultValue={s(p?.lowestRent)} /></Field>
          <Field label={t.lowestSale} help={t.lowestHelp}><input type="number" min={0} name="lowestSale" defaultValue={s(p?.lowestSale)} /></Field>
          <Field label={t.status}>
            <select name="status" defaultValue={p?.status ?? "available"}>{PROPERTY_STATUS.map((st) => <option key={st} value={st}>{t.statuses[st]}</option>)}</select>
          </Field>
        </Section>
        <Section title={t.sections.location}>
          <div className="wide"><MapPicker lat={p?.lat ?? null} lng={p?.lng ?? null} mapUrl={p?.mapUrl ?? ""} t={t} /></div>
          <Toggle name="showExactLocation" label={t.showExact} help={t.showExactHelp} checked={p?.showExactLocation ?? false} />
        </Section>
        <Section title={t.sections.texts}>
          {ai && <div className="a-grid-fields wide"><DescribeButton t={T.ai} /></div>}
          <Field label={t.descriptionAr} wide><textarea name="descriptionAr" rows={4} defaultValue={htmlToText(p?.descriptionAr ?? "")} dir="rtl" /></Field>
          <Field label={t.descriptionEn} wide><textarea name="descriptionEn" rows={4} defaultValue={htmlToText(p?.descriptionEn ?? "")} dir="ltr" /></Field>
          <Field label={t.photoLinks} help={t.photoLinksHelp} wide><textarea name="photoLinks" rows={2} defaultValue={p?.photoLinks ?? ""} dir="ltr"
            placeholder="https://www.instagram.com/p/…" /></Field>
          <Field label={t.mediaLinks} help={t.mediaLinksHelp} wide><textarea name="mediaLinks" rows={3} defaultValue={p?.mediaLinks ?? ""} dir="ltr"
            placeholder="https://www.instagram.com/reel/…" /></Field>
        </Section>
        <Section title={t.visits.title}>
          <p className="a-muted wide">{t.visits.intro}. {t.visits.general}: {daysSay(rules.days, lang)}, <bdi>{rules.start}:00 – {rules.end}:00</bdi></p>
          <fieldset className="a-field wide a-days">
            <span>{t.visits.days}</span>
            <div className="a-inline">
              {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                <label key={d} className="a-check"><input type="checkbox" name="viewingDays" value={d} defaultChecked={daysOf(p?.viewingDays).includes(d)} /> {T.settings.viewing.weekdays[d]}</label>
              ))}
            </div>
          </fieldset>
          <Field label={t.visits.start}><input type="number" min={0} max={23} name="viewingStart" defaultValue={s(p?.viewingStart)} placeholder={String(rules.start)} /></Field>
          <Field label={t.visits.end}><input type="number" min={1} max={24} name="viewingEnd" defaultValue={s(p?.viewingEnd)} placeholder={String(rules.end)} /></Field>
          <Toggle name="viewingByTeam" label={t.visits.byTeam} help={t.visits.byTeamHelp} checked={p?.viewingByTeam ?? false} />
          <Field label={t.visits.noteAr}><input name="viewingNoteAr" maxLength={300} defaultValue={p?.viewingNoteAr ?? ""} dir="rtl" placeholder={t.visits.notePlace} /></Field>
          <Field label={t.visits.noteEn}><input name="viewingNoteEn" maxLength={300} defaultValue={p?.viewingNoteEn ?? ""} dir="ltr" /></Field>
        </Section>
        <Section title={t.terms.title}>
          <p className="a-muted wide">{t.terms.intro}</p>
          <Field label={t.terms.min}><input type="number" min={0} max={120} name="contractMinMonths" defaultValue={s(p?.contractMinMonths)} placeholder={String(USUAL_TERMS.contractMinMonths)} /></Field>
          <Field label={t.terms.advance}><input type="number" min={0} max={120} name="advanceMonths" defaultValue={s(p?.advanceMonths)} placeholder={String(USUAL_TERMS.advanceMonths)} /></Field>
          <Field label={t.terms.rest}>
            <select name="restPayment" defaultValue={p?.restPayment ?? ""}><option value="">—</option>{REST_PAYMENTS.map((w) => <option key={w} value={w}>{t.terms.ways[w]}</option>)}</select>
          </Field>
          <Field label={t.terms.moreAr} wide><textarea name="termsAr" rows={3} defaultValue={p?.termsAr ?? ""} dir="rtl" /></Field>
          <Field label={t.terms.moreEn} wide><textarea name="termsEn" rows={3} defaultValue={p?.termsEn ?? ""} dir="ltr" /></Field>
        </Section>
        <Section title={t.sections.owner}>
          <Field label={t.ownerName}><input name="ownerName" defaultValue={p?.ownerName ?? ""} dir="auto" /></Field>
          <Field label={t.ownerPhone}><input name="ownerPhone" defaultValue={p?.ownerPhone ?? ""} dir="ltr" /></Field>
        </Section>
        <Section title={t.sections.publish}>
          <Toggle name="public" label={t.showOnWebsite} checked={p?.public ?? false} />
          <Toggle name="verified" label={t.checked} help={t.checkedHelp} checked={p?.verified ?? false} />
        </Section>
      </ListingForm>
      {intake && Object.keys(intake.details).length > 0 && (
        <section className="a-panel"><h2>{lang === "ar" ? "من الصور: للسجل الداخلي" : "From the photos: our records"}</h2>
          <p className="a-muted">{lang === "ar" ? "ما قُرئ وراجعه الموظف عند الإضافة بالصور. لا يظهر أي منه للعملاء من هنا." : "What was read and checked when the property was added by photos. Customers see none of it from here."}</p>
          <dl className="a-facts">{Object.entries(intake.details).filter(([k]) => INTAKE_KEYS[k]).map(([k, v]) => <div key={k}><dt>{INTAKE_KEYS[k][lang]}</dt><dd><bdi>{v}</bdi></dd></div>)}</dl></section>
      )}
      {p && data && <Photos ownerType="property" ownerId={p.id} photos={data.photos} cover={p.coverImage} t={t} photoError={photo} />}
      {p && <OwnerReportPanel propertyId={p.id} ownerPhone={p.ownerPhone ?? ""} month={month} lang={lang} />}
      {p && <Documents ownerType="property" ownerId={p.id} lang={lang} canShare />}
      {p && <PlotEditor t={T.plot} propertyId={p.id} initial={plot ?? null} ai={ai} />}
      {p && card && <MarketingKit t={T.kit} card={card} ai={ai} />}
    </>
  );
}
