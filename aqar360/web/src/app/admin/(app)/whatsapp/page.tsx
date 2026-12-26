import Link from "next/link";

import { AdminNumbers } from "@/admin/AdminNumbers";
import { ago } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { Field, Toggle } from "@/admin/ListingParts";
import { ModelPicker } from "@/admin/ModelPicker";
import { requireApp } from "@/lib/auth";
import { integrationConfig, openRouterModels } from "@/lib/integrations";
import { botSettings, draftsWaiting, openQuestions } from "@/lib/wa-agent";
import { muscatDay, muscatTime } from "@/lib/viewings";
import { conversations, MAX_ADMINS, waReady } from "@/lib/whatsapp";

import { saveAgentSettings } from "../../wa-actions";

/** WhatsApp inbox: every customer conversation, newest first, with the number of unanswered messages and the agent's drafts. */
export default async function WhatsAppInbox({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await requireApp("crm");
  const lang = await adminLang(user.language);
  const d = adminDict(lang);
  const t = d.wa;
  const q = await searchParams;
  const canSet = user.role === "admin" || user.role === "manager";
  const [rows, bot, drafts, ready, ai, models, waiting] = await Promise.all([conversations(), botSettings(), draftsWaiting(), waReady(),
    integrationConfig("openrouter"), canSet ? openRouterModels("tools") : Promise.resolve([]), openQuestions()]);
  return (
    <>
      <header className="a-head"><h1>{t.title}</h1><p className="a-muted">{t.intro}</p>
        <p><span className={`a-tag${bot.enabled ? "" : " a-saved"}`}>{bot.enabled ? `${t.agentStatusOn} · ${bot.mode === "auto" ? t.modeAuto : t.modeApprove}${bot.planned ? ` · ${t.agentPlannedOff} ${muscatDay(bot.planned.from)} ${muscatTime(bot.planned.from)} → ${muscatDay(bot.planned.until)} ${muscatTime(bot.planned.until)}` : ""}` : `${t.agentStatusOff}${bot.offUntil ? ` → ${muscatTime(bot.offUntil)}` : ""}`}</span>{" "}
          <Link className="a-btn" href="/admin/whatsapp/questions">{t.questions}{waiting > 0 && <span className="a-badge-inline">{waiting}</span>}</Link>{" "}
          {canSet && <Link className="a-btn" href="/admin/whatsapp/test">Test the agent</Link>}</p>
      </header>
      {!ready && <p className="a-alert">{t.notConnected}</p>}
      {q.saved && <p className="a-ok" role="status">{t.saved}</p>}
      {q.error && <p className="a-alert" role="alert">{q.error === "admins" ? t.adminsError : d.site.invalid}</p>}
      <section className="a-panel">
        {rows.length === 0 ? <p className="a-muted">{t.none}</p> : (
          <ul className="a-list">
            {rows.map(({ contact, last, unread }) => (
              <li key={contact.id} className={unread ? "a-unread" : ""}>
                <Link href={`/admin/whatsapp/${contact.id}`}><strong>{contact.name}</strong> <span className="a-muted" dir="ltr">{contact.phone}</span>
                  {unread > 0 && <span className="a-badge-inline">{unread}</span>}
                  {drafts.has(contact.id) && <span className="a-tag">{t.draft}</span>}</Link>
                <span className="a-muted" dir="auto">{last.direction === "out" ? (last.bot ? `${t.bot}: ` : `${t.you}: `) : ""}{last.body.slice(0, 120) || (last.media.length ? `[${t.photo}]` : "")} · {ago(last.createdAt, lang)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {canSet && (
        <section className="a-panel">
          <h2>{t.agent}</h2>
          <p className="a-muted">{t.agentIntro} {t.agentIntro2}</p>
          {!ai && <p className="a-alert">{t.aiMissing}</p>}
          <form action={saveAgentSettings} className="a-form">
            <Toggle name="enabled" label={t.agentOn} checked={bot.enabled} />
            <Field label={t.mode}>
              <select name="mode" defaultValue={bot.mode}><option value="approve">{t.modeApprove}</option><option value="auto">{t.modeAuto}</option></select>
            </Field>
            <Field label={t.hours}>
              <select name="hours" defaultValue={bot.hours}><option value="always">{t.hoursAlways}</option><option value="after_hours">{t.hoursAfter}</option></select>
            </Field>
            <Field label={t.dailyCap}><input type="number" lang="en" name="dailyCap" min={10} max={5000} defaultValue={bot.dailyCap} required /></Field>
            <Field label={t.delay} help={t.delayHelp}><input type="number" lang="en" name="delay" min={0} max={60} defaultValue={bot.delay} required /></Field>
            <Field label={`${t.instructions} · ${bot.customInstructions ? t.customised : t.defaults}`} help={t.instructionsHelp} wide>
              <textarea name="instructions" rows={14} maxLength={12000} defaultValue={bot.instructions} dir="auto" />
            </Field>
            {bot.customInstructions && <Toggle name="reset" label={t.reset} checked={false} />}
            <Field label={t.adminRules} help={t.adminRulesHelp} wide>
              <textarea name="adminRules" rows={4} maxLength={7000} defaultValue={bot.adminRules} dir="auto" />
            </Field>
            <Field label={t.avoid} help={t.avoidHelp} wide>
              <textarea name="avoid" rows={4} maxLength={3000} defaultValue={bot.avoid} dir="auto" />
            </Field>
            <Field label={t.model} help={models.length ? t.modelHelp : d.integ.modelPicker.failed} wide>
              {models.length ? <ModelPicker name="model" value={bot.model || ai?.model || ""} models={models} t={d.integ.modelPicker} />
                : <input name="model" defaultValue={bot.model} dir="ltr" spellCheck={false} placeholder={ai?.model ?? ""} />}
            </Field>
            <AdminNumbers key={bot.admins.map((a) => a.phone + a.name).join()} list={bot.admins} max={MAX_ADMINS} t={t} />
            <Field label={t.reportTime} help={t.reportTimeHelp}>
              <select name="reportTime" defaultValue={bot.reportTime || "off"}>
                <option value="off">{t.reportOff}</option>
                {Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </Field>
            <Field label={t.voiceModel} help={t.voiceModelHelp}><input name="voiceModel" defaultValue={bot.voiceModel} dir="ltr" spellCheck={false} /></Field>
            <p className="a-muted"><small>{t.privacy}</small></p>
            <div className="a-actions"><button className="a-btn primary" type="submit">{t.save}</button></div>
          </form>
        </section>
      )}
    </>
  );
}
