import Link from "next/link";

import { listCustomers } from "@/admin/crm";
import { ago } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { Ic } from "@/admin/icons";
import { Avatar, Empty, Head, pick } from "@/admin/ui";
import { requireApp } from "@/lib/auth";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireApp("crm");
  const lang = await adminLang(user.language);
  const T = adminDict(lang);
  const t = T.crm;
  const { q } = await searchParams;
  const rows = await listCustomers(user, q);
  const L = pick(lang);
  return (
    <>
      <Head title={t.customers} sub={t.customersIntro}>
        {user.role === "admin" && <a className="a-btn" href="/admin/export/customers" download><Ic name="down" size={16} />{L("تصدير", "Export")}</a>}
        <Link className="a-btn primary" href="/admin/requests/new"><Ic name="plus" size={16} />{L("عميل جديد", "New customer")}</Link>
      </Head>
      <section className="a-panel">
        <form className="a-inline a-toolbar" action="/admin/customers">
          <input name="q" type="search" defaultValue={q} placeholder={t.search} aria-label={t.search} className="a-wide" />
          <button className="a-btn small">{t.searchBtn}</button>
        </form>
        {rows.length === 0 ? <Empty icon="users">{q?.trim() ? <>{t.noMatch.replace("{q}", q.trim())} <Link href="/admin/customers">{t.clearSearch}</Link></> : t.none}</Empty> : (
          <table className="a-table">
            <thead><tr><th>{t.name}</th><th>{t.phone}</th><th>{t.requestsCount}</th><th>{t.source}</th><th>{t.received}</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td data-label={t.name}><div className="a-who"><Avatar name={c.name} /><div>
                    <Link href={`/admin/customers/${c.id}`} className="a-row-link"><bdi>{c.name}</bdi></Link>
                    {c.email && <div className="a-muted a-start" dir="ltr">{c.email}</div>}</div></div></td>
                  <td data-label={t.phone}><bdi dir="ltr">{c.phone}</bdi></td>
                  <td data-label={t.requestsCount}>{c.requests}</td>
                  <td data-label={t.source}>{c.source && <span className="a-tag">{T.entry.sources[c.source] ?? c.source}</span>}</td>
                  <td data-label={t.received}>{c.lastRequest ? ago(c.lastRequest, lang) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
