import Link from "next/link";

import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";

import { Icon } from "./Icon";
import { AqarLogo } from "./site/art";

export type SiteContact = { phone: string; whatsapp: string; email: string; instagram: string; facebook: string; threads: string };

/** Footer (approved design): about, join as a supplier or technician, privacy, terms and contact.
 *  Phone numbers stay on the contact page only. */
export function Footer({ lang, dict, contact }: { lang: Locale; dict: Dictionary; brand?: Record<Locale, string>; contact: SiteContact }) {
  const f = dict.site.footer;
  const links: [string, string][] = [
    ["/about", f.about], ["/partners-suppliers", f.partners], ["/legal/privacy", f.privacy], ["/legal/terms", f.terms], ["/contact", f.contact],
  ];
  const social = [
    [contact.instagram, "Instagram", "instagram"], [contact.facebook, "Facebook", "facebook"], [contact.threads, "Threads", "threads"],
  ] as const;
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="top">
          <Link className="logo" href={`/${lang}`} aria-label={dict.ui.home}><AqarLogo /></Link>
          <nav aria-label={dict.footer.legal}>
            {links.map(([path, label]) => <Link key={path} href={`/${lang}${path}`}>{label}</Link>)}
          </nav>
          {social.filter(([href]) => href).map(([href, label, icon]) => (
            <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label}><Icon name={icon} size={16} /></a>
          ))}
        </div>
        <p>{lang === "ar" ? `حقوق النشر © ${new Date().getFullYear()} عقار – AQAR جميع الحقوق محفوظة` : `Copyright © ${new Date().getFullYear()} AQAR. All rights reserved.`}</p>
      </div>
    </footer>
  );
}
