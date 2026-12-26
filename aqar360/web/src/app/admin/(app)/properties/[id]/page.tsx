import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DescribeButton } from "@/admin/AiParts";
import { Documents } from "@/admin/Documents";
import { siteDict } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { AreaField, Field, Photos, Section, Toggle } from "@/admin/ListingParts";
import { ListingForm, MapPicker } from "@/admin/listing-ui";
import { BreakRows, LinkRows, OfferForm, OfferPicker, WhenOffer } from "@/admin/offer-ui";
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
import { FURNISHING, furnishingOf } from "@/lib/furnishing";
import { breaksOf, daysOf, daysSay, hourSay, linkList, USUAL_TERMS } from "@/lib/listing-message";
import { listingCard } from "@/lib/marketing";
import { keptPart } from "@/lib/offers";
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
  const [areas, rules] = await Promise.all([areaChoices(lang, p?.areaId), viewingRules()]);
  const hours = Array.from({ length: 25 }, (_, h) => hourSay(h, lang));
  const HourPick = ({ name, value, usual, from, to }: { name: string; value: number | null | undefined; usual: number; from: number; to: number }) => (
    <select name={name} defaultValue={s(value)}><option value="">{t.visits.usual}: {hours[usual]}</option>{hours.map((h, i) => i >= from && i <= to && <option key={i} value={i}>{h}</option>)}</select>);
  // Each offer has its own boxes. The one the listing does not have now shows what was kept of it.
  const now = (offer: "rent" | "sale") => (!p || p.purpose === offer || p.purpose === "sale_or_rent"
    ? { price: offer === "rent" ? p?.rentPrice : p?.salePrice, lowest: offer === "rent" ? p?.lowestRent : p?.lowestSale, negotiable: p?.negotiable ?? null, descriptionAr: p?.descriptionAr ?? "", descriptionEn: p?.descriptionEn ?? "", termsAr: p?.termsAr ?? "", termsEn: p?.termsEn ?? "", internalNote: p?.internalNote ?? "" }
    : keptPart(p, offer));
  const rent = now("rent"), sale = now("sale");
  const Negotiable = ({ value }: { value: boolean | null }) => (
    <Field label={t.negotiable} help={t.negotiableHelp}>
      <select name="negotiable" defaultValue={value === null ? "" : value ? "yes" : "no"}>{value === null && <option value="">{t.negotiableUnset}</option>}<option value="no">{t.priceFixed}</option><option value="yes">{t.priceOpen}</option></select>
    </Field>);
  const Texts = ({ title, x }: { title: string; x: { descriptionAr: string; descriptionEn: string; internalNote: string } }) => (
    <Section title={title}>
      {ai && <div className="a-grid-fields wide"><DescribeButton t={T.ai} /></div>}
      <Field label={t.descriptionAr} wide><textarea name="descriptionAr" rows={4} defaultValue={htmlToText(x.descriptionAr)} dir="rtl" /></Field>
      <Field label={t.descriptionEn} wide><textarea name="descriptionEn" rows={4} defaultValue={htmlToText(x.descriptionEn)} dir="ltr" /></Field>
      <Field label={t.internalNote} help={t.internalNoteHelp} wide><textarea name="internalNote" rows={2} maxLength={2000} defaultValue={x.internalNote} dir="auto" /></Field>
    </Section>);
  return (
    <OfferForm key={p ? `${p.id}-${p.purpose}` : "new"} initial={p?.purpose ?? "rent"}>
      <Head title={p ? <>{optionLabel(site, p.kind)} · <bdi>{p.code}</bdi></> : t.newProperty} back={<Back href="/admin/listings?tab=properties">{t.back}</Back>}>
        {isNew && <Link className="a-btn" href="/admin/listings/photos"><Ic name="camera" size={16} />{T.nav.photos}</Link>}
        {p?.public && p.verified && <a className="a-btn" href={`/${lang}/properties/${encodeURIComponent(p.code)}`} target="_blank" rel="noreferrer"><Ic name="ext" size={16} />{t.viewOnSite}</a>}
      </Head>
      {saved && <p className="a-ok">{t.saved}</p>}
      <ListingForm kind="property" t={t} checkText={T.errors.required}>
        {p && <input type="hidden" name="id" value={p.id} />}
        <Section title={t.sections.offer}><OfferPicker label={t.purpose} names={t.purposes} both={p?.purpose === "sale_or_rent"} /></Section>
        <Section title={t.sections.basics}>
          <Field label={t.kind}>
            <select name="kind" defaultValue={p?.kind ?? "Apartment"}>{[...new Set([...LISTING_TYPES, ...(p ? [p.kind] : [])])].map((k) => <option key={k} value={k}>{optionLabel(site, k)}</option>)}</select>
          </Field>
          <AreaField key={p?.areaId ?? 0} label={t.area} areas={areas} value={p?.areaId} />
          <Field label={t.nameAr} help={t.nameHelp}><input name="titleAr" maxLength={120} defaultValue={p?.titleAr} dir="rtl" /></Field>
          <Field label={t.nameEn}><input name="titleEn" maxLength={120} defaultValue={p?.titleEn} dir="ltr" /></Field>
          <Field label={t.internalTitle}><input name="title" defaultValue={p?.title} dir="auto" /></Field>
          <Field label={t.bedrooms}><input type="number" lang="en" min={0} name="bedrooms" defaultValue={s(p?.bedrooms)} /></Field>
          <Field label={t.bathrooms}><input type="number" lang="en" min={0} name="bathrooms" defaultValue={s(p?.bathrooms)} /></Field>
          <Field label={t.floor}><input type="number" lang="en" min={0} name="floor" defaultValue={s(p?.floor)} /></Field>
          <Field label={t.size}><input type="number" lang="en" min={0} name="sizeSqm" defaultValue={s(p?.sizeSqm)} /></Field>
          <Field label={t.furnished}>
            <select name="furnished" defaultValue={furnishingOf(p?.furnished) ?? ""}>
              <option value="">—</option>
              {FURNISHING.map((f) => <option key={f} value={f}>{optionLabel(site, f)}</option>)}
            </select>
          </Field>
          <Field label={t.status}>
            <select name="status" defaultValue={p?.status ?? "available"}>{PROPERTY_STATUS.map((st) => <option key={st} value={st}>{t.statuses[st]}</option>)}</select>
          </Field>
        </Section>
        <WhenOffer is="rent"><Section title={t.sections.rentPrice}>
          <Field label={t.rentPrice}><input type="number" lang="en" min={0} name="rentPrice" defaultValue={s(rent.price)} /></Field>
          <Field label={t.lowestRent} help={t.lowestHelp}><input type="number" lang="en" min={0} name="lowestRent" defaultValue={s(rent.lowest)} /></Field>
          <Negotiable value={rent.negotiable} />
        </Section></WhenOffer>
        <WhenOffer is="sale"><Section title={t.sections.salePrice}>
          <Field label={t.salePrice}><input type="number" lang="en" min={0} name="salePrice" defaultValue={s(sale.price)} /></Field>
          <Field label={t.lowestSale} help={t.lowestHelp}><input type="number" lang="en" min={0} name="lowestSale" defaultValue={s(sale.lowest)} /></Field>
          <WhenOffer is="saleOnly"><Negotiable value={sale.negotiable} /></WhenOffer>
        </Section></WhenOffer>
        <Section title={t.sections.location}>
          <div className="wide"><MapPicker lat={p?.lat ?? null} lng={p?.lng ?? null} mapUrl={p?.mapUrl ?? ""} t={t} /></div>
          <Toggle name="showExactLocation" label={t.showExact} help={t.showExactHelp} checked={p?.showExactLocation ?? false} />
        </Section>
        <WhenOffer is="rent"><Texts title={t.sections.rentTexts} x={rent} /></WhenOffer>
        <WhenOffer is="saleOnly"><Texts title={t.sections.saleTexts} x={sale} /></WhenOffer>
        <Section title={t.sections.links}>
          <LinkRows key={`v${p?.mediaLinks ?? ""}`} name="mediaLinks" label={t.mediaLinks} help={t.mediaLinksHelp} initial={linkList(p?.mediaLinks)} atLeast={2} placeholder="https://www.instagram.com/reel/…" add={t.addVideoLink} remove={t.remove} />
          <LinkRows key={`p${p?.photoLinks ?? ""}`} name="photoLinks" label={t.photoLinks} help={t.photoLinksHelp} initial={linkList(p?.photoLinks)} placeholder="https://www.instagram.com/p/…" add={t.addPhotoLink} remove={t.remove} />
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
          <Field label={t.visits.start}><HourPick name="viewingStart" value={p?.viewingStart} usual={rules.start} from={0} to={23} /></Field>
          <Field label={t.visits.end}><HourPick name="viewingEnd" value={p?.viewingEnd} usual={rules.end} from={1} to={24} /></Field>
          <BreakRows key={p?.viewingBreaks ?? ""} initial={breaksOf(p?.viewingBreaks)} hours={hours} t={{ ...t.visits, remove: t.remove }} />
          <Toggle name="viewingByTeam" label={t.visits.byTeam} help={t.visits.byTeamHelp} checked={p?.viewingByTeam ?? false} />
          <Field label={t.visits.noteAr}><input name="viewingNoteAr" maxLength={300} defaultValue={p?.viewingNoteAr ?? ""} dir="rtl" placeholder={t.visits.notePlace} /></Field>
          <Field label={t.visits.noteEn}><input name="viewingNoteEn" maxLength={300} defaultValue={p?.viewingNoteEn ?? ""} dir="ltr" /></Field>
        </Section>
        <WhenOffer is="rent"><Section title={t.terms.title}>
          <p className="a-muted wide">{t.terms.intro}</p>
          <Field label={t.terms.min}><input type="number" lang="en" min={0} max={120} name="contractMinMonths" defaultValue={s(p?.contractMinMonths)} placeholder={String(USUAL_TERMS.contractMinMonths)} /></Field>
          <Field label={t.terms.advance}><input type="number" lang="en" min={0} max={120} name="advanceMonths" defaultValue={s(p?.advanceMonths)} placeholder={String(USUAL_TERMS.advanceMonths)} /></Field>
          <Field label={t.terms.rest}>
            <select name="restPayment" defaultValue={p?.restPayment ?? ""}><option value="">—</option>{REST_PAYMENTS.map((w) => <option key={w} value={w}>{t.terms.ways[w]}</option>)}</select>
          </Field>
          <Field label={t.terms.moreAr} wide><textarea name="termsAr" rows={3} defaultValue={rent.termsAr} dir="rtl" /></Field>
          <Field label={t.terms.moreEn} wide><textarea name="termsEn" rows={3} defaultValue={rent.termsEn} dir="ltr" /></Field>
        </Section></WhenOffer>
        <WhenOffer is="saleOnly"><Section title={t.terms.saleTitle}>
          <p className="a-muted wide">{t.terms.saleIntro}</p>
          <Field label={t.terms.saleAr} wide><textarea name="termsAr" rows={3} defaultValue={sale.termsAr} dir="rtl" /></Field>
          <Field label={t.terms.saleEn} wide><textarea name="termsEn" rows={3} defaultValue={sale.termsEn} dir="ltr" /></Field>
        </Section></WhenOffer>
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
      {p && <WhenOffer is="sale"><PlotEditor t={T.plot} propertyId={p.id} initial={plot ?? null} ai={ai} /></WhenOffer>}
      {p && card && <MarketingKit t={T.kit} card={card} ai={ai} />}
    </OfferForm>
  );
}
