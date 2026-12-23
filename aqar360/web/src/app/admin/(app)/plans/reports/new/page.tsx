import Link from "next/link";

import { adminLang } from "@/admin/i18n";
import { ReportForm } from "@/admin/MediaForms";
import { planText } from "@/admin/plan-text";
import { Back, Empty, Head, pick } from "@/admin/ui";
import { newReportAction } from "@/app/admin/plan-actions";
import { requireApp } from "@/lib/auth";
import { reportableOrders, reportById } from "@/lib/plan-proposals";
import { internalPlans } from "@/lib/plans";

const DAY = 86_400_000;
const iso = (d: Date) => new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);

export default async function NewReportPage({ searchParams }: { searchParams: Promise<{ order?: string; edit?: string; error?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const L = pick(lang);
  const q = await searchParams;
  const [orders, { channels }, old] = await Promise.all([reportableOrders(), internalPlans(), q.edit ? reportById(Number(q.edit) || 0) : null]);
  const choices = orders.map(({ o, name, code, last }) => {
    const today = iso(new Date()), next = last ? iso(new Date(new Date(`${last}T00:00:00Z`).getTime() + DAY)) : iso(o.liveAt ?? new Date(Date.now() - 30 * DAY));
    const from = next < today ? next : today, end = iso(o.endsAt ?? new Date());
    const mine = channels.filter((c) => (c.purpose === "both" || c.purpose === o.purpose) && c.modes[o.planKey] && c.modes[o.planKey] !== "none" && c.modes[o.planKey] !== "custom");
    const w = planText(o.language);
    return { id: o.id, number: o.number, language: o.language, label: [o.number, name, code].filter(Boolean).join(" · "), title: [code, (o.snapshot as { name?: string }).name, w[o.purpose]].filter(Boolean).join(" · "),
      from, to: end < today && end > from ? end : today,
      channels: mine.map((c) => ({ key: c.key, name: lang === "ar" ? c.nameAr : c.nameEn, theirs: o.language === "ar" ? c.nameAr : c.nameEn })) };
  });
  return (
    <>
      <Head title={old ? L("تعديل التقرير", "Edit the report") : L("إضافة تقرير", "Add a report")} sub={L("ارفع ملف كل منصة أو اكتب أرقامها. اترك ما لا يتوفر فارغا.", "Upload each platform's file or type its numbers. Leave empty what you do not have.")}
        back={<Back href="/admin/plans/reports">{L("التقارير", "Reports")}</Back>} />
      {q.error && <p className="a-alert" role="alert">{q.error === "exists" ? L("يوجد تقرير يبدأ من هذا التاريخ. هذا هو، عدّله هنا.", "There is already a report from this date. This is it: edit it here.") : L("لم يُحفظ: راجع التواريخ والأرقام.", "Not saved: check the dates and the numbers.")}</p>}
      {!choices.length ? <section className="a-panel"><Empty icon="chart">{L("لا توجد حملة بدأت بعد.", "No campaign has started yet.")} <Link href="/admin/plans">{L("الحملات", "Campaigns")}</Link></Empty></section>
        : <ReportForm action={newReportAction} lang={lang} orders={choices} start={old?.o.id ?? (Number(q.order) || choices[0].id)} old={old ? { from: old.r.fromDate, to: old.r.toDate, note: old.r.note, channels: old.r.channels } : null} />}
    </>
  );
}
