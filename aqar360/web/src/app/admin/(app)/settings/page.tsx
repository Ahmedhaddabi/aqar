import { redirect } from "next/navigation";

import { adminDict, adminLang } from "@/admin/i18n";
import { Field, Section, Toggle } from "@/admin/ListingParts";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { contact } from "@/lib/config";
import { assignRules } from "@/lib/assign";
import { chatSettings } from "@/lib/chat";
import { viewingRules } from "@/lib/viewings";

import { saveSettings } from "../../settings-actions";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; saved?: string; error?: string }> }) {
  const user = await requireUser(["admin"]);
  const lang = await adminLang(user.language);
  const t = adminDict(lang).settings;
  const q = await searchParams;
  if (q.tab === "audit") redirect("/admin/log"); // the old activity log
  return (
    <>
      <header className="a-head"><h1>{t.title}</h1><p className="a-muted">{t.intro}</p></header>
      {q.saved && <p className="a-ok">{t.saved}</p>}
      {q.error && <p className="a-alert">{adminDict(lang).site.invalid}</p>}
      <General t={t} p={adminDict(lang).pay} />
    </>
  );
}

type T = ReturnType<typeof adminDict>["settings"];

async function General({ t, p }: { t: T; p: ReturnType<typeof adminDict>["pay"] }) {
  const [rows, rules, assign, chat] = await Promise.all([db.select().from(settings), viewingRules(), assignRules(), chatSettings()]);
  const v = (key: string, fallback = "") => String(rows.find((r) => r.key === key)?.value ?? fallback);
  const text = (key: string, label: string, dir: "ltr" | "rtl" | "auto" = "auto", fallback = "", type = "text") => (
    <Field label={label}><input name={key} type={type} lang={type === "number" ? "en" : undefined} defaultValue={v(key, fallback)} dir={dir} maxLength={300} /></Field>
  );
  return (
    <form action={saveSettings} className="a-form a-listing-form">
      <Section title={t.company}>
        <div className="a-grid-fields">
          {text("companyNameAr", t.nameAr, "rtl", "عقار")}
          {text("companyNameEn", t.nameEn, "ltr", "AQAR")}
          {text("companyAddress", t.address)}
          {text("companyPhone", t.phone, "ltr", "", "tel")}
          {text("companyEmail", t.email, "ltr", "", "email")}
          {text("companyCr", t.cr, "ltr")}
          {text("companyVat", t.vat, "ltr")}
        </div>
      </Section>
      <Section title={t.website}>
        <div className="a-grid-fields">
          {text("contactPhone", t.contactPhone, "ltr", contact.phone, "tel")}
          {text("contactWhatsapp", t.whatsapp, "ltr", contact.whatsapp, "tel")}
          {text("contactEmail", t.contactEmail, "ltr", contact.email, "email")}
          {text("googleReviewUrl", t.googleReviewUrl, "ltr", "", "url")}
          {text("instagramUrl", t.instagramUrl, "ltr", "", "url")}
          {text("facebookUrl", t.facebookUrl, "ltr", "", "url")}
          {text("threadsUrl", t.threadsUrl, "ltr", "", "url")}
        </div>
      </Section>
      <Section title={t.work}>
        <div className="a-grid-fields">
          <Field label={t.firstResponseHours}><input type="number" lang="en" name="firstResponseHours" min={1} max={72} defaultValue={v("firstResponseHours", "2")} required /></Field>
          <Field label={t.followUpDays}><input type="number" lang="en" name="followUpDays" min={1} max={90} defaultValue={v("followUpDays", "14")} required /></Field>
          <Field label={t.requestValidDays}><input type="number" lang="en" name="requestValidDays" min={7} max={365} defaultValue={v("requestValidDays", "90")} required /></Field>
        </div>
      </Section>
      <Section title={`${t.chat.title}`}>
        <p className="a-muted wide">{t.chat.intro} <a href="/admin/integrations#anthropic">{t.chat.aiLink}</a></p>
        <Toggle name="chatEnabled" label={t.chat.enabled} help={t.chat.enabledHelp} checked={chat.enabled} />
        <Field label={t.chat.cap} help={t.chat.capHelp}>
          <input type="number" lang="en" name="chatDailyCap" min={10} max={5000} defaultValue={chat.dailyCap} required />
        </Field>
      </Section>
      <Section title={`${t.assign.title}`}>
        <p className="a-muted wide">{t.assign.intro} <a href="/admin/users">{t.assign.staffLink}</a></p>
        <Toggle name="assignAuto" label={t.assign.auto} help={t.assign.autoHelp} checked={assign.auto} />
        <Field label={t.assign.reassign} help={t.assign.reassignHelp}>
          <input type="number" lang="en" name="reassignHours" min={0} max={72} defaultValue={assign.reassignHours} required />
        </Field>
      </Section>
      <Section title={`${t.viewing.title}`}>
        <p className="a-muted wide">{t.viewing.intro}</p>
        <Toggle name="viewingSelfBooking" label={t.viewing.selfBooking} help={t.viewing.selfBookingHelp} checked={rules.selfBooking} />
        <fieldset className="a-field wide a-days">
          <span>{t.viewing.days}</span>
          <div className="a-inline">
            {[6, 0, 1, 2, 3, 4, 5].map((d) => (
              <label key={d} className="a-check"><input type="checkbox" name="viewingDays" value={d} defaultChecked={rules.days.includes(d)} /> {t.viewing.weekdays[d]}</label>
            ))}
          </div>
        </fieldset>
        <div className="a-grid-fields">
          <Field label={t.viewing.start}><input type="number" lang="en" name="viewingStart" min={0} max={23} defaultValue={rules.start} required /></Field>
          <Field label={t.viewing.end}><input type="number" lang="en" name="viewingEnd" min={1} max={24} defaultValue={rules.end} required /></Field>
          <Field label={t.viewing.slot}>
            <select name="viewingSlotMinutes" defaultValue={rules.slotMinutes}>{[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m}</option>)}</select>
          </Field>
          <Field label={t.viewing.notice}><input type="number" lang="en" name="viewingNoticeHours" min={0} max={168} defaultValue={rules.noticeHours} required /></Field>
          <Field label={t.viewing.ahead}><input type="number" lang="en" name="viewingDaysAhead" min={1} max={60} defaultValue={rules.daysAhead} required /></Field>
        </div>
      </Section>
      <p className="a-muted"><a href="/admin/payment-methods">{p.title}</a></p>
      <div className="a-savebar"><button className="a-btn primary">{t.save}</button></div>
    </form>
  );
}
