import Link from "next/link";

import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";

import { Icon } from "./Icon";

export type SiteContact = { phone: string; whatsapp: string; email: string; instagram: string; facebook: string; threads: string };

/** Footer (client feedback 2026-12-08): about, join as a supplier or technician, privacy, terms and contact.
 *  Phone numbers stay on the contact page only. */
export function Footer({ lang, dict, brand, contact }: { lang: Locale; dict: Dictionary; brand: Record<Locale, string>; contact: SiteContact }) {
  const f = dict.site.footer;
  const links: [string, string][] = [
    ["/about", f.about], ["/partners-suppliers", f.partners], ["/legal/privacy", f.privacy], ["/legal/terms", f.terms], ["/contact", f.contact],
  ];
  const social = [
    [contact.instagram, "Instagram", "instagram"], [contact.facebook, "Facebook", "facebook"], [contact.threads, "Threads", "threads"],
  ] as const;
  return (
    <footer className="site-foot">
      <div className="container">
        <div className="fsimple">
          <Link className="logo" href={`/${lang}`} aria-label={brand[lang]}>
            <span className="logo-latin">{brand.en}</span><span className="logo-ar" lang="ar">{brand.ar}</span>
          </Link>
          <nav className="flinks" aria-label={dict.footer.legal}>
            {links.map(([path, label]) => <Link key={path} href={`/${lang}${path}`}>{label}</Link>)}
          </nav>
          <div className="fsoc">
            {social.filter(([href]) => href).map(([href, label, icon]) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label}><Icon name={icon} size={18} /></a>
            ))}
          </div>
        </div>
        <div className="fbottom">
          <span>© {new Date().getFullYear()} {brand[lang]}. {dict.footer.rights}</span>
        </div>
      </div>
    </footer>
  );
}
