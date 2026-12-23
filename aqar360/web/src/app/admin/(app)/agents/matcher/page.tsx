import Link from "next/link";

import { matcherStats } from "@/admin/agent-stats";
import { matchTitle, waitingMatches } from "@/admin/deals";
import { money } from "@/admin/format";
import { adminDict, adminLang, fill } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { wantLine } from "@/admin/RequestLine";
import { Back, Empty, Head, pick, Stats } from "@/admin/ui";
import { db } from "@/db";
import { areas } from "@/db/schema";
import { requireApp } from "@/lib/auth";
import { MATCH_WEIGHTS, MIN_SCORE } from "@/lib/matching";

import { decideMatch, sendMatch } from "../../../deal-actions";

/** Listings that fit open requests, best first, with the reason. Nothing reaches a customer until someone presses "Approve & send". */
export default async function MatcherPage() {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const T = adminDict(lang), m = T.match, L = pick(lang);
  const [rows, stats, areaRows] = await Promise.all([waitingMatches(user, 120), matcherStats(), db.select({ id: areas.id, nameAr: areas.nameAr, nameEn: areas.nameEn }).from(areas)]);
  const areaNames = new Map(areaRows.map((a) => [a.id, lang === "ar" ? a.nameAr : a.nameEn]));
  const groups = [...Map.groupBy(rows, (r) => r.request.id).values()];
  const label = (texts: Record<string, string>, code: string) => { const [key, n] = code.split(":"); return fill(texts[key] ?? key, { n: n ?? "" }); };
  const weights: [string, number][] = [[L("الميزانية", "Budget"), MATCH_WEIGHTS.budget], [L("المنطقة", "Area"), MATCH_WEIGHTS.area], [L("نوع العقار", "Property type"), MATCH_WEIGHTS.type],
    [L("الغرف", "Bedrooms"), MATCH_WEIGHTS.rooms], [L("الجاهزية مع توقيت العميل", "Ready in the customer's time"), MATCH_WEIGHTS.timing]];
  const max = weights.reduce((s, [, v]) => s + v, 0);
  return (
    <>
      <Head title={T.nav.matcher} back={<Back href="/admin/agents">{T.nav.gAgents}</Back>}
        sub={L("يقارن كل طلب مفتوح بعقاراتنا ويعطي كل خيار درجة مع السبب. لا يُرسل شيء للعميل إلا بعد موافقتك.", "Compares every open request with our listings and gives each option a score with the reason. Nothing is sent to the customer until you approve.")} />
      <Stats items={[
        { label: L("طلبات بحث مفتوحة", "Open search requests"), value: stats.checked, href: "/admin/requests" },
        { label: L("مطابقات بانتظارك", "Matches waiting"), value: stats.waiting, tone: stats.waiting ? "alert" : undefined },
        { label: L("أُرسلت للعملاء (7 أيام)", "Sent to customers (7 days)"), value: stats.sentWeek },
        { label: L("معاينات بعد إرسال مطابقة (30 يوما)", "Viewings after a match was sent (30 days)"), value: stats.viewings },
      ]} />
      <div className="a-duo wide">
        <div className="a-stack">
          {groups.length === 0 && <section className="a-panel"><Empty icon="match">{L("لا توجد مطابقات بانتظارك. تظهر هنا تلقائيا عندما يناسب عقار طلبا مفتوحا.", "No matches waiting. They appear here when a listing fits an open request.")}</Empty></section>}
          {groups.map((list) => {
            const r = list[0].request;
            return (
              <section className="a-panel" key={r.id}>
                <h2><Link className="a-row-link" href={`/admin/requests/${r.id}`}><bdi>{list[0].customer}</bdi></Link> <small className="a-muted a-num"><bdi>{r.number}</bdi></small></h2>
                <p className="a-muted">{wantLine(r, T.crm, lang, areaNames)}</p>
                <ul className="a-next">{list.map((x) => (
                  <li key={x.match.id}><span className={`a-score${x.match.score >= 80 ? " high" : ""}`} title={m.score}>{x.match.score}</span>
                    <div className="a-grow"><b>{x.property ? <Link href={`/admin/properties/${x.property.id}`}>{matchTitle(x, lang)}</Link> : matchTitle(x, lang)}</b>
                      <span>{[x.area && (lang === "ar" ? x.area.nameAr : x.area.nameEn), money(x.match.price, lang)].filter(Boolean).join(" · ")}</span>
                      <p className="a-sug-why">{x.match.reasons.map((c) => <span className="a-tag" key={c}>{label(m.reasons, c)}</span>)}{x.match.warnings.map((c) => <span className="a-tag no" key={c}>{label(m.warnings, c)}</span>)}</p></div>
                    <div className="a-quick">
                      <form action={sendMatch}><input type="hidden" name="id" value={x.match.id} /><input type="hidden" name="back" value="/admin/agents/matcher" /><button className="a-btn small primary"><Ic name="checkc" size={15} />{m.approveSend}</button></form>
                      <form action={decideMatch}><input type="hidden" name="id" value={x.match.id} /><input type="hidden" name="decision" value="rejected" /><button className="a-btn small">{m.reject}</button></form>
                    </div></li>
                ))}</ul>
              </section>);
          })}
        </div>
        <section className="a-panel"><h2>{L("كيف تُحسب الدرجة", "How the score is built")}</h2>
          <ul className="a-weights">{weights.map(([name, v]) => <li key={name} style={{ "--w": `${(v / max) * 100}%` } as React.CSSProperties}><span>{name}</span><b>{v}</b><i /></li>)}</ul>
          <p className="a-muted">{L(`لا يُقترح عقار درجته أقل من ${MIN_SCORE} من ${max}، ولا عقار خارج المنطقة أو أعلى من الميزانية بأكثر من 20%. تُعاد المقارنة عند كل طلب أو عقار جديد أو تعديل.`,
            `A listing below ${MIN_SCORE} out of ${max} is not suggested, nor one outside the area or more than 20% above the budget. The comparison runs again on every new or changed request and listing.`)}</p>
          <p className="a-muted">{L("إذا كانت محادثة واتساب مع العميل مفتوحة يصله العقار هناك، وإلا فبالبريد إذا وافق على ذلك. وإن تعذّر الاثنان تُفتح لك صفحة الطلب لترسله بنفسك.",
            "If the customer's WhatsApp chat is open the listing goes there, otherwise by email when they agreed to it. If neither is possible, the request opens so you can send it yourself.")}</p></section>
      </div>
    </>
  );
}
