import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { home, PageHead } from "@/components/PageHead";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale, type Locale } from "@/lib/config";
import { getAgreement, getPolicy } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ lang: string; policy: string }> };

async function load(params: Props["params"]) {
  const { lang, policy } = await params;
  if (!isLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const name = dict.legalNames[policy];
  if (!name) notFound();
  // Terms and Privacy in the footer both list the marketing agreements in force, for sale and for rent.
  const agreements = policy !== "terms" && policy !== "privacy" ? [] : (await Promise.all((["sale", "rent"] as const).map(async (purpose) => {
    const a = await getAgreement(purpose);
    return a ? [{ purpose, ...a }] : [];
  }))).flat();
  return { lang: lang as Locale, policy, name, dict, agreements, data: await getPolicy(lang, policy) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, policy, name, agreements, data } = await load(params);
  // Unapproved policies are placeholders: keep them out of search results until legal approval.
  return pageMetadata(lang, `/legal/${policy}`, name, name, { noindex: !data?.available && !(policy === "terms" && agreements.length) });
}

export default async function LegalPage({ params }: Props) {
  const { lang, policy, name, dict, agreements, data } = await load(params);
  const t = dict.pages.legal;
  const labels = lang === "ar" ? { sale: "اتفاقية تسويق عقار للبيع", rent: "اتفاقية تسويق عقار للإيجار" } : { sale: "Marketing agreement: property for sale", rent: "Marketing agreement: property for rent" };
  return (
    <>
      <PageHead lang={lang} title={name} crumbs={[home(lang, dict.nav.home), { name, path: `/${lang}/legal/${policy}` }]} />
      <section className="container section article">
        {data?.available ? (
          <>
            <p className="muted">{t.version}: {data.version} · {t.effective}: {data.effective_from?.slice(0, 10)}</p>
            <div className="prose" dangerouslySetInnerHTML={{ __html: data.body || "" }} />
          </>
        ) : (policy !== "terms" || !agreements.length) && <p className="notice warn">{t.notAvailable}</p>}
        {agreements.length > 0 && (
          <div style={{ display: "grid", gap: 14, marginTop: 24 }}>
            {policy !== "terms" && <h2 style={{ fontSize: "1.3rem" }}>{dict.legalNames.terms}</h2>}
            {agreements.map((a) => (
              <Link key={a.purpose} href={`/${lang}/market-my-property/agreement/${a.purpose}`}
                style={{ display: "flex", alignItems: "center", gap: 16, padding: "20px 22px", border: "1px solid var(--line)", borderRadius: 18, textDecoration: "none", color: "inherit" }}>
                <svg width="30" height="36" viewBox="0 0 30 36" fill="none" stroke="var(--blue)" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
                  <path d="M2 2h17l9 9v23H2zM19 2v9h9M8 18h14M8 24h14" /></svg>
                <span style={{ flex: 1 }}>
                  <strong style={{ display: "block", fontSize: "1.1rem" }}>{labels[a.purpose]}</strong>
                  <span className="muted small">{lang === "ar" ? `الإصدار ${a.version} · اضغط للقراءة أو التنزيل` : `In Arabic · Version ${a.version} · Tap to read or download`}</span>
                </span>
                <span aria-hidden="true" style={{ color: "var(--blue)", fontSize: "1.4rem" }}>{lang === "ar" ? "‹" : "›"}</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
