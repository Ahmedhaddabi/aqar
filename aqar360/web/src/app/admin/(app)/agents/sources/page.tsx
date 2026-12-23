import Link from "next/link";

import { dateTime } from "@/admin/format";
import { marketStats } from "@/admin/agent-stats";
import { adminDict, adminLang } from "@/admin/i18n";
import { db } from "@/db";
import { areas } from "@/db/schema";
import { agentSourceList, lastAgentRun, recentListings } from "@/lib/agent";
import { dailyReport, recentProjects, socialKind } from "@/lib/radar";
import { requireApp } from "@/lib/auth";
import { integrationConfig } from "@/lib/integrations";

import { Ic } from "@/admin/icons";
import { SourceForm, SourceTable } from "@/admin/SourceParts";
import { Back, Head, pick, Stats } from "@/admin/ui";

import { runRadarForm } from "../../../agent-actions";

// "Read now" opens pages here; one opened through Apify can take up to two minutes.
export const maxDuration = 300;


/** The web pages the agent reads and the ads it found on them. Only an admin can add a page. */
export default async function AgentSourcesPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; ran?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const T = adminDict(lang);
  const t = T.agent;
  const q = await searchParams;
  const admin = user.role === "admin";
  const L = pick(lang);
  const [allSources, allAds, areaRows, ai, apify] = await Promise.all([agentSourceList(), recentListings(), db.select().from(areas), integrationConfig("openrouter"), integrationConfig("apify")]);
  // Instagram and Facebook pages have their own screen (Social listening).
  const sources = allSources.filter((x) => !socialKind(x.url));
  const ids = sources.map((x) => x.id);
  const ads = allAds.filter((x) => ids.includes(x.sourceId));
  const [projects, run, report, market] = await Promise.all([recentProjects(), lastAgentRun(), dailyReport(), marketStats(ids)]);
  const on = sources.filter((x) => x.active).length;
  const areaName = (id: number | null) => { const a = areaRows.find((x) => x.id === id); return a ? (lang === "ar" ? a.nameAr : a.nameEn) : "—"; };
  return (
    <>
      <Head title={T.nav.scrapers} sub={t.sourcesIntro} back={<Back href="/admin/agents">{T.nav.gAgents}</Back>}>
        {/* Today's report, ready to send to anyone on WhatsApp (opens WhatsApp with the text filled in). */}
        <a className="a-btn" href={`https://api.whatsapp.com/send?text=${encodeURIComponent(report)}`} target="_blank" rel="noopener noreferrer"><Ic name="chat" size={16} />{t.shareReport}</a>
        <form action={runRadarForm}><button className="a-btn primary" disabled={!on}><Ic name="refresh" size={16} />{t.readNow}</button></form>
      </Head>
      <p className="a-muted">{run ? `${t.lastRun}: ${dateTime(run.finishedAt ?? run.startedAt, lang)}` : t.neverRun}</p>
      <Stats items={[
        { label: t.sourcesOn, value: `${on} / ${sources.length}` }, { label: L("إعلانات محفوظة", "Ads kept"), value: market.total }, { label: L("جديدة اليوم", "New today"), value: market.today },
        { label: L("تغيّر سعر (7 أيام)", "Price changes (7 days)"), value: market.changed }, { label: t.projectsTitle, value: projects.length },
      ]} />
      {q.ran && <p className="a-ok">{t.ran}</p>}
      {q.saved === "dup" && <p className="a-alert">{t.duplicate}</p>}
      {q.saved === "1" && <p className="a-ok">{t.saved}</p>}
      {q.error && <p className="a-alert">{q.error === "address" ? t.badAddress : t.badForm}</p>}
      {ai
        ? <p className="a-muted">{t.aiModel}: <code dir="ltr">{ai.model}</code> {admin && <Link href="/admin/integrations#openrouter">{t.changeModel}</Link>}</p>
        : <p className="a-alert">{t.noAi} {admin && <Link href="/admin/integrations#openrouter">{T.nav.integrations}</Link>}</p>}
      <p className="a-muted">{apify ? t.apifyOn : t.apifyOff} {admin && <Link href="/admin/integrations#apify">{apify ? t.changeModel : T.nav.integrations}</Link>}</p>
      <section className="a-panel">
        <h2>{t.sources} ({sources.length})</h2>
        <SourceTable rows={sources} admin={admin} lang={lang} t={t} from="sources" empty={t.noSources} />
      </section>
      {admin && <SourceForm t={t} from="sources" placeholder="https://om.opensooq.com/…" open={!!q.error} />}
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
