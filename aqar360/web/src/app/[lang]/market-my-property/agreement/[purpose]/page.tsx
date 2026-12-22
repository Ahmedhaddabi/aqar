import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PrintPage } from "@/components/PrintPage";
import { home, PageHead } from "@/components/PageHead";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale } from "@/lib/config";
import { getAgreement } from "@/lib/content";

export const metadata: Metadata = { robots: { index: false } };

/** The marketing agreement in force for sale or rent. A draft is never shown: the page then does not exist. */
export default async function AgreementPage({ params }: { params: Promise<{ lang: string; purpose: string }> }) {
  const { lang, purpose } = await params;
  if (!isLocale(lang) || (purpose !== "sale" && purpose !== "rent")) notFound();
  const terms = await getAgreement(purpose);
  if (!terms) notFound();
  const dict = getDictionary(lang);
  return (
    <>
      <PageHead lang={lang} title={terms.title} summary={`${lang === "ar" ? "نسخة" : "Version"} ${terms.version}`}
        crumbs={[home(lang, dict.nav.home), { name: dict.site.nav.market, path: `/${lang}/market-my-property` }, { name: terms.title, path: `/${lang}/market-my-property/agreement/${purpose}` }]} />
      <section className="sec"><div className="wrap" style={{ maxWidth: 780 }}>
        <p className="noprint" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 20 }}>
          <Link className="btn" href={`/${lang}/market-my-property`}>{lang === "ar" ? "العودة إلى الطلب" : "Back to the order"}</Link>
          <PrintPage label={lang === "ar" ? "تنزيل الاتفاقية كاملة" : "Download the full agreement"} /></p>
        <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.9 }} dir="auto">{terms.body}</div></div></section>
    </>
  );
}
