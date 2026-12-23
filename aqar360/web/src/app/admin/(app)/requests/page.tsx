import Link from "next/link";

import { areaNames, firstResponseHours, getRequest, type InboxTab, listRequests, requestCounts } from "@/admin/crm";
import { ago } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { RequestDetail } from "@/admin/RequestDetail";
import { wantLine } from "@/admin/RequestLine";
import { Avatar, Empty, Head, pick } from "@/admin/ui";
import { REQUEST_KINDS, REQUEST_STATUSES, type RequestKind } from "@/db/schema";
import { requireApp } from "@/lib/auth";

const TABS = ["new", "mine", "open", "closed"] as const;

/** The inbox: a list with the chosen request beside it, or a board with one lane for each stage. */
export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; kind?: string; view?: string; id?: string }> }) {
  const user = await requireApp("crm");
  const lang = await adminLang(user.language);
  const T = adminDict(lang);
  const t = T.crm;
  const L = pick(lang);
  const { tab: rawTab, q: rawQ, kind: rawKind, view, id: rawId } = await searchParams;
  const q = rawQ?.trim() ?? "";
  // Separate pipelines per request type (strategy §8.1): searchers, owners, consulting.
  const kind = (REQUEST_KINDS as readonly string[]).includes(rawKind ?? "") ? (rawKind as RequestKind) : undefined;
  const board = view === "board";
  const counts = await requestCounts(user);
  const tab: InboxTab = board ? "board" : TABS.find((x) => x === rawTab) ?? (counts.tabs.new ? "new" : "open");
  const [rows, hours, areas] = await Promise.all([listRequests(user, tab, q, kind), firstResponseHours(), areaNames(lang)]);
  const picked = Number(rawId) || null;
  const openId = board ? null : picked ?? rows[0]?.id ?? null;
  const detail = openId ? await getRequest(user, openId) : null;
  const url = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ view: board ? "board" : undefined, tab: board ? undefined : tab, kind, q: q || undefined, ...over }).filter((x): x is [string, string] => !!x[1]));
    return `/admin/requests?${p}`;
  };
  const late = (r: (typeof rows)[number]) => r.status === "new" && !r.firstResponseAt && Date.now() - new Date(r.createdAt).getTime() > hours * 3_600_000;
  const nothing = q ? <>{t.noMatch.replace("{q}", q)} <Link href="/admin/requests">{t.clearSearch}</Link></> : t.none;
  return (
    <>
      <Head title={t.requests}>
        <nav className="a-tabs" aria-label={L("طريقة العرض", "View")}>
          <Link href={url({ view: undefined, tab: "open" })} aria-current={board ? undefined : "page"}><Ic name="list" size={14} />{L("صندوق", "Inbox")}</Link>
          <Link href={url({ view: "board", tab: undefined })} aria-current={board ? "page" : undefined}><Ic name="board" size={14} />{L("لوحة", "Board")}</Link>
        </nav>
        <Link className="a-btn primary" href="/admin/requests/new"><Ic name="plus" size={16} />{T.nav.nRequest}</Link>
      </Head>
      <div className="a-toolbar">
        {board ? <span className="a-muted">{L("المفتوحة كلها، وما انتهى خلال آخر 30 يوما.", "Everything open, and what finished in the last 30 days.")}</span> : (
          <nav className="a-tabs" aria-label={t.inbox}>
            {TABS.map((k) => <Link key={k} href={url({ tab: k })} aria-current={k === tab ? "page" : undefined}>{t.tabs[k]} <span className="n">{counts.tabs[k]}</span></Link>)}
          </nav>
        )}
        <form className="a-inline" action="/admin/requests">
          {board ? <input type="hidden" name="view" value="board" /> : <input type="hidden" name="tab" value={tab === "closed" ? "closed" : "open"} />}
          <select name="kind" defaultValue={kind ?? ""} aria-label={t.what}>
            <option value="">{L("كل أنواع الطلبات", "All request types")}</option>
            {REQUEST_KINDS.map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}
          </select>
          <input name="q" type="search" defaultValue={q} placeholder={t.search} aria-label={t.search} />
          <button className="a-btn small">{t.searchBtn}</button>
        </form>
      </div>
      {board ? (
        <div className="a-board">
          {REQUEST_STATUSES.map((s) => {
            const mine = rows.filter((r) => r.status === s);
            return (
              <section className="a-lane" key={s}><h3><span>{t.statuses[s]}</span><span className="a-count">{mine.length}</span></h3>
                {mine.length === 0 ? <div className="a-ghost">{L("لا شيء", "Empty")}</div> : mine.map((r) => (
                  <Link className="a-kcard" key={r.id} href={`/admin/requests/${r.id}`}><b><bdi>{r.customer}</bdi></b><span className="a-muted">{wantLine(r, t, lang, areas)}</span>
                    <span>{late(r) && <span className="a-state bad">{t.overdue}</span>} {r.owner ? <span className="a-state off">{r.owner}</span> : <span className="a-state warn">{t.unassigned}</span>}</span></Link>
                ))}</section>
            );
          })}
        </div>
      ) : rows.length === 0 && !detail ? (
        <section className="a-panel"><Empty icon="inbox">{nothing}</Empty></section>
      ) : (
        <div className={`a-splitview${picked ? " picked" : ""}`}>
          <section className="a-panel flush">
            {rows.length === 0 ? <Empty icon="inbox">{nothing}</Empty> : (
              <div className="a-ilist">
                {rows.map((r) => (
                  <Link key={r.id} href={url({ id: String(r.id) })} aria-current={r.id === openId ? "true" : undefined} scroll={false}>
                    <Avatar name={r.customer} /><b><bdi>{r.customer}</bdi></b><span className="t">{ago(r.createdAt, lang)}</span>
                    <span className="sub">{wantLine(r, t, lang)} <span className={`a-status s-${r.status}`}>{t.statuses[r.status]}</span>{late(r) && <span className="a-state bad">{t.overdue}</span>}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
          <section className="a-panel">{detail ? <RequestDetail data={detail} T={T} lang={lang} back={url({})} /> : <Empty icon="inbox">{t.none}</Empty>}</section>
        </div>
      )}
    </>
  );
}
