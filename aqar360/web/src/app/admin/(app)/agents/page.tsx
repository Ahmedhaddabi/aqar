import Link from "next/link";

import { AgentItem } from "@/admin/AgentItems";
import { marketStats, matcherStats } from "@/admin/agent-stats";
import { ago } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { type AdminIcon, Ic } from "@/admin/icons";
import { Empty, Head, More, pick, Stats } from "@/admin/ui";
import { agentInbox, agentOpenCount, agentSourceList, lastAgentRun } from "@/lib/agent";
import { requireApp } from "@/lib/auth";
import { socialKind } from "@/lib/radar";
import { botSettings } from "@/lib/wa-agent";

import { runAgentForm } from "../../agent-actions";

// "Run now" reads the web here, and a page opened through Apify can take up to two minutes.
export const maxDuration = 300;

const TABS = ["new", "done", "dismissed"] as const;

/** The agents and what they noticed. Every suggestion says why and offers buttons; nothing happens until a person presses one. */
export default async function AgentPage({ searchParams }: { searchParams: Promise<{ tab?: string; ran?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const T = adminDict(lang), t = T.agent, L = pick(lang);
  const q = await searchParams;
  const tab = TABS.find((x) => x === q.tab) ?? "new";
  const [rows, open, run, sources, match, { reportTime }] = await Promise.all([agentInbox(tab), agentOpenCount(), lastAgentRun(), agentSourceList(), matcherStats(), botSettings()]);
  const social = sources.filter((s) => socialKind(s.url)), web = sources.filter((s) => !socialKind(s.url));
  const [market, posts] = await Promise.all([marketStats(web.map((s) => s.id)), marketStats(social.map((s) => s.id))]);
  const on = (list: typeof sources) => list.filter((s) => s.active).length;
  const when = run ? `${t.lastRun}: ${ago(run.finishedAt ?? run.startedAt, lang)}` : t.neverRun;
  const agents: { href: string; icon: AdminIcon; name: string; text: string; on: boolean; nums: [number, string][]; foot: string }[] = [
    { href: "/admin/agents/social", icon: "radar", name: T.nav.social, on: on(social) > 0, foot: when,
      text: L("يقرأ آخر المنشورات العامة لصفحات إنستغرام وفيسبوك التي أضفتموها فقط. لا يرد على أحد؛ يقترح فقط.", "Reads the latest public posts of the Instagram and Facebook pages you added, and only those. It never replies to anyone; it only suggests."),
      nums: [[on(social), L("صفحات تعمل", "Pages on")], [posts.total, L("إعلانات وُجدت", "Ads found")], [posts.today, L("جديدة اليوم", "New today")]] },
    { href: "/admin/agents/sources", icon: "scrape", name: T.nav.scrapers, on: on(web) > 0, foot: when,
      text: L("يجمعون الإعلانات والمشاريع من المواقع التي سمحتم بها، ويغذّون أسعار ذكاء السوق.", "Collect ads and projects from the sites you allowed, and feed the prices in Market."),
      nums: [[market.total, L("إعلانات محفوظة", "Ads kept")], [market.today, L("جديدة اليوم", "New today")], [market.changed, L("تغيّر سعر (7 أيام)", "Price changes (7 days)")]] },
    { href: "/admin/agents/matcher", icon: "match", name: T.nav.matcher, on: true, foot: L("يعمل عند كل طلب أو عقار جديد", "Runs on every new request or listing"),
      text: L("يقارن كل طلب مفتوح بعقاراتنا ويرتّب الأنسب مع السبب، ثم ينتظر موافقتك قبل الإرسال للعميل.", "Compares every open request with our listings, ranks the best with the reason, then waits for your approval before anything reaches the customer."),
      nums: [[match.checked, L("طلبات مفتوحة", "Open requests")], [match.waiting, L("بانتظارك", "Waiting for you")], [match.sentWeek, L("أُرسلت هذا الأسبوع", "Sent this week")]] },
  ];
  const flow: [AdminIcon, string, string][] = [
    ["scrape", L("جمع", "Collect"), L("تُقرأ المواقع والصفحات المسموح بها.", "The allowed sites and pages are read.")],
    ["trend", L("مقارنة", "Compare"), L("تُقارن الإعلانات بأسعارنا وبطلبات العملاء.", "Ads are compared with our prices and customers' requests.")],
    ["match", L("مطابقة", "Match"), L("تُرتّب أفضل العقارات لكل طلب مع السبب.", "The best listings are ranked for each request, with the reason.")],
    ["checkc", L("موافقة", "Approve"), L("أنت تعتمد، ثم يصل العقار للعميل.", "You approve, then the listing goes to the customer.")],
  ];
  const rules: [string, string, string, boolean][] = [
    [L("إرسال عقار للعميل بدون موافقة", "Send a listing to a customer without approval"), L("مغلق دائما: كل عقار يحتاج ضغطة منك.", "Always off: every listing needs your press."), L("مغلق", "Off"), false],
    [L("إنشاء طلبات تلقائيا من الإعلانات", "Create requests from ads automatically"), L("مغلق دائما: تبقى اقتراحات في هذه القائمة.", "Always off: they stay as suggestions in this list."), L("مغلق", "Off"), false],
    [L("قراءة موقع لا يسمح بذلك", "Read a site that does not allow it"), L("مغلق دائما: يتخطى الموقع إذا رفض.", "Always off: a site that refuses is skipped."), L("مغلق", "Off"), false],
    [L("تقرير يومي على واتساب", "Daily report on WhatsApp"), L("إلى أرقام الإدارة.", "To the admin numbers."), reportTime || L("مغلق", "Off"), !!reportTime],
  ];
  return (
    <>
      <Head title={T.nav.gAgents} sub={L("يقومون بالأعمال المتكررة في الخلفية: يجمعون ويقارنون ويقترحون. أي شيء يصل إلى العميل من هنا يعتمده شخص من الفريق أولا.", "They do the repetitive work in the background: collect, compare and suggest. Anything that reaches a customer from here is approved by a person first.")}>
        <form action={runAgentForm}><button className="a-btn primary"><Ic name="refresh" size={16} />{t.runNow}</button></form>
      </Head>
      {q.ran && <p className="a-ok" role="status">{t.ran}</p>}
      <div className="a-agents">
        {agents.map((a) => (
          <section className="a-panel" key={a.href}>
            <div className="a-dhead"><span className="a-ico"><Ic name={a.icon} size={20} /></span><h2 className="a-grow">{a.name}</h2><span className={`a-state ${a.on ? "on" : "off"}`}>{a.on ? L("يعمل", "Running") : L("متوقف", "Paused")}</span></div>
            <p className="a-muted">{a.text}</p>
            <div className="a-mini">{a.nums.map(([v, l]) => <div key={l}><b>{v.toLocaleString("en")}</b><span>{l}</span></div>)}</div>
            <div className="a-foot"><span className="a-muted"><Ic name="clock" size={13} /> {a.foot}</span><More href={a.href}>{L("فتح", "Open")}</More></div>
          </section>
        ))}
      </div>
      <section className="a-panel"><h2>{L("كيف يعملون معا", "How they work together")}</h2>
        <ol className="a-flow">{flow.map(([icon, name, text]) => <li key={name}><span className="a-ico"><Ic name={icon} size={16} /></span><b>{name}</b><span>{text}</span></li>)}</ol></section>
      <div className="a-duo wide">
        <section className="a-panel">
          <nav className="a-tabs" aria-label={t.title}>
            {TABS.map((x) => <Link key={x} href={`/admin/agents?tab=${x}`} aria-current={x === tab ? "page" : undefined}>{t.tabs[x]}{x === "new" && open > 0 && <span className="a-badge">{open}</span>}</Link>)}
          </nav>
          {rows.length === 0 ? <Empty icon="bot">{tab === "new" ? t.empty : t.none}</Empty>
            : <ul className="a-next">{rows.map((s) => <AgentItem key={s.id} s={s} T={T} lang={lang} open={tab === "new"} />)}</ul>}
        </section>
        <section className="a-panel"><h2>{L("قواعد الموافقة", "Approval rules")}</h2>
          <ul className="a-rules">{rules.map(([name, help, state, good]) => <li key={name}><span className="a-grow"><b>{name}</b><span>{help}</span></span><span className={`a-state ${good ? "on" : "off"}`}>{state}</span></li>)}</ul>
          {user.role === "admin" && <More href="/admin/whatsapp">{L("إعدادات وكيل واتساب", "WhatsApp agent settings")}</More>}</section>
      </div>
    </>
  );
}
