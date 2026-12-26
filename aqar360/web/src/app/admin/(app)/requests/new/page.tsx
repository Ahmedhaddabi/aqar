import { asc, eq } from "drizzle-orm";
import Link from "next/link";

import { FillFromMessage, IdScan } from "@/admin/AiParts";
import { siteDict } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { Back, Head, pick } from "@/admin/ui";
import { db } from "@/db";
import { areas } from "@/db/schema";
import { optionLabel } from "@/i18n/dictionaries";
import { aiReady } from "@/lib/ai";
import { requireApp } from "@/lib/auth";
import { FORM_OPTIONS } from "@/lib/intake";

import { createEntry } from "../../../entry-actions";

export default async function NewEntryPage({ searchParams }: { searchParams: Promise<{ error?: string; phone?: string }> }) {
  const user = await requireApp("crm");
  const lang = await adminLang(user.language);
  const T = adminDict(lang);
  const t = T.entry;
  const site = siteDict(lang);
  const L = pick(lang);
  const q = await searchParams;
  const areaRows = await db.select().from(areas).where(eq(areas.active, true)).orderBy(asc(areas.nameEn));
  const opts = FORM_OPTIONS["Aqar Search Request"];
  const ai = await aiReady();
  const wants: [string, string][] = [["search:Buy", t.purposes.Buy], ["search:Rent", t.purposes.Rent], ["listing:Sell", t.purposes.Sell], ["listing:Let", t.purposes.Let], ["consulting:", t.kinds.consulting]];
  const extra: [string, string][] = [["listing:Content Only", t.purposes["Content Only"]], ["listing:Market Project", t.purposes["Market Project"]], ["none:", t.none]];
  return (
    <>
      <Head back={<Back href="/admin/requests">{T.crm.requests}</Back>} title={T.nav.nRequest} sub={L("رقم الهاتف أولا: يجد العميل الموجود حتى لا يُضاف مرتين.", "Phone first: it finds an existing customer so nobody is added twice.")} />
      {q.error && <p className="a-alert">{t.invalid}</p>}
      <div className="a-narrow">
        {ai && <FillFromMessage t={T.ai} />}
        <form action={createEntry} className="a-panel a-form a-listing-form">
          <div className="a-grid-fields">
            <label className="a-field"><span>{t.phone}</span><input name="phone" type="tel" required defaultValue={q.phone} dir="ltr" placeholder="9XXXXXXX" /></label>
            <label className="a-field"><span>{t.name}</span><input name="name" required minLength={2} dir="auto" /></label>
          </div>
          <fieldset className="a-field"><legend>{t.what}</legend>
            <div className="a-chips">{[...wants, ...extra].map(([value, label]) => (
              <label key={value}><input type="radio" name="want" value={value} defaultChecked={value === "search:Rent"} /><span>{label}</span></label>))}</div></fieldset>
          <div className="a-grid-fields">
            <label className="a-field"><span>{t.type}</span>
              <select name="propertyType" defaultValue=""><option value="">{L("غير محدد", "Not set")}</option>
                {opts.property_type.map((p) => <option key={p} value={p}>{optionLabel(site, p)}</option>)}</select></label>
            <label className="a-field"><span>{t.budgetMax}</span><input name="budgetMax" type="number" lang="en" min={0} dir="ltr" /></label>
          </div>
          <fieldset className="a-field"><legend>{t.areas}</legend>
            <div className="a-chips">{areaRows.map((a) => <label key={a.id}><input type="checkbox" name="areas" value={a.id} /><span>{lang === "ar" ? a.nameAr : a.nameEn}</span></label>)}</div></fieldset>
          <label className="a-field"><span>{t.notes}</span><textarea name="notes" rows={3} dir="auto" /></label>
          <div className="a-inline">
            <label className="a-check"><input type="checkbox" name="assignMe" defaultChecked /> {t.assignMe}</label>
            <label className="a-check"><input type="checkbox" name="consent" value="whatsapp" /> {L("وافق على تحديثات واتساب", "Agreed to updates on WhatsApp")}</label>
          </div>
          <details className="a-more"><summary>{L("تفاصيل إضافية (اختياري)", "More details (optional)")} <Ic name="chev" size={14} /></summary>
            <div>
              {ai && <IdScan t={T.ai} />}
              <div className="a-grid-fields">
                <label className="a-field"><span>{t.email}</span><input name="email" type="email" dir="ltr" /></label>
                <label className="a-field"><span>{t.budgetMin}</span><input name="budgetMin" type="number" lang="en" min={0} dir="ltr" /></label>
                <label className="a-field"><span>{t.bedrooms}</span><input name="bedrooms" type="number" lang="en" min={0} max={20} dir="ltr" /></label>
                <label className="a-field"><span>{t.timing}</span>
                  <select name="timing" defaultValue=""><option value="">{L("غير محدد", "Not set")}</option>
                    {opts.timing.map((p) => <option key={p} value={p}>{optionLabel(site, p)}</option>)}</select></label>
                <label className="a-field"><span>{t.source}</span>
                  <select name="source" defaultValue="Phone call">{Object.entries(t.sources).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                <label className="a-field"><span>{t.language}</span><select name="language" defaultValue="ar"><option value="ar">العربية</option><option value="en">English</option></select></label>
                <label className="a-field"><span>{T.ai.idNumber}</span><input name="idNumber" dir="ltr" maxLength={40} /></label>
                <label className="a-field"><span>{T.ai.nationality}</span><input name="nationality" dir="auto" maxLength={60} /></label>
                <label className="a-field"><span>{T.ai.idExpiry}</span><input name="idExpiry" type="date" lang="en" dir="ltr" /></label>
              </div>
              <div className="a-inline"><span className="a-muted">{t.consent}:</span>
                <label className="a-check"><input type="checkbox" name="consent" value="phone" /> {T.crm.call}</label>
                <label className="a-check"><input type="checkbox" name="consent" value="email" /> {T.crm.email}</label></div>
            </div>
          </details>
          <div className="a-inline"><button className="a-btn primary">{t.save}</button><Link className="a-btn" href="/admin/requests">{L("إلغاء", "Cancel")}</Link></div>
        </form>
      </div>
    </>
  );
}
