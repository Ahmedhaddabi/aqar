// Admin → Change log: every change in the CRM and by WhatsApp, with the person's name, old → new values and the message that asked for it.
import Link from "next/link";

import { dateTime } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { LOG_KINDS, type LogKind } from "@/admin/log-labels";
import { requireUser } from "@/lib/auth";
import { changeLog, LOG_VIAS, type LogVia, logPeople } from "@/lib/change-log";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const muscat = (day: string | undefined, add = 0) => (day && DAY.test(day) && !Number.isNaN(Date.parse(day)) ? new Date(Date.parse(`${day}T00:00:00+04:00`) + add * 86_400_000) : undefined);

export default async function LogPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser(["admin"]);
  const lang = await adminLang(user.language);
  const t = adminDict(lang).log;
  const q = await searchParams;
  const one = <T extends string>(list: readonly T[], v?: string) => list.find((x) => x === v);
  const via = one<LogVia>(LOG_VIAS, q.via), kind = one<LogKind>(LOG_KINDS, q.kind);
  const [people, { rows, next }] = await Promise.all([logPeople(), changeLog({ who: q.who || undefined, via, kind, from: muscat(q.from), to: muscat(q.to, 1), before: Number(q.before) || undefined }, lang)]);
  const older = new URLSearchParams(Object.entries({ who: q.who, via, kind, from: q.from, to: q.to, before: String(next ?? "") }).filter((x): x is [string, string] => !!x[1]));
  return (
    <>
      <header className="a-head"><h1>{t.title}</h1><p className="a-muted">{t.intro}</p></header>
      <form className="a-inline a-log-filter" action="/admin/log">
        <select name="who" defaultValue={q.who ?? ""} aria-label={t.who}><option value="">{t.everyone}</option>{people.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select>
        <select name="kind" defaultValue={kind ?? ""} aria-label={t.what}><option value="">{t.allChanges}</option>{LOG_KINDS.map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}</select>
        <select name="via" defaultValue={via ?? ""} aria-label={t.where}><option value="">{t.anywhere}</option>{LOG_VIAS.map((v) => <option key={v} value={v}>{t.vias[v]}</option>)}</select>
        <label>{t.from} <input type="date" lang="en" name="from" defaultValue={q.from} /></label>
        <label>{t.to} <input type="date" lang="en" name="to" defaultValue={q.to} /></label>
        <button className="a-btn small">{t.show}</button>
      </form>
      {rows.length === 0 ? <p className="a-panel a-muted">{t.none}</p> : (
        <ol className="a-log">
          {rows.map((r) => (
            <li key={r.id}>
              <div className="a-log-top"><b>{r.who || t.nobody[r.via]}</b><span className={`a-log-via ${r.via}`}>{t.vias[r.via]}</span><time dateTime={r.at.toISOString()}>{dateTime(r.at, lang)}</time></div>
              <p>{r.label}{r.item && <> · {r.href ? <Link href={r.href}><bdi>{r.item}</bdi></Link> : <bdi>{r.item}</bdi>}</>}</p>
              {r.lines.length > 0 && <ul>{r.lines.map((l) => <li key={l.field}><span>{l.field}:</span> {l.from && <><del dir="auto">{l.from}</del> <i aria-label={t.became}>{lang === "ar" ? "←" : "→"}</i> </>}<ins dir="auto">{l.to}</ins></li>)}</ul>}
              {r.note && <p className="a-log-note" dir="auto">{r.note}</p>}
              {r.said && <p className="a-log-said"><span>{t.said}</span> <q dir="auto">{r.said}</q></p>}
            </li>
          ))}
        </ol>
      )}
      <p className="a-inline">{q.before && <Link className="a-btn small" href="/admin/log">{t.newest}</Link>}{next && <Link className="a-btn small" href={`/admin/log?${older}`}>{t.older}</Link>}</p>
    </>
  );
}
