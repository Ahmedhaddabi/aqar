"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";

/** Top menu (client feedback 2026-12-08, Apple-style): the logo goes home; five links; the language switch.
 *  On phones the links fold behind a menu button. Customer log in is hidden for now (features.customerAccounts). */
export function Header({ lang, dict, brand }: { lang: Locale; dict: Dictionary; brand: Record<Locale, string> }) {
  const pathname = usePathname() || `/${lang}`;
  const otherLang: Locale = lang === "ar" ? "en" : "ar";
  const switchHref = pathname.replace(/^\/(ar|en)(?=\/|$)/, `/${otherLang}`);
  const n = dict.site.nav;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const items: [string, string][] = [
    ["/find-me-a-property", n.find], ["/market-my-property", n.market], ["/projects", n.projects],
    ["/calculators", n.calculators], ["/contact", n.contact],
  ];

  return (
    <header className="topbar">
      <a className="skip" href="#main">{lang === "ar" ? "انتقل إلى المحتوى" : "Skip to content"}</a>
      <div className="topin">
        <Link className="logo" href={`/${lang}`} aria-label={brand[lang]}>
          <span className="logo-latin">{brand.en}</span><span className="logo-ar" lang="ar">{brand.ar}</span>
        </Link>
        <nav id="top-nav" className={open ? "topnav open" : "topnav"} aria-label={dict.nav.menu}>
          {items.map(([path, label]) => {
            const href = `/${lang}${path}`;
            return <Link key={path} href={href} aria-current={pathname.startsWith(href) ? "page" : undefined}>{label}</Link>;
          })}
          <Link className="lang-switch" href={switchHref} hrefLang={otherLang} lang={otherLang}>{dict.nav.switchLanguage}</Link>
        </nav>
        <button type="button" className="menubtn" aria-expanded={open} aria-controls="top-nav" aria-label={dict.nav.menu} onClick={() => setOpen(!open)}>
          <span /><span />
        </button>
      </div>
    </header>
  );
}
