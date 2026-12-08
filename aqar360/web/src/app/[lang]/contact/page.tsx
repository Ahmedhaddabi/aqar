import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/Icon";
import { home, PageHead } from "@/components/PageHead";
import { TrackedLink } from "@/components/TrackedLink";
import { getDictionary } from "@/i18n/dictionaries";
import { getContact, getJobs } from "@/lib/content";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/contact";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const t = getDictionary(lang).pages.contact;
  return pageMetadata(lang, PATH, t.title, t.description);
}

/** Contact (client feedback 2026-12-08): call, WhatsApp and email live here only, with careers below. */
export default async function ContactPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const t = dict.pages.contact;
  const [contact, jobs] = await Promise.all([getContact(), getJobs(lang)]);
  const any = contact.phone || contact.whatsapp || contact.email;
  return (
    <>
      <PageHead lang={lang} title={t.title} summary={dict.site.contact.summary} compact
        crumbs={[home(lang, dict.nav.home), { name: t.title, path: `/${lang}${PATH}` }]} />
      <section className="container section">
        {!any && <p className="notice">{t.notYet}</p>}
        <div className="ccards">
          {contact.whatsapp && (
            <TrackedLink className="ccard" href={`https://wa.me/${contact.whatsapp}`} event="whatsapp_click">
              <span className="tic"><Icon name="whatsapp" /></span><span className="tl">{t.whatsapp}</span><span className="tv" dir="ltr">+{contact.whatsapp}</span>
            </TrackedLink>
          )}
          {contact.phone && (
            <TrackedLink className="ccard" href={`tel:${contact.phone.replace(/\s/g, "")}`} event="call_click">
              <span className="tic"><Icon name="phone" /></span><span className="tl">{t.phone}</span><span className="tv" dir="ltr">{contact.phone}</span>
            </TrackedLink>
          )}
          {contact.email && (
            <a className="ccard" href={`mailto:${contact.email}`}>
              <span className="tic"><Icon name="mail" /></span><span className="tl">{t.email}</span><span className="tv" dir="ltr">{contact.email}</span>
            </a>
          )}
        </div>
      </section>
      <section className="container section" id="careers">
        <h2>{dict.site.contact.careersTitle}</h2>
        <p className="muted">{jobs.length ? dict.pages.careers.summary : dict.pages.careers.none}</p>
        {jobs.length > 0 && (
          <ul className="joblist">{jobs.map((j) => <li key={j.name}><strong>{j.job_title}</strong>{j.location && <span className="muted"> · {j.location}</span>}</li>)}</ul>
        )}
        <Link className="btn secondary" href={`/${lang}/careers`}>{jobs.length ? dict.pages.careers.apply : dict.nav.careers}</Link>
      </section>
    </>
  );
}
