import Link from "next/link";

import { dateTime } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { db } from "@/db";
import { areas } from "@/db/schema";
import { agentOpenCount, agentSourceList, lastAgentRun, recentListings } from "@/lib/agent";
import { dailyReport, recentProjects } from "@/lib/radar";
import { requireApp } from "@/lib/auth";
import { integrationConfig } from "@/lib/integrations";

import { Ic } from "@/admin/icons";

import { addSourceForm, removeSourceForm, runRadarForm, toggleSourceForm } from "../../../agent-actions";

// "Read now" opens pages here; one opened through Apify can take up to two minutes.
export const maxDuration = 300;

const TONE: Record<string, string> = { ok: "on", empty: "warn", ai_limit: "warn", robots: "off", blocked: "bad", error: "bad" };

/** The web pages the agent reads and the ads it found on them. Only an admin can add a page. */
export default async function AgentSourcesPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; ran?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const T = adminDict(lang);
  const t = T.agent;
  const q = await searchParams;
  const admin = user.role === "admin";
  const [sources, ads, areaRows, ai, apify] = await Promise.all([agentSourceList(), recentListings(), db.select().from(areas), integrationConfig("openrouter"), integrationConfig("apify")]);
  const [projects, run, waiting, report] = await Promise.all([recentProjects(), lastAgentRun(), agentOpenCount(), dailyReport()]);
  const on = sources.filter((x) => x.active).length;
  const areaName = (id: number | null) => { const a = areaRows.find((x) => x.id === id); return a ? (lang === "ar" ? a.nameAr : a.nameEn) : "—"; };
  return (
    <>
      <section className="a-band">
        <div className="a-band-grid" />
        <div className="a-bandrow">
          <div>
            <span className="a-chip"><i />{run ? `${t.lastRun}: ${dateTime(run.finishedAt ?? run.startedAt, lang)}` : t.neverRun}</span>
            <h1>{t.radarTitle}</h1>
            <p>{t.sourcesIntro}</p>
          </div>
          <div className="a-inline">
            <form action={runRadarForm}><button className="a-btn primary" disabled={!on}><Ic name="refresh" size={16} /> {t.readNow}</button></form>
            {/* Today's report, ready to send to anyone on WhatsApp (opens WhatsApp with the text filled in). */}
            <a className="a-btn" href={`https://api.whatsapp.com/send?text=${encodeURIComponent(report)}`} target="_blank" rel="noopener noreferrer"><Ic name="chat" size={16} /> {t.shareReport}</a>
            <Link className="a-btn" href="/admin/agents">{t.waiting}: {waiting}</Link>
          </div>
        </div>
        <div className="a-cards">{([[t.sourcesOn, `${on} / ${sources.length}`], [t.adsTitle, ads.length], [t.projectsTitle, projects.length]] as [string, string | number][])
          .map(([label, value]) => <div className="a-card" key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
      </section>
      {q.ran && <p className="a-ok">{t.ran}</p>}
      {q.saved === "dup" && <p className="a-alert">{t.duplicate}</p>}
      {q.saved === "1" && <p className="a-ok">{t.saved}</p>}
      {q.error && <p className="a-alert">{q.error === "address" ? t.badAddress : t.badForm}</p>}
      {ai
        ? <p className="a-muted">{t.aiModel}: <code dir="ltr">{ai.model}</code> {admin && <Link href="/admin/integrations#openrouter">{t.changeModel}</Link>}</p>
        : <p className="a-alert">{t.noAi} {admin && <Link href="/admin/integrations#openrouter">{T.nav.integrations}</Link>}</p>}
      <p className="a-muted">{apify ? t.apifyOn : t.apifyOff} {admin && <Link href="/admin/integrations#apify">{apify ? t.changeModel : T.nav.integrations}</Link>}</p>
      {admin && (
        <section className="a-panel">
          <h2>{t.addSource}</h2>
          <form action={addSourceForm} className="a-form">
            <div className="a-grid-fields">
              <label className="a-field"><span>{t.sourceUrl}</span><input name="url" type="url" required dir="ltr" placeholder="https://om.opensooq.com/… · https://www.instagram.com/…" /><small>{t.pasteHelp}</small></label>
              <label className="a-field"><span>{t.sourceKind}</span>
                <select name="kind" defaultValue="auto"><option value="auto">{t.kindAuto}</option><option value="listings">{t.kindListings}</option><option value="projects">{t.kindProjects}</option></select>
                <small>{t.sourceKindHelp}</small></label>
              <label className="a-field"><span>{t.sourceName} <small className="a-muted">({t.optional})</small></span><input name="name" maxLength={80} /></label>
            </div>
            <label className="a-toggle"><input type="checkbox" name="confirmed" required /><span><strong>{t.confirm}</strong><small>{t.confirmHelp}</small></span></label>
            <div><button className="a-btn primary">{t.addSource}</button></div>
          </form>
        </section>
      )}
      <section className="a-panel">
        <h2>{t.sources} ({sources.length})</h2>
        {sources.length === 0 ? <p className="a-muted">{t.noSources}</p> : (
          <table className="a-table">
            <thead><tr><th>{t.sourceName}</th><th>{t.lastRead}</th><th>{t.result}</th><th>{t.found}</th><th /></tr></thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.id} className={s.active ? "" : "muted"}>
                  <td><a href={s.url} target="_blank" rel="noreferrer noopener">{s.name} ↗</a> <small className="a-muted">{s.kind === "projects" ? t.kindProjects : t.kindListings}</small></td>
                  <td>{s.lastRunAt ? dateTime(s.lastRunAt, lang) : "—"}</td>
                  <td>{s.lastStatus ? <span className={`a-state ${TONE[s.lastStatus] ?? "off"}`}>{t.statuses[s.lastStatus] ?? s.lastStatus}</span> : "—"}
                    {s.lastDetail === "no_ai" ? <small className="a-muted"> {t.needsAi}</small> : s.lastDetail ? <small className="a-muted" dir="ltr"> {s.lastDetail}</small> : null}</td>
                  <td>{s.lastFound}</td>
                  <td>{admin && (
                    <div className="a-actions">
                      <form action={toggleSourceForm}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="active" value={s.active ? "0" : "1"} />
                        <button className={s.active ? "a-btn small" : "a-btn small primary"} title={s.active ? undefined : t.confirm}>{s.active ? t.pause : t.allowOn}</button></form>
                      <form action={removeSourceForm}><input type="hidden" name="id" value={s.id} /><button className="a-btn small danger">{t.remove}</button></form>
                    </div>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="a-panel">
        <h2>{t.projectsTitle} ({projects.length})</h2>
        <p className="a-muted">{t.projectsIntro}</p>
        {projects.length === 0 ? <p className="a-muted">{t.noProjects}</p> : (
          <table className="a-table">
            <thead><tr><th>{t.project}</th><th>{t.stage}</th><th>{t.delivery}</th><th>{t.origin}</th><th>{t.seen}</th></tr></thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id}>
                  <td dir="auto">{p.url ? <a href={p.url} target="_blank" rel="noreferrer noopener">{p.name}</a> : p.name}{p.developer ? <small className="a-muted"> · {p.developer}</small> : null}
                    {p.location ? <small className="a-muted"> · {p.location}</small> : null}{p.missing ? <><br /><small className="a-muted">{t.toVerify}: {p.missing}</small></> : null}</td>
                  <td>{t.stages[p.stage] ?? p.stage}{p.previousStage ? <small className="a-muted"> ({t.was} {t.stages[p.previousStage] ?? p.previousStage})</small> : null}
                    <br /><small className="a-muted">{t.confidence}: {t.confidences[p.confidence] ?? p.confidence}</small></td>
                  <td dir="auto">{p.delivery ?? "—"}{p.previousDelivery ? <small className="a-muted"> ({t.was} {p.previousDelivery})</small> : null}</td>
                  <td dir="auto">{p.origin}</td>
                  <td>{dateTime(p.lastSeenAt, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="a-panel">
        <h2>{t.adsTitle} ({ads.length})</h2>
        {ads.length === 0 ? <p className="a-muted">{t.noAds}</p> : (
          <table className="a-table">
            <thead><tr><th>{t.ad}</th><th>{t.area}</th><th>{t.price}</th><th>{t.seen}</th></tr></thead>
            <tbody>
              {ads.map((a) => (
                <tr key={a.id}>
                  <td><a href={a.url} target="_blank" rel="noreferrer noopener" dir="auto">{a.title || a.url}</a></td>
                  <td>{areaName(a.areaId)}</td>
                  <td dir="ltr">{a.price ?? "—"}{a.previousPrice && a.price ? <small className="a-muted"> ({a.previousPrice})</small> : null}</td>
                  <td>{dateTime(a.lastSeenAt, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
