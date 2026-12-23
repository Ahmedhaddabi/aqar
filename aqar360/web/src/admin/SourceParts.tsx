// The pages the agents read (admin): one table and one "add" form, shared by Market scrapers and Social listening.
import { addSourceForm, removeSourceForm, toggleSourceForm } from "@/app/admin/agent-actions";
import type { agentSourceList } from "@/lib/agent";

import { dateTime } from "./format";
import type { AdminDict, AdminLang } from "./i18n";
import { Ic } from "./icons";
import { Empty } from "./ui";

const TONE: Record<string, string> = { ok: "on", empty: "warn", ai_limit: "warn", robots: "off", blocked: "bad", error: "bad" };
type T = AdminDict["agent"];
type From = "sources" | "social";

export function SourceTable({ rows, admin, lang, t, from, empty }: { rows: Awaited<ReturnType<typeof agentSourceList>>; admin: boolean; lang: AdminLang; t: T; from: From; empty: string }) {
  if (!rows.length) return <Empty icon={from === "social" ? "radar" : "scrape"}>{empty}</Empty>;
  return (
    <table className="a-table">
      <thead><tr><th>{t.sourceName}</th><th>{t.sourceKind}</th><th>{t.lastRead}</th><th>{t.result}</th><th>{t.found}</th><th /></tr></thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.id} className={s.active ? undefined : "muted"}>
            <td data-label={t.sourceName}><a href={s.url} target="_blank" rel="noreferrer noopener"><bdi>{s.name}</bdi></a></td>
            <td data-label={t.sourceKind}>{s.kind === "projects" ? t.kindProjects : t.kindListings}</td>
            <td data-label={t.lastRead}>{s.lastRunAt ? dateTime(s.lastRunAt, lang) : "–"}</td>
            <td data-label={t.result}>{s.lastStatus ? <span className={`a-state ${TONE[s.lastStatus] ?? "off"}`}>{t.statuses[s.lastStatus] ?? s.lastStatus}</span> : "–"}
              {s.lastDetail === "no_ai" ? <small className="a-muted"> {t.needsAi}</small> : s.lastDetail ? <small className="a-muted" dir="ltr"> {s.lastDetail}</small> : null}</td>
            <td data-label={t.found}>{s.lastFound}</td>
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
  );
}

export function SourceForm({ t, from, placeholder, open }: { t: T; from: From; placeholder: string; open: boolean }) {
  return (
    <details className="a-panel" open={open}><summary><h2><Ic name="plus" size={16} /> {t.addSource}</h2></summary>
      <form action={addSourceForm} className="a-form">
        <input type="hidden" name="from" value={from} />
        <div className="a-grid-fields">
          <label className="a-field"><span>{t.sourceUrl}</span><input name="url" type="url" required dir="ltr" placeholder={placeholder} /><small>{t.pasteHelp}</small></label>
          <label className="a-field"><span>{t.sourceKind}</span>
            <select name="kind" defaultValue="auto"><option value="auto">{t.kindAuto}</option><option value="listings">{t.kindListings}</option><option value="projects">{t.kindProjects}</option></select></label>
          <label className="a-field"><span>{t.sourceName} <small className="a-muted">({t.optional})</small></span><input name="name" maxLength={80} /></label>
        </div>
        <label className="a-toggle"><input type="checkbox" name="confirmed" required /><span><strong>{t.confirm}</strong><small>{t.confirmHelp}</small></span></label>
        <div><button className="a-btn primary">{t.addSource}</button></div>
      </form>
    </details>
  );
}
