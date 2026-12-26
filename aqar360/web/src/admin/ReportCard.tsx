// A campaign report as the owner sees it. Used on the owner's page, in the admin and in the live preview while typing, so it holds no
// server code and no internal number (no spend, no cost).
export type ReportRow = { key: string; name: string; reach?: number; views?: number; clicks?: number; messages?: number };
export type ReportData = { number: string; title: string; from: string; to: string; rows: ReportRow[]; note?: string; counts?: { enquiries: number; qualified: number; viewings: number; /** what visitors said of the property, without names */ said?: { ar: string; en: string }[] } | null };

const T = {
  ar: { h: "تقرير أداء حملتك", views: "مشاهدة", enq: "استفسار", viewings: "معاينة", by: "الاستفسارات حسب المنصة", platform: "المنصة", cViews: "مشاهدات", clicks: "نقرات", cEnq: "استفسارات", reach: "الوصول", none: "لم تُدخل أرقام المنصات بعد.",
    foot: "أرقام المنصات كما وردت في تقاريرها.", ours: (n: number, q: number) => `سجّل فريقنا ${n} من طلبات المهتمين في هذه الفترة، منها ${q} جادة.` },
  en: { h: "Your campaign report", views: "Views", enq: "Enquiries", viewings: "Viewings", by: "Enquiries by platform", platform: "Platform", cViews: "Views", clicks: "Clicks", cEnq: "Enquiries", reach: "Reach", none: "No platform numbers yet.",
    foot: "Platform figures as each platform reported them.", ours: (n: number, q: number) => `Our team recorded ${n} enquiries in this period, ${q} of them serious.` },
};
const num = (n: number | undefined) => (n == null ? "–" : n.toLocaleString("en-US"));
const date = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split("-").reverse().join("/") : "");

export function ReportCard({ data: r, lang }: { data: ReportData; lang: "ar" | "en" }) {
  const t = T[lang];
  const sum = (k: "views" | "messages") => (r.rows.some((x) => x[k] != null) ? r.rows.reduce((n, x) => n + (x[k] ?? 0), 0) : undefined);
  const asked = r.rows.filter((x) => x.messages != null);
  const top = Math.max(1, ...asked.map((x) => x.messages ?? 0));
  const reach = r.rows.some((x) => x.reach != null);
  return (
    <article className="rpt" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <div className="rpt-top"><b className="rpt-brand" dir="ltr">aqar.</b><span className="rpt-faint" dir="ltr">{r.number}</span></div>
      <div><h2>{t.h}</h2><p className="rpt-muted"><bdi>{r.title}</bdi> · <bdi dir="ltr">{date(r.from)} – {date(r.to)}</bdi></p></div>
      <div className="rpt-stats">{([[sum("views"), t.views], [sum("messages"), t.enq], [r.counts?.viewings, t.viewings]] as const).map(([n, l]) => <div key={l}><b dir="ltr">{num(n)}</b><span>{l}</span></div>)}</div>
      {asked.length > 0 && <div><h3>{t.by}</h3>{asked.map((x) => (
        <div className="rpt-bar" key={x.key}><span>{x.name}</span><span className="t"><i style={{ width: `${Math.round(((x.messages ?? 0) / top) * 100)}%` }} /></span><b dir="ltr">{num(x.messages)}</b></div>))}</div>}
      {r.rows.length === 0 ? <p className="rpt-faint">{t.none}</p> : (
        <div className="rpt-scroll"><table><thead><tr><th>{t.platform}</th>{reach && <th className="n">{t.reach}</th>}<th className="n">{t.cViews}</th><th className="n">{t.clicks}</th><th className="n">{t.cEnq}</th></tr></thead>
          <tbody>{r.rows.map((x) => <tr key={x.key}><td>{x.name}</td>{reach && <td className="n">{num(x.reach)}</td>}<td className="n">{num(x.views)}</td><td className="n">{num(x.clicks)}</td><td className="n">{num(x.messages)}</td></tr>)}</tbody></table></div>)}
      {r.counts && r.counts.enquiries > 0 && <p className="rpt-muted">{t.ours(r.counts.enquiries, r.counts.qualified)}</p>}
      {!!r.counts?.said?.length && <div><h3>{lang === "ar" ? "آراء من عاين العقار" : "What visitors said"}</h3><ul>{r.counts.said.map((x, i) => <li key={i} dir="auto">{x[lang]}</li>)}</ul></div>}
      {r.note && <p dir="auto" className="rpt-note">{r.note}</p>}
      {r.rows.length > 0 && <p className="rpt-faint">{t.foot}</p>}
    </article>
  );
}
