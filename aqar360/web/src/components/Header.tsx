"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { AqarLogo } from "@/components/site/art";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";

/** Top menu (approved design, Apple-style): the logo goes home; five links; the language switch.
 *  On phones the links fold behind a menu button. Customer log in is hidden for now (features.customerAccounts). */
export function Header({ lang, dict }: { lang: Locale; dict: Dictionary; brand?: Record<Locale, string> }) {
  const pathname = usePathname() || `/${lang}`;
  const otherLang: Locale = lang === "ar" ? "en" : "ar";
  const switchHref = pathname.replace(/^\/(ar|en)(?=\/|$)/, `/${otherLang}`);
  const n = dict.site.nav;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const items: [string, string][] = [
    ["/find-me-a-property", n.find], ["/market-my-property", n.market], // projects hidden for now (final design 2026-12-12)
    ["/calculators", n.calculators], ["/contact", n.contact],
  ];
  const current = (href: string) => pathname.startsWith(href)
    || (href.endsWith("/find-me-a-property") && pathname.startsWith(`/${lang}/properties`));

  return (
    <header className="gnav">
      <a className="skip" href="#main">{lang === "ar" ? "انتقل إلى المحتوى" : "Skip to content"}</a>
      <div className="wrap">
        <Link className="logo" href={`/${lang}`} aria-label={dict.ui.home}><AqarLogo /></Link>
        <button type="button" className="burger" aria-expanded={open} aria-controls="top-nav" aria-label={dict.ui.menu}
          onClick={() => setOpen(!open)}><i /></button>
        <nav id="top-nav" className={open ? "links open" : "links"} aria-label={dict.ui.menu}>
          {items.map(([path, label]) => {
            const href = `/${lang}${path}`;
            return <Link key={path} href={href} aria-current={current(href) ? "page" : undefined}>{label}</Link>;
          })}
          <Link className="lang" href={switchHref} hrefLang={otherLang} lang={otherLang}>{dict.nav.switchLanguage}</Link>
        </nav>
      </div>
    </header>
  );
}
