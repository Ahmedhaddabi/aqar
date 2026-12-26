import type { AdminLang } from "./i18n";
import { ownerReport, reportText } from "@/lib/owner-report";

import { CopyLink } from "./MediaForms";

/** The monthly report for the property's owner, ready to send on WhatsApp. Visitors' names are never in it. */
export async function OwnerReportPanel({ propertyId, ownerPhone, month, lang }: { propertyId: number; ownerPhone: string; month?: string; lang: AdminLang }) {
  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(Date.now() + 4 * 3_600_000); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 15)).toISOString().slice(0, 7); });
  const picked = month && months.includes(month) ? month : months[0], r = await ownerReport(propertyId, picked);
  if (!r) return null;
  const text = reportText(r, "ar"), digits = ownerPhone.replace(/\D/g, "").replace(/^00/, ""), phone = /^\d{8}$/.test(digits) ? `968${digits}` : digits;
  const name = (m: string) => new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-15T00:00:00Z`));
  return (
    <section className="a-panel" id="owner-report">
      <h2>{L("التقرير الشهري للمالك", "Monthly report for the owner")}</h2>
      <p className="a-muted">{L("المشاهدات والعملاء والمعاينات، وآراء من عاين العقار بدون أسمائهم", "Views, customers, viewings and what visitors said, without their names")}</p>
      <form className="a-inline" action="#owner-report"><select name="month" defaultValue={picked} aria-label={L("الشهر", "Month")}>{months.map((m) => <option key={m} value={m}>{name(m)}</option>)}</select>
        <button className="a-btn small">{L("عرض", "Show")}</button></form>
      <pre dir="auto" style={{ whiteSpace: "pre-wrap", font: "inherit", overflowWrap: "anywhere" }}>{text}</pre>
      <div className="a-quick">
        {phone ? <a className="a-btn primary" href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">{L("إرسال للمالك على واتساب", "Send to the owner on WhatsApp")}</a>
          : <p className="a-muted">{L("أضف هاتف المالك في الأعلى ليظهر زر الإرسال", "Add the owner's phone above to get the send button")}</p>}
        <CopyLink url={text} label={L("نسخ التقرير", "Copy the report")} done={L("تم النسخ", "Copied")} />
      </div>
    </section>
  );
}
