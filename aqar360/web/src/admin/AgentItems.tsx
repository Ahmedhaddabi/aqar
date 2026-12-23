// One thing an agent noticed: what, why, and the buttons a person can press.
import Link from "next/link";

import { decideForm } from "@/app/admin/agent-actions";
import { AGENT_ACTIONS, type agentInbox } from "@/lib/agent";

import { type AdminDict, type AdminLang, fill } from "./i18n";
import { type AdminIcon, Ic } from "./icons";

export type AgentRow = Awaited<ReturnType<typeof agentInbox>>[number];
const ICON: Record<string, AdminIcon> = { late_reply: "clock", review_matches: "match", no_match: "search", market_fit: "scrape", new_project: "building", project_change: "building",
  price_high: "trend", price_low: "trend", price_drop: "down", demand_gap: "users" };

export function AgentItem({ s, T, lang, open, short }: { s: AgentRow; T: AdminDict; lang: AdminLang; open: boolean; short?: boolean }) {
  const t = T.agent;
  const text = t.kinds[s.kind];
  const d = s.data;
  const vars = { ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v ?? "")])), area: String((lang === "ar" ? d.areaAr : d.areaEn) ?? "") };
  const reasons = Array.isArray(d.reasons) ? d.reasons : [];
  const actions = [...(short ? [] : AGENT_ACTIONS[s.kind] ?? []), "done" as const, "dismiss" as const];
  return (
    <li>
      <span className="a-ico"><Ic name={ICON[s.kind] ?? "bot"} /></span>
      <div className="a-grow">
        <b>{fill(text?.title ?? s.kind, vars)}</b>
        <span>{fill(text?.body ?? "", vars)}</span>
        {!short && reasons.length > 0 && <p className="a-sug-why">{reasons.map((r) => {
          const [key, n] = r.split(":");
          return <span key={r} className="a-tag">{fill(T.match.reasons[key] ?? key, { n: n ?? "" })}</span>;
        })}</p>}
        {!short && s.kind === "market_fit" && <p className="a-sug-note">{t.notVerified}</p>}
      </div>
      <div className="a-quick">
        {s.requestId && <Link className="a-btn small" href={`/admin/requests/${s.requestId}`}>{t.openRequest}</Link>}
        {s.propertyId && <Link className="a-btn small" href={`/admin/properties/${s.propertyId}`}>{t.openProperty}</Link>}
        {typeof d.url === "string" && <a className="a-btn small" href={d.url} target="_blank" rel="noreferrer noopener">{t.openAd}</a>}
        {s.kind === "demand_gap" && !short && <Link className="a-btn small" href="/admin/market">{T.nav.market}</Link>}
        {open && actions.map((a) => (
          <form action={decideForm} key={a}>
            <input type="hidden" name="id" value={s.id} /><input type="hidden" name="action" value={a} />
            <button className={a === "done" || a === "dismiss" ? "a-btn small" : "a-btn small primary"}>{t.actions[a]}</button>
          </form>
        ))}
      </div>
    </li>
  );
}
