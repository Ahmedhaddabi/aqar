// A marketing offer as the owner sees it: the package, what is included, where it is shown and one final total. No internal number is ever passed in.
import type { ReactNode } from "react";

export type OfferData = { number?: string; title: string; purpose: "sale" | "rent"; days: number; plan: string; features: string[]; places: string[]; note?: string; total: number | null; until?: string; past?: { views: number; messages: number } | null };
const T = {
  ar: { h: "سوّق عقارك معنا.", sale: "للبيع", rent: "للإيجار", plan: "الباقة", days: "يوما", on: "ننشر عقارك على", past: "نتائج حملتك السابقة", views: "مشاهدة", enq: "استفسار", total: "الإجمالي", omr: "ر.ع", until: "العرض صالح حتى", none: "حدد السعر" },
  en: { h: "Let us market your property.", sale: "For sale", rent: "For rent", plan: "Package", days: "days", on: "Shown on", past: "Your last campaign", views: "Views", enq: "Enquiries", total: "Total", omr: "OMR", until: "Valid until", none: "Set the price" },
};
export function OfferCard({ data: o, lang, children }: { data: OfferData; lang: "ar" | "en"; children?: ReactNode }) {
  const t = T[lang];
  return (
    <article className="rpt" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <div className="rpt-top"><b className="rpt-brand" dir="ltr">aqar.</b>{o.number && <span className="rpt-faint" dir="ltr">{o.number}</span>}</div>
      <h2>{t.h}</h2>
      <p className="rpt-muted">{o.title && <><bdi>{o.title}</bdi> · </>}{t[o.purpose]}</p>
      {o.note && <p className="rpt-note" dir="auto">{o.note}</p>}
      <div className="rpt-box"><div className="rpt-top"><b style={{ fontSize: 18 }}>{t.plan} {o.plan}</b><span className="rpt-faint">{o.days} {t.days}</span></div>
        {o.features.length > 0 && <ul>{o.features.map((f) => <li key={f}>{f}</li>)}</ul>}
        {o.places.length > 0 && <div><p className="rpt-faint" style={{ marginBottom: 6 }}>{t.on}</p><div className="rpt-chips">{o.places.map((p) => <span key={p}>{p}</span>)}</div></div>}</div>
      {o.past && <div className="rpt-box"><b>{t.past}</b><div className="rpt-stats" style={{ gridTemplateColumns: "1fr 1fr" }}><div><b dir="ltr">{o.past.views.toLocaleString("en-US")}</b><span>{t.views}</span></div><div><b dir="ltr">{o.past.messages.toLocaleString("en-US")}</b><span>{t.enq}</span></div></div></div>}
      <div className="rpt-total"><span className="rpt-muted">{t.total}</span>{o.total != null ? <b dir="ltr">{o.total.toFixed(3)} <small style={{ fontSize: 15 }}>{t.omr}</small></b> : <span className="rpt-faint">{t.none}</span>}</div>
      {children}
      {o.until && <p className="rpt-faint">{t.until} <bdi dir="ltr">{o.until.split("-").reverse().join("/")}</bdi></p>}
    </article>
  );
}
