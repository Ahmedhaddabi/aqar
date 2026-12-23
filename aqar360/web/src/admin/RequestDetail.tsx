// The request beside the inbox list: the daily actions in one place; everything else is on the full page.
import Link from "next/link";

import { addActivity, assignRequest, changeStatus } from "@/app/admin/crm-actions";
import { sendMatch } from "@/app/admin/deal-actions";
import { REQUEST_STATUSES } from "@/db/schema";
import { optionLabel } from "@/i18n/dictionaries";

import type { getRequest } from "./crm";
import { matchesFor, matchTitle } from "./deals";
import { ago, money, siteDict, whatsappLink } from "./format";
import { type AdminDict, type AdminLang } from "./i18n";
import { Ic } from "./icons";
import { Avatar, More, pick } from "./ui";

/** The stages as one row of buttons; the ones already passed are tinted. */
export function StagePipe({ id, status, t }: { id: number; status: (typeof REQUEST_STATUSES)[number]; t: AdminDict["crm"] }) {
  const steps = REQUEST_STATUSES.filter((s) => s !== "closed");
  const at = steps.findIndex((s) => s === status);
  return (
    <div className="a-pipe">
      {steps.map((s, i) => (
        <form key={s} action={changeStatus}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={s} />
          <button className={s === status ? "on" : i < at ? "done" : undefined} aria-current={s === status ? "step" : undefined} disabled={s === status}>{t.statuses[s]}</button></form>
      ))}
    </div>
  );
}

export async function RequestDetail({ data, T, lang, back }: { data: NonNullable<Awaited<ReturnType<typeof getRequest>>>; T: AdminDict; lang: AdminLang; back: string }) {
  const { request: r, contact: c, owner, areas, project, property } = data;
  const t = T.crm, L = pick(lang), site = siteDict(lang);
  const best = r.kind === "search" ? (await matchesFor(r.id)).filter((m) => m.match.status === "suggested" || m.match.status === "approved") : [];
  const wa = whatsappLink(c.phone);
  const facts = [
    [L("النوع", "Type"), [r.subtype && optionLabel(site, r.subtype), r.propertyType && optionLabel(site, r.propertyType)].filter(Boolean).join(" · ") || t.kinds[r.kind]],
    [t.budget, r.budgetMin && r.budgetMax ? `${money(r.budgetMin, lang)} – ${money(r.budgetMax, lang)}` : money(r.budgetMax, lang)],
    [t.areas, areas.map((a) => (lang === "ar" ? a.nameAr : a.nameEn)).join(lang === "ar" ? "، " : ", ")],
    [L("الغرف", "Bedrooms"), r.bedroomsMin ? (lang === "ar" ? `${r.bedroomsMin} أو أكثر` : `${r.bedroomsMin}+`) : ""], [t.timing, r.timing ? optionLabel(site, r.timing) : ""],
    [t.interest, project ? (lang === "ar" ? project.nameAr || project.nameEn : project.nameEn) : property?.code], [t.source, r.sourceChannel],
  ].filter(([, v]) => v) as [string, string][];
  return (
    <div className="a-detail">
      <Link className="a-btn small a-onlysm" href={back}><Ic name="back" size={14} className="a-flip" /> {t.backToInbox}</Link>
      <div className="a-dhead"><Avatar name={c.name} lg />
        <div className="a-grow"><h2><bdi>{c.name}</bdi></h2><span className="a-muted a-num"><bdi>{r.number}</bdi>{c.phone && <> · <bdi dir="ltr">{c.phone}</bdi></>} · {ago(r.createdAt, lang)}</span></div>
        <span className={owner ? "a-state off" : "a-state warn"}>{owner?.name ?? t.unassigned}</span></div>
      <div className="a-quick">
        {wa && <a className="a-btn small primary" href={wa} target="_blank" rel="noreferrer"><Ic name="chat" size={15} />{t.whatsapp}</a>}
        {c.phone && <a className="a-btn small" href={`tel:${c.phone}`}><Ic name="call" size={15} />{t.call}</a>}
        {!r.assignedTo && <form action={assignRequest}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="me" /><button className="a-btn small"><Ic name="user" size={15} />{t.takeIt}</button></form>}
      </div>
      {r.status !== "closed" ? <StagePipe id={r.id} status={r.status} t={t} /> : <p><span className="a-status s-closed">{t.statuses.closed}</span> <span className="a-muted">{r.closedReason}</span></p>}
      <dl className="a-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><bdi>{v}</bdi></dd></div>)}</dl>
      {r.notes && <p className="a-quote" dir="auto">{r.notes}</p>}
      {best[0] && (
        <div className="a-matchline"><span className={`a-score${best[0].match.score >= 80 ? " high" : ""}`}>{best[0].match.score}</span>
          <span className="a-grow"><b>{L("أفضل مطابقة", "Best match")}: {matchTitle(best[0], lang)}</b>
            <span className="a-muted">{[best[0].area && (lang === "ar" ? best[0].area.nameAr : best[0].area.nameEn), money(best[0].match.price, lang), best.length > 1 && L(`و${best.length - 1} غيرها`, `${best.length - 1} more`)].filter(Boolean).join(" · ")}</span></span>
          <form action={sendMatch}><input type="hidden" name="id" value={best[0].match.id} /><button className="a-btn small primary">{T.match.approveSend}</button></form></div>
      )}
      <form action={addActivity} className="a-quicknote">
        <input type="hidden" name="requestId" value={r.id} /><input type="hidden" name="contactId" value={c.id} /><input type="hidden" name="type" value="note" />
        <input name="body" required maxLength={2000} dir="auto" aria-label={L("ملاحظة سريعة", "Quick note")} placeholder={L("ملاحظة سريعة: ماذا حدث؟", "Quick note: what happened?")} />
        <button className="a-btn">{L("إضافة", "Add")}</button>
      </form>
      <More href={`/admin/requests/${r.id}`}>{L("السجل الكامل والمستندات", "Full record and documents")}</More>
    </div>
  );
}
