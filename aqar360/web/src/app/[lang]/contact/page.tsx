import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/Icon";
import { home, PageHead } from "@/components/PageHead";
import { WaLogo } from "@/components/site/art";
import { TrackedLink } from "@/components/TrackedLink";
import { getDictionary } from "@/i18n/dictionaries";
import { getContact, getJobs } from "@/lib/content";
import { formatters, showPhone } from "@/lib/format";
import { type LangParams, langOf } from "@/lib/params";
import { pageMetadata } from "@/lib/seo";

const PATH = "/contact";

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const lang = await langOf(params);
  const t = getDictionary(lang).pages.contact;
  return pageMetadata(lang, PATH, t.title, t.description);
}

/** Contact (approved design): WhatsApp, call and email tiles (from Admin → Settings), then careers. */
export default async function ContactPage({ params }: LangParams) {
  const lang = await langOf(params);
  const dict = getDictionary(lang);
  const t = dict.pages.contact;
  const u = dict.ui;
  const [contact, jobs] = await Promise.all([getContact(), getJobs(lang)]);
  const any = contact.phone || contact.whatsapp || contact.email;
  const waShown = contact.whatsapp.startsWith("968") ? `+968 ${contact.whatsapp.slice(3, 7)} ${contact.whatsapp.slice(7)}` : `+${contact.whatsapp}`;
  return (
    <>
      <PageHead lang={lang} title={u.contactTitle} summary={u.contactSummary}
        crumbs={[home(lang, dict.nav.home), { name: t.title, path: `/${lang}${PATH}` }]} />
      <div className="wrap">
        {!any && <p className="notice" style={{ textAlign: "center" }}>{t.notYet}</p>}
        <div className="tiles">
          {contact.whatsapp && (
            <TrackedLink href={`https://wa.me/${contact.whatsapp}`} event="whatsapp_click">
              <div className="ic"><WaLogo /></div><h3>{t.whatsapp}</h3><p dir="ltr">{waShown}</p>
            </TrackedLink>
          )}
          {contact.phone && (
            <TrackedLink href={`tel:${contact.phone.replace(/\s/g, "")}`} event="call_click">
              <div className="ic"><Icon name="phone" size={22} /></div><h3>{u.call}</h3><p dir="ltr">{showPhone(contact.phone)}</p>
            </TrackedLink>
          )}
          {contact.email && (
            <a href={`mailto:${contact.email}`}>
              <div className="ic"><Icon name="mail" size={22} /></div><h3>{t.email}</h3><p dir="ltr">{contact.email}</p>
            </a>
          )}
        </div>
        <div className="cta">
          <h2>{u.careersTitle}</h2>
          <p>{jobs.length ? formatters(lang).count(u.careersSome, jobs.length) : u.careersNone}</p>
          <div className="pkacts">
            {jobs.length > 0 && <Link className="btn" href={`/${lang}/careers`}>{u.seeJobs}</Link>}
            <Link className="btn ghost" href={`/${lang}/partners-suppliers`}>{u.joinNetwork}</Link>
          </div>
        </div>
      </div>
    </>
  );
}
