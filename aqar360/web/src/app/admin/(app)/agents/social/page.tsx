import Link from "next/link";

import { marketStats } from "@/admin/agent-stats";
import { ago, money } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { SourceForm, SourceTable } from "@/admin/SourceParts";
import { Back, Empty, Head, pick, Stats } from "@/admin/ui";
import { db } from "@/db";
import { areas } from "@/db/schema";
import { agentSourceList, lastAgentRun, recentListings } from "@/lib/agent";
import { requireApp } from "@/lib/auth";
import { integrationConfig } from "@/lib/integrations";
import { socialKind } from "@/lib/radar";

import { runRadarForm } from "../../../agent-actions";

// "Read now" opens pages here; one opened through Apify can take up to two minutes.
export const maxDuration = 300;

/** Public Instagram and Facebook pages an admin chose. Only what those pages really posted is shown; the agent never writes to anyone. */
export default async function SocialPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; ran?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const T = adminDict(lang), t = T.agent, L = pick(lang);
  const q = await searchParams;
  const admin = user.role === "admin";
  const [all, listings, areaRows, apify, run] = await Promise.all([agentSourceList(), recentListings(), db.select().from(areas), integrationConfig("apify"), lastAgentRun()]);
  const sources = all.filter((s) => socialKind(s.url));
  const ids = sources.map((s) => s.id);
  const posts = listings.filter((x) => ids.includes(x.sourceId));
  const stats = await marketStats(ids);
  const on = sources.filter((s) => s.active).length;
  const area = (id: number | null) => { const a = areaRows.find((x) => x.id === id); return a && (lang === "ar" ? a.nameAr : a.nameEn); };
  return (
    <>
      <Head title={T.nav.social} back={<Back href="/admin/agents">{T.nav.gAgents}</Back>}
        sub={L("يقرأ آخر المنشورات العامة لصفحات إنستغرام وفيسبوك التي أضفتموها، ويستخرج منها الإعلانات العقارية. لا يرد على أحد؛ يقترح فقط.", "Reads the latest public posts of the Instagram and Facebook pages you added and picks out the property ads. It never replies to anyone; it only suggests.")}>
        <form action={runRadarForm}><input type="hidden" name="from" value="social" /><button className="a-btn primary" disabled={!on || !apify}><Ic name="refresh" size={16} />{t.readNow}</button></form>
      </Head>
      <p className="a-muted">{run ? `${t.lastRun}: ${ago(run.finishedAt ?? run.startedAt, lang)}` : t.neverRun}</p>
      {q.ran && <p className="a-ok" role="status">{t.ran}</p>}
      {q.saved && <p className={q.saved === "dup" ? "a-alert" : "a-ok"} role="status">{q.saved === "dup" ? t.duplicate : t.saved}</p>}
      {q.error && <p className="a-alert" role="alert">{q.error === "address" ? t.badAddress : t.badForm}</p>}
      {!apify && <p className="a-alert">{L("إنستغرام وفيسبوك يُقرآن عبر Apify فقط، وهو غير مربوط بعد.", "Instagram and Facebook are read through Apify only, and it is not connected yet.")} {admin && <Link href="/admin/integrations#apify">{T.nav.integrations}</Link>}</p>}
      <Stats items={[
        { label: L("صفحات تعمل", "Pages on"), value: `${on} / ${sources.length}` }, { label: L("إعلانات وُجدت", "Ads found"), value: stats.total },
        { label: L("جديدة اليوم", "New today"), value: stats.today }, { label: L("تغيّر سعر (7 أيام)", "Price changes (7 days)"), value: stats.changed },
      ]} />
      <section className="a-panel"><h2>{L("آخر الإعلانات من الصفحات", "Latest ads from the pages")}</h2>
        {posts.length === 0 ? <Empty icon="radar">{L("لا توجد منشورات بعد. أضف صفحة وشغّلها ثم اضغط القراءة.", "No posts yet. Add a page, turn it on, then read it.")}</Empty> : (
          <ul className="a-next">{posts.map((p) => (
            <li key={p.id}><span className="a-ico"><Ic name="radar" /></span>
              <div className="a-grow"><b dir="auto">{p.title || L("إعلان عقاري", "Property ad")}</b>
                <span>{[sources.find((s) => s.id === p.sourceId)?.name, area(p.areaId), p.price && money(p.price, lang), ago(p.firstSeenAt, lang)].filter(Boolean).join(" · ")}</span></div>
              <a className="a-btn small" href={p.url} target="_blank" rel="noreferrer noopener">{L("فتح المنشور", "Open post")}</a></li>
          ))}</ul>
        )}
      </section>
      <section className="a-panel"><h2>{L("الصفحات", "Pages")} ({sources.length})</h2>
        <SourceTable rows={sources} admin={admin} lang={lang} t={t} from="social" empty={L("لم تُضف أي صفحة بعد.", "No page added yet.")} /></section>
      {admin && <SourceForm t={t} from="social" placeholder="https://www.instagram.com/…" open={!!q.error} />}
      <p className="a-muted">{L("شروط إنستغرام وفيسبوك تمنع القراءة الآلية غالبا. أضف فقط صفحة لديكم إذن من صاحبها. البحث العام في المنصات عن أشخاص يطلبون عقارا غير متاح لأن المنصات لا تسمح به.",
        "Instagram's and Facebook's terms usually forbid automatic reading. Only add a page whose owner has given you permission. Searching the platforms for people who want property is not available, because the platforms do not allow it.")}</p>
    </>
  );
}
