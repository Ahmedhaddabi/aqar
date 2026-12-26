import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { OfferCard } from "@/admin/OfferCard";
import { ReportCard } from "@/admin/ReportCard";
import { currentUser } from "@/lib/auth";
import { docLink, validPlanLink } from "@/lib/doc-link";
import { countsFor, filesOpenUntil, offerEnded, offeredPrice, orderPage, STAGE_NAMES } from "@/lib/plan-orders";
import { proposalSeen, reportById } from "@/lib/plan-proposals";
import { approvedTerms, internalPlans } from "@/lib/plans";

import { acceptAction, askingPriceAction, availableAction, detailsAction, fileAction, priceAction, renewAction } from "../actions";
import { EVENTS, FIELDS } from "@/admin/plan-labels";
import { FURNISHING, furnishingName, furnishingOf } from "@/lib/furnishing";

const T = {
  ar: { order: "طلب التسويق", sale: "بيع", rent: "تأجير", days: "يوم", ends: "تنتهي المدة", total: "الإجمالي", omr: "ر.ع", waiting: "سيؤكد لك فريقنا السعر والاتفاقية قريبا، وتجدهما هنا قبل أي دفع.",
    offer: "السعر والاتفاقية", read: "اقرأ الاتفاقية كاملة", accept: "قرأت الاتفاقية وأوافق عليها", declare: "أنا مالك العقار أو مخوّل منه، وأوافق على سياسة الخصوصية", offerEnded: "انتهت مدة هذا العرض. تواصل معنا ونجدده لك.", confirm: "أوافق وأنتقل للدفع", payTitle: "بانتظار الدفع", pay: "الفاتورة والدفع",
    details: "تفاصيل العقار", detailsHelp: "أكمل هذه المعلومات حتى نبدأ. الحقول ذات العلامة * مطلوبة.", save: "حفظ وإرسال", files: "إثبات الملكية والصور", filesHelp: "أرسل سند الملكية أو التفويض، وصورا مرجعية إن وجدت (PDF أو صورة، حتى 4 ميجابايت لكل ملف).", ownership: "إثبات الملكية", permission: "تفويض أو تصريح", photo: "صورة مرجعية", upload: "رفع الملف",
    advice: "توصية السعر", adviceHelp: "نطاق استرشادي من إعلانات مشابهة، وليس تقييما رسميا. القرار لك.", range: "العروض المشابهة", your: "سعرك الحالي", choose: "اختيار هذا السعر", keep: "الاستمرار بسعري", chosen: "اخترت السعر", kept: "اخترت الاستمرار بسعرك.",
    avail: "هل عقارك ما زال متاحا؟", yes: "نعم، متاح", no: "غير متاح", sold: "تم البيع", rented: "تم التأجير", newPrice: "تعديل السعر (ر.ع)", savePrice: "حفظ السعر الجديد", newPriceHelp: "يتغير السعر في الموقع مباشرة، ويحدّث فريقنا الإعلانات.",
    finalFiles: "ملفاتك النهائية", filesUntil: "متاحة للتحميل حتى", openFiles: "تحميل الملفات", myAgreement: "الاتفاقية التي وافقت عليها", invoice: "الفاتورة", qualified: "المهتمون الجادون", report: "تقرير التسويق", reach: "الوصول", views: "المشاهدات", clicks: "النقرات", messages: "الرسائل", enquiries: "الاستفسارات المسجلة", viewings: "المعاينات التي تمت", noNumber: "غير متوفر",
    renew: "تجديد التسويق", renewHelp: "تسويق فقط دون إنتاج جديد. نؤكد لك السعر أولا، ولا يوجد تجديد تلقائي.", renewBtn: "اطلب التجديد", steps: "خطوات طلبك", version: "نسخة" },
  en: { order: "Marketing order", sale: "Sale", rent: "Rent", days: "days", ends: "Period ends", total: "Total", omr: "OMR", waiting: "Our team will confirm the price and the agreement soon. You will find both here before any payment.",
    offer: "Price and agreement", read: "Read the full agreement", accept: "I have read the agreement and accept it", declare: "I own this property or act for its owner, and I accept the privacy policy", offerEnded: "This offer has ended. Contact us and we will renew it.", confirm: "Accept and continue to payment", payTitle: "Waiting for payment", pay: "Invoice and payment",
    details: "Property details", detailsHelp: "Complete this so we can start. Fields marked * are required.", save: "Save and send", files: "Ownership proof and photos", filesHelp: "Send the ownership deed or authorisation, and reference photos if you have them (PDF or image, up to 4 MB each).", ownership: "Ownership proof", permission: "Authorisation or permit", photo: "Reference photo", upload: "Upload",
    advice: "Price guidance", adviceHelp: "A guide from similar ads, not an official valuation. The decision is yours.", range: "Similar offers", your: "Your price now", choose: "Choose this price", keep: "Keep my price", chosen: "You chose", kept: "You chose to keep your price.",
    avail: "Is your property still available?", yes: "Yes, it is", no: "Not available", sold: "It was sold", rented: "It was rented", newPrice: "Change the price (OMR)", savePrice: "Save the new price", newPriceHelp: "The website shows it at once, and our team updates the ads.",
    finalFiles: "Your final files", filesUntil: "Available to download until", openFiles: "Download the files", myAgreement: "The agreement you accepted", invoice: "Invoice", qualified: "Serious enquiries", report: "Marketing report", reach: "Reach", views: "Views", clicks: "Clicks", messages: "Messages", enquiries: "Enquiries recorded", viewings: "Viewings done", noNumber: "not available",
    renew: "Renew the marketing", renewHelp: "Marketing only, no new filming. We confirm the price first; nothing renews by itself.", renewBtn: "Ask to renew", steps: "Your order so far", version: "Version" },
};
type Lang = keyof typeof T;
const DONE: Record<string, [string, string, string]> = {
  details: ["a-ok", "وصلتنا التفاصيل، شكرا لك.", "We received the details, thank you."], uploaded: ["a-ok", "وصلنا الملف.", "We received the file."], price: ["a-ok", "سجلنا اختيارك.", "Your choice is saved."],
  available: ["a-ok", "شكرا، سجلنا ردك.", "Thank you, your answer is saved."], invalid: ["a-alert", "يرجى إكمال الحقول المطلوبة بشكل صحيح.", "Please complete the required fields."], file: ["a-alert", "لم نستطع حفظ الملف. أرسل صورة أو PDF حتى 4 ميجابايت.", "We could not save the file. Send an image or PDF up to 4 MB."],
  ended: ["a-alert", "انتهت مدة هذا العرض. تواصل معنا ونجدده لك.", "This offer has ended. Contact us and we will renew it."], declare: ["a-alert", "يرجى تأكيد أنك المالك أو مخوّل منه.", "Please confirm that you own the property or act for the owner."],
  terms: ["a-alert", "يرجى الموافقة على الاتفاقية أولا.", "Please accept the agreement first."], changed: ["a-alert", "تغيّر السعر أو الاتفاقية، راجعهما مرة أخرى قبل الموافقة.", "The price or the agreement changed. Please review them again."],
  not_ready: ["a-alert", "السعر أو الاتفاقية غير جاهزين بعد.", "The price or the agreement is not ready yet."], not_open: ["a-alert", "هذه الخطوة غير متاحة الآن.", "This step is not open right now."], unavailable: ["a-alert", "لا يمكن التجديد لعقار غير متاح.", "A property that is not available cannot be renewed."],
};
const COMMON = ["address", "map_link", "size_sqm", "bedrooms", "bathrooms", "floor", "parking", "furnished", "finishes", "facilities", "available_from", "asking_price"];
const RENT = ["cheques", "advance", "deposit", "contract_period", "services_included"], SALE = ["payment_method", "mortgage", "ownership_eligibility", "financing"];
const LAST = ["viewing_times", "shown_by", "maintenance_contact", "negotiation"];
const NUMBERS = ["size_sqm", "bedrooms", "bathrooms", "floor", "parking", "asking_price"], REQUIRED = ["address", "size_sqm", "asking_price", "viewing_times"];
const day = (d: Date, lang: Lang) => new Intl.DateTimeFormat(lang === "ar" ? "ar-OM-u-nu-latn" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Muscat" }).format(d);

/** The owner's private order page (signed link): only their own order, never costs, tasks, staff notes or other customers. */
export default async function PlanOrderPortal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string; done?: string }> }) {
  const id = Number((await params).id);
  const { s, done } = await searchParams;
  if (!Number.isInteger(id) || !validPlanLink(id, s)) notFound();
  const data = await orderPage(id);
  if (!data) notFound();
  const { order: o, property } = data;
  const lang: Lang = o.language;
  const t = T[lang];
  const i = lang === "ar" ? 0 : 1;
  const snap = o.snapshot as { name?: string; features?: string[]; paid?: string[]; published_on?: string[] };
  const [price, terms, { channels }] = await Promise.all([offeredPrice(o), o.stage === "new" ? approvedTerms(o.purpose) : null, internalPlans()]);
  const nameOf = (key: string) => { const c = channels.find((x) => x.key === key); return c ? (lang === "ar" ? c.nameAr : c.nameEn) : key; };
  const reports = await Promise.all(data.reports.filter((r) => r.published).map(async (r) => ({ ...r, counts: await countsFor(o, new Date(`${r.fromDate}T00:00:00+04:00`), new Date(new Date(`${r.toDate}T00:00:00+04:00`).getTime() + 86_400_000)) })));
  const hidden: ReactNode = <><input type="hidden" name="id" value={o.id} /><input type="hidden" name="s" value={s} /></>;
  const d = { asking_price: (o.brief as { asking_price?: number }).asking_price, ...(o.details ?? {}) } as Record<string, string | number | undefined>;
  const input = (k: string) => (
    k === "furnished" ? <label className="a-field" key={k}><span>{FIELDS[k][i]}</span><select name={k} defaultValue={furnishingOf(String(d[k] ?? "")) ?? ""}><option value="">–</option>{FURNISHING.map((v) => <option key={v} value={v}>{furnishingName(v, lang)}</option>)}</select></label> :
    <label className="a-field" key={k}><span>{FIELDS[k][i]}</span><input lang="en" name={k} defaultValue={d[k] ?? ""} required={REQUIRED.includes(k)} dir={k === "map_link" ? "ltr" : "auto"}
      type={NUMBERS.includes(k) ? "number" : k === "available_from" ? "date" : k === "map_link" ? "url" : "text"} {...(NUMBERS.includes(k) ? { min: 0, step: "any" } : {})} /></label>
  );
  const a = o.priceAdvice;
  const banner = done ? DONE[done] : undefined;
  const ended = offerEnded(o);
  const past = o.proposal?.reportId ? await reportById(o.proposal.reportId) : null;
  if (o.proposal && !(await currentUser())) await proposalSeen(o, (await headers()).get("user-agent") ?? "bot");
  const editing = ["details", "review"].includes(o.stage);
  const filesUntil = filesOpenUntil(o);
  return (
    <div dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <header className="a-head"><h1>{t.order} <span dir="ltr">{o.number}</span></h1>
        <p className="a-muted">{snap.name} · {t[o.purpose]} · {o.days} {t.days} · <strong>{STAGE_NAMES[o.stage][lang]}</strong>{property && <> · <span dir="ltr">{property.code}</span></>}{o.endsAt && <> · {t.ends}: {day(o.endsAt, lang)}</>}</p></header>
      {banner && <p className={banner[0]} role="status">{banner[1 + i]}</p>}

      {o.stage === "new" && o.proposal && (
        <OfferCard lang={lang} data={{ number: o.number, title: [property?.code, (o.brief as { location_name?: string }).location_name].filter(Boolean).join(" · "), purpose: o.purpose, days: o.days, plan: snap.name ?? "", features: snap.features ?? [],
          places: [...(snap.paid ?? []), ...(snap.published_on ?? [])], note: o.proposal.note, total: price, until: o.proposal.validUntil,
          past: past ? { views: past.r.channels.reduce((n, c) => n + (c.views ?? 0), 0), messages: past.r.channels.reduce((n, c) => n + (c.messages ?? 0), 0) } : null }} />
      )}
      {o.stage === "new" && ended && <p className="a-alert">{t.offerEnded}</p>}
      {o.stage === "new" && !ended && (price != null && terms ? (
        <section className="a-panel p-action"><h2>{t.offer}</h2><p>{t.total}: <strong dir="ltr">{price.toFixed(3)} {t.omr}</strong></p>
          <details><summary>{t.read}: {terms.title} · {t.version} {terms.version}</summary><div style={{ whiteSpace: "pre-wrap", maxHeight: 420, overflow: "auto", lineHeight: 1.8 }}>{terms.body}</div></details>
          <form action={acceptAction} className="a-form" style={{ marginTop: 12 }}>{hidden}<input type="hidden" name="terms_id" value={terms.id} /><input type="hidden" name="total" value={price} />
            <label className="a-toggle"><input type="checkbox" name="terms" required /><span>{t.accept}</span></label>
            {!o.consents.ownership_declaration && <label className="a-toggle"><input type="checkbox" name="declare" required /><span>{t.declare}</span></label>}<div><button className="a-btn primary">{t.confirm}</button></div></form></section>
      ) : <section className="a-panel"><p>{t.waiting}</p></section>)}

      {o.stage === "awaiting_payment" && o.invoiceId && <section className="a-panel p-action"><h2>{t.payTitle}</h2><p>{t.total}: <strong dir="ltr">{o.total?.toFixed(3)} {t.omr}</strong></p><a className="a-btn primary" href={docLink(o.invoiceId)}>{t.pay}</a></section>}

      {editing && (
        <section className="a-panel"><h2>{t.details}</h2><p className="a-muted">{t.detailsHelp}</p>
          <form action={detailsAction} className="a-form">{hidden}{[...COMMON, ...(o.purpose === "rent" ? RENT : SALE), ...LAST].map(input)}
            <label className="a-field"><span>{FIELDS.creative_notes[i]}</span><textarea name="creative_notes" rows={3} defaultValue={d.creative_notes ?? ""} dir="auto" /></label>
            <div><button className="a-btn primary">{t.save}</button></div></form></section>
      )}
      {editing && (
        <section className="a-panel"><h2>{t.files}</h2><p className="a-muted">{t.filesHelp}</p>
          <form action={fileAction} className="a-form">{hidden}<label className="a-field"><select name="kind">{(["ownership", "permission", "photo"] as const).map((k) => <option key={k} value={k}>{t[k]}</option>)}</select></label>
            <input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf" required /><div><button className="a-btn">{t.upload}</button></div></form></section>
      )}

      {a && (
        <section className="a-panel"><h2>{t.advice}</h2><p className="a-muted">{t.adviceHelp}</p>
          <p>{t.range}: <strong dir="ltr">{a.low} – {a.high} {t.omr}</strong>{d.asking_price && <> · {t.your}: <span dir="ltr">{d.asking_price} {t.omr}</span></>}</p>{a.note && <p dir="auto">{a.note}</p>}
          {a.choice ? <p className="a-ok">{a.choice === "keep" ? t.kept : <>{t.chosen}: <span dir="ltr">{a.chosen} {t.omr}</span></>}</p> : (
            <div className="a-inline"><form action={priceAction} className="a-inline">{hidden}<input type="hidden" name="choice" value="suggested" /><input name="price" type="number" lang="en" step="any" min={a.low} max={a.high} defaultValue={a.high} required dir="ltr" /><button className="a-btn primary">{t.choose}</button></form>
              <form action={priceAction}>{hidden}<input type="hidden" name="choice" value="keep" /><button className="a-btn">{t.keep}</button></form></div>)}</section>
      )}

      {o.filesUrl && filesUntil && filesUntil > new Date() && (
        <section className="a-panel p-action"><h2>{t.finalFiles}</h2><p className="a-muted">{t.filesUntil} {day(filesUntil, lang)}</p><a className="a-btn primary" href={o.filesUrl} target="_blank" rel="noreferrer">{t.openFiles}</a></section>
      )}

      {["matching", "production", "live", "paused"].includes(o.stage) && (
        <section className="a-panel"><h2>{t.avail}</h2><div className="a-inline"><form action={availableAction}>{hidden}<input type="hidden" name="available" value="yes" /><button className="a-btn primary">{t.yes}</button></form>
          {([o.purpose === "sale" ? "sold" : "rented", "no"] as const).map((v) => <form action={availableAction} key={v}>{hidden}<input type="hidden" name="available" value={v} /><button className="a-btn">{t[v]}</button></form>)}</div>
          <form action={askingPriceAction} className="a-inline" style={{ marginTop: 14 }}>{hidden}<label className="a-inline">{t.newPrice} <input name="price" type="number" lang="en" min={1} step="any" defaultValue={d.asking_price ?? ""} required dir="ltr" style={{ width: 130 }} /></label><button className="a-btn">{t.savePrice}</button></form>
          <p className="a-muted">{t.newPriceHelp}</p></section>
      )}

      {reports.map((r) => (
        <ReportCard key={r.id} lang={lang} data={{ number: o.number, title: [property?.code, snap.name, t[o.purpose]].filter(Boolean).join(" · "), from: r.fromDate, to: r.toDate, note: r.note, counts: r.counts,
          rows: r.channels.map((c) => ({ ...c, name: nameOf(c.key) })) }} />
      ))}

      {["live", "done"].includes(o.stage) && (!property || property.status === "available") && (
        <section className="a-panel"><h2>{t.renew}</h2><p className="a-muted">{t.renewHelp}</p><form action={renewAction} className="a-inline">{hidden}<select name="days">{[30, 60, 90].map((n) => <option key={n} value={n}>{n} {t.days}</option>)}</select><button className="a-btn">{t.renewBtn}</button></form></section>
      )}

      {o.stage !== "new" && (o.invoiceId || data.terms) && (
        <section className="a-panel">{o.invoiceId && o.paidAt && <p><a className="a-btn small" href={docLink(o.invoiceId)}>{t.invoice}</a></p>}
          {data.terms && <details><summary>{t.myAgreement}: {data.terms.title} · {t.version} {data.terms.version}</summary><div style={{ whiteSpace: "pre-wrap", maxHeight: 420, overflow: "auto", lineHeight: 1.8 }}>{data.terms.body}</div></details>}</section>
      )}

      {data.events.some((e) => e.public) && <section className="a-panel"><h2>{t.steps}</h2><ul className="a-list">{data.events.filter((e) => e.public).map((e) => (
        <li key={e.id}>{e.kind === "stage" ? STAGE_NAMES[(e.data as { to: keyof typeof STAGE_NAMES }).to]?.[lang] : EVENTS[e.kind]?.[i] ?? ""} <span className="a-muted">· {day(e.createdAt, lang)}</span></li>))}</ul></section>}
    </div>
  );
}
