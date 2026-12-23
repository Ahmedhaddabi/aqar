import Link from "next/link";

import { exact as money } from "@/admin/format";
import { adminLang } from "@/admin/i18n";
import { CopyLink, ProposalForm } from "@/admin/MediaForms";
import { planText } from "@/admin/plan-text";
import { Back, Empty, Head, pick } from "@/admin/ui";
import { proposalAction, sendProposalAction } from "@/app/admin/plan-actions";
import { PLAN_DAYS, PLAN_KEYS, PLAN_PURPOSES } from "@/db/schema";
import { requireApp } from "@/lib/auth";
import { planLink } from "@/lib/doc-link";
import { listOrders, names, offerEnded, orderById } from "@/lib/plan-orders";
import { ownerChoices } from "@/lib/plan-proposals";
import { approvedTerms, calcPrice, internalPlans, publicPlans } from "@/lib/plans";

/** Staff prepare an offer for an owner: package, period and one final price; the owner accepts it and pays on their own page. */
export default async function ProposalPage({ searchParams }: { searchParams: Promise<{ about?: string; made?: string; sent?: string; error?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const t = planText(lang), L = pick(lang);
  const q = await searchParams;
  const [owners, inside, ar, en, sale, rent, sent, made] = await Promise.all([ownerChoices(), internalPlans(), publicPlans("ar"), publicPlans("en"), approvedTerms("sale"), approvedTerms("rent"), listOrders({ proposals: true, limit: 50 }),
    q.made ? orderById(Number(q.made) || 0) : null]);
  const plans = ar.map((p) => {
    const e = en.find((x) => x.key === p.key)!, row = inside.plans.find((x) => x.key === p.key)!;
    return { key: p.key, ar: { name: p.name, features: p.features }, en: { name: e.name, features: e.features },
      offers: PLAN_PURPOSES.flatMap((purpose) => PLAN_DAYS.map((days) => { const c = calcPrice(row, inside.channels, inside.money, purpose, days);
        return { purpose, days, published: p.prices.find((x) => x.purpose === purpose && x.days === days)?.total ?? null, calculated: c.total, production: c.production, marketing: (c.marketing + c.management) * (days / 30), fees: c.fees, missing: c.missing.length > 0 }; })),
      places: Object.fromEntries(PLAN_PURPOSES.map((x) => [x, { ar: [...names(p.paid, x), ...names(p.published_on, x)], en: [...names(e.paid, x), ...names(e.published_on, x)] }])) as Record<"sale" | "rent", { ar: string[]; en: string[] }> };
  });
  const error = q.error && ({ owner: L("اكتب اسم المالك ورقما صحيحا.", "Write the owner's name and a correct phone number."), price: L("اكتب سعرا صحيحا.", "Write a correct price."), property: L("اختر العقار.", "Choose the property."), plan: L("هذه الباقة مخفية عن العملاء الآن.", "This package is hidden from customers now.") }[q.error] ?? q.error);
  const state = (o: (typeof sent)[number]["o"]): [string, string] => (o.paidAt ? ["on", L("مقبول ومدفوع", "Accepted, paid")] : o.stage === "awaiting_payment" ? ["on", L("مقبول، ينتظر الدفع", "Accepted, waiting for payment")] : o.stage === "cancelled" ? ["off", L("ملغى", "Cancelled")]
    : offerEnded(o) ? ["off", L("انتهت مدته", "Ended")] : o.proposal?.viewedAt ? ["on", L("شوهد", "Viewed")] : o.proposal?.sentAt ? ["on", L("أُرسل", "Sent")] : ["warn", L("لم يُرسل", "Not sent")]);
  return (
    <>
      <Head title={L("عرض إعلانات مدفوعة", "Paid media proposal")} sub={L("اختر الباقة والمدة، راجع ما سيراه المالك، ثم أرسل.", "Pick the package and duration, check what the owner will see, then send.")} back={<Back href="/admin/plans">{L("الحملات", "Campaigns")}</Back>} />
      {error && <p className="a-alert" role="alert">{error}</p>}
      {made?.proposal && (
        <section className="a-panel"><h2>{L("العرض جاهز", "The proposal is ready")} <bdi className="a-muted">{made.number}</bdi></h2>
          <p>{q.sent === "1" ? L("أُرسل للمالك.", "It was sent to the owner.") : q.sent ? L("لم نستطع إرسال رسالة: المالك لم يراسلنا على واتساب خلال 24 ساعة ولا يوجد له بريد. انسخ الرابط وأرسله بنفسك.", "No message could be sent: the owner has not written to us on WhatsApp in the last 24 hours and has no email. Copy the link and send it yourself.") : L("لم يُرسل بعد.", "It has not been sent yet.")}</p>
          <div className="a-quick">{q.sent !== "1" && made.stage === "new" && <form action={sendProposalAction}><input type="hidden" name="id" value={made.id} /><button className="a-btn primary">{L("إرسال للمالك", "Send to the owner")}</button></form>}
            <CopyLink url={planLink(made.id)} label={L("نسخ الرابط", "Copy link")} done={L("تم النسخ", "Copied")} /><a className="a-btn" href={planLink(made.id)} target="_blank" rel="noreferrer">{L("ما يراه المالك", "What the owner sees")}</a>
            <Link className="a-btn" href={`/admin/plans/orders/${made.id}`}>{L("فتح الطلب", "Open the order")}</Link></div></section>
      )}
      {(!sale || !rent) && <p className="a-alert">{L("لا يستطيع المالك القبول والدفع حتى تكون الاتفاقية سارية.", "The owner cannot accept and pay until the agreement is in force.")} <Link href="/admin/plans/packages?tab=terms">{t.tabs.terms}</Link></p>}
      {!owners.length ? <section className="a-panel"><Empty icon="building">{L("أضف عقارا أو طلب مالك أولا.", "Add a property or an owner's request first.")}</Empty></section>
        : !plans.length ? <section className="a-panel"><Empty icon="grid">{L("كل الباقات مخفية عن العملاء.", "Every package is hidden from customers.")} <Link href="/admin/plans/packages">{t.tabs.plans}</Link></Empty></section>
        : <ProposalForm action={proposalAction} lang={lang} owners={owners} plans={plans} start={owners.find((o) => o.value === q.about)?.value ?? owners[0].value} days={[...PLAN_DAYS]} first={PLAN_KEYS.find((k) => plans.some((p) => p.key === k))!} />}
      <details className="a-panel" open={sent.length > 0 && !!q.made}><summary><h2>{L("العروض السابقة", "Earlier proposals")} <span className="a-count">{sent.length}</span></h2></summary>
        {!sent.length ? <p className="a-muted">{L("لا توجد عروض بعد.", "No proposals yet.")}</p> : (
          <table className="a-table"><thead><tr><th>{L("العرض", "Proposal")}</th><th>{t.customer}</th><th>{t.plan}</th><th>{t.total}</th><th>{L("الحالة", "Status")}</th><th /></tr></thead><tbody>{sent.map(({ o, name }) => { const [tone, label] = state(o); return (
            <tr key={o.id}><td data-label={L("العرض", "Proposal")}><Link className="a-row-link" href={`/admin/plans/orders/${o.id}`}><bdi>{o.number}</bdi></Link></td><td data-label={t.customer}><bdi>{name}</bdi></td>
              <td data-label={t.plan}>{[plans.find((x) => x.key === o.planKey)?.[lang].name ?? o.planKey, t[o.purpose], o.days].join(" · ")}</td><td data-label={t.total}>{money(o.total, lang)}</td><td data-label={L("الحالة", "Status")}><span className={`a-state ${tone}`}>{label}</span></td>
              <td>{o.stage === "new" && !offerEnded(o) && <CopyLink small url={planLink(o.id)} label={L("نسخ الرابط", "Copy link")} done={L("تم النسخ", "Copied")} />}</td></tr>); })}</tbody></table>)}
      </details>
    </>
  );
}
