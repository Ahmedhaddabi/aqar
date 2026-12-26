"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { logout, setLanguage } from "@/app/admin/actions";

import type { AdminDict, AdminLang } from "./i18n";
import { type AdminIcon, Ic } from "./icons";

export type NavItem = { href: string; label: string; icon: AdminIcon; count?: number };
/** The first group has no label and is always open; the others fold. */
export type NavGroup = { label: string; items: NavItem[] };

const isActive = (href: string, pathname: string) => (href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`));
// Detail pages without a menu item of their own belong to one of these.
const PARENT: [string, string][] = [["/admin/site/areas", "/admin/listings"], ["/admin/projects", "/admin/listings"], ["/admin/properties", "/admin/listings"], ["/admin/plans/orders", "/admin/plans"],
  ["/admin/invoice-design", "/admin/invoices"]];
const OPEN_KEY = "aq-admin-groups";

/** Side menu with folding groups, top bar (where you are, search, New, language, notifications), and the phone's tab bar. */
export function Nav({ groups, news, account, unread, t, lang, userName, roleLabel }: {
  groups: NavGroup[]; news: NavItem[]; account: NavItem; unread: number; t: AdminDict["nav"]; lang: AdminLang; userName: string; roleLabel: string;
}) {
  const pathname = usePathname() || "/admin";
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [find, setFind] = useState(false);
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const newMenu = useRef<HTMLDetailsElement>(null);
  const all = groups.flatMap((g) => g.items.map((i) => ({ g, i })));
  const path = PARENT.find(([p]) => pathname.startsWith(p))?.[1] ?? pathname;
  const best = all.filter(({ i }) => isActive(i.href, path)).sort((a, b) => b.i.href.length - a.i.href.length)[0];
  const title = best?.i.label ?? (isActive(account.href, pathname) ? account.label : pathname === "/admin/apps" ? t.allApps : pathname === "/admin/notifications" ? t.notifications : pathname === "/admin/search" ? t.search : "");

  useEffect(() => { setOpen(false); setSheet(false); setFind(false); if (newMenu.current) newMenu.current.open = false; }, [pathname]);
  useEffect(() => {
    try { setUnfolded(JSON.parse(localStorage.getItem(OPEN_KEY) || "[]")); } catch { /* private mode */ }
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setFind(true); }
      if (e.key === "Escape") { setOpen(false); setSheet(false); setFind(false); if (newMenu.current) newMenu.current.open = false; }
    };
    const onClick = (e: MouseEvent) => { if (newMenu.current?.open && !newMenu.current.contains(e.target as Node)) newMenu.current.open = false; };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("click", onClick); };
  }, []);
  const remember = (label: string, on: boolean) => setUnfolded((old) => {
    const next = on ? [...new Set([...old, label])] : old.filter((x) => x !== label);
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* private mode: this page only */ }
    return next;
  });

  const link = (item: NavItem) => (
    <Link key={item.href} className="a-nav" href={item.href} aria-current={best?.i.href === item.href ? "page" : undefined}>
      <Ic name={item.icon} size={17} /><span>{item.label}</span>{!!item.count && <span className="a-cnt">{item.count > 99 ? "99+" : item.count}</span>}
    </Link>
  );
  const tab = (href: string) => all.find(({ i }) => i.href === href)?.i;
  const tabs = ["/admin", "/admin/requests", "/admin/customers", "/admin/erp", "/admin/hr"].map(tab).filter((x): x is NavItem => !!x).slice(0, 3);
  const tabLink = (i: NavItem) => (
    <Link key={i.href} href={i.href} aria-current={best?.i.href === i.href ? "page" : undefined}><Ic name={i.icon} size={22} />
      {!!i.count && <span className="a-badge">{i.count > 99 ? "99+" : i.count}</span>}<span>{i.label}</span></Link>
  );
  return (
    <>
      <aside className={open ? "a-side open" : "a-side"} aria-label={t.menu}>
        <Link href={all[0]?.i.href ?? "/admin/account"} className="a-brand-row"><span className="a-mark">360</span><b>{lang === "ar" ? "عقار" : "AQAR"}</b></Link>
        <nav className="a-menu" aria-label={t.menu}>
          {groups.map((g) => (g.label
            ? (
              <details className="a-navgrp" key={g.label} open={g === best?.g || unfolded.includes(g.label)} onToggle={(e) => { if (g !== best?.g) remember(g.label, e.currentTarget.open); }}>
                <summary>{g.label}</summary>{g.items.map(link)}
              </details>)
            : <div className="a-navgrp" key="top">{g.items.map(link)}</div>))}
        </nav>
        <div className="a-railfoot">
          <Link href={account.href} className="a-me"><span className="a-av">{userName.trim().charAt(0).toUpperCase()}</span>
            <span className="a-grow"><b>{userName}</b><small>{roleLabel}</small></span></Link>
          <form action={logout}><button className="a-iconbtn" aria-label={t.signOut} title={t.signOut}><Ic name="out" size={17} className="a-flip" /></button></form>
        </div>
      </aside>
      {open && <div className="a-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <header className="a-topbar">
        <div className="a-crumbs">
          {best?.g.label && <><span className="a-parent">{best.g.label}</span><span className="a-sep"><Ic name="chevr" size={14} className="a-flip" /></span></>}
          <b>{title}</b>
        </div>
        <button type="button" className="a-kbar" onClick={() => setFind(true)} aria-label={t.search}><Ic name="search" size={16} /><span>{t.search}</span><kbd>Ctrl K</kbd></button>
        {news.length > 0 && (
          <details className="a-newmenu" ref={newMenu}><summary className="a-btn primary"><Ic name="plus" size={16} />{t.newShort}</summary>
            <div className="a-pop">{news.map((n) => <Link key={n.href} href={n.href}><Ic name={n.icon} size={16} />{n.label}</Link>)}</div></details>
        )}
        <form action={setLanguage}>
          <input type="hidden" name="lang" value={lang === "ar" ? "en" : "ar"} />
          <input type="hidden" name="path" value={pathname} />
          <button className="a-langbtn" aria-label={t.language} title={t.language}>{t.langShort}</button>
        </form>
        <a className="a-iconbtn a-hide-sm" href={`/${lang}`} target="_blank" rel="noreferrer" aria-label={t.website} title={t.website}><Ic name="ext" /></a>
        <Link className="a-iconbtn" href="/admin/notifications" aria-label={t.notifications} title={t.notifications}>
          <Ic name="bell" />{unread > 0 && <span className="a-dot">{unread > 99 ? "99+" : unread}</span>}
        </Link>
      </header>
      <nav className="a-tabbar a-noprint" aria-label={t.menu}>
        {tabs.slice(0, 2).map(tabLink)}
        {news.length > 0 && <button type="button" onClick={() => setSheet(true)}><span className="c"><Ic name="plus" size={20} /></span><span>{t.newShort}</span></button>}
        {tabs.slice(2).map(tabLink)}
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open}><Ic name="menu" size={22} /><span>{t.menu}</span></button>
      </nav>
      {sheet && (
        <div className="a-sheet" onClick={() => setSheet(false)}>
          <div role="dialog" aria-label={t.newShort}><div className="a-grab" />{news.map((n) => <Link key={n.href} href={n.href}><Ic name={n.icon} size={20} />{n.label}</Link>)}</div>
        </div>
      )}
      {find && <Find pages={[...all.map(({ g, i }) => ({ ...i, group: g.label })), { ...account, group: "" }]} t={t} close={() => setFind(false)} />}
    </>
  );
}

/** Ctrl K: go to a page, or search customers, requests and properties. */
function Find({ pages, t, close }: { pages: (NavItem & { group: string })[]; t: AdminDict["nav"]; close: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const term = q.trim().toLowerCase();
  const list = [...(term ? [{ href: `/admin/search?q=${encodeURIComponent(q.trim())}`, label: `${t.findAll} “${q.trim()}”`, icon: "search" as AdminIcon, group: "" }] : []),
    ...pages.filter((p) => !term || `${p.label} ${p.group}`.toLowerCase().includes(term))];
  // A page whose name matches is the likelier wish than a full search; otherwise Enter searches everything.
  const sel = Math.min(at, list.length - 1);
  const go = (href: string) => { close(); router.push(href); };
  return (
    <div className="a-cmdk" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="a-cmdbox" role="dialog" aria-label={t.search}>
        <form onSubmit={(e) => { e.preventDefault(); if (list[sel]) go(list[sel].href); }}>
          <Ic name="search" /><input autoFocus value={q} placeholder={t.jump} aria-label={t.search} dir="auto" onChange={(e) => { setQ(e.target.value); setAt(0); }}
            onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min(sel + 1, list.length - 1)); } if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(sel - 1, 0)); } }} /><kbd>Esc</kbd>
        </form>
        <div className="a-cmdlist">{list.map((p, i) => (
          <Link key={p.href} href={p.href} className={i === sel ? "sel" : undefined} onClick={close}><Ic name={p.icon} size={16} /><span dir="auto">{p.label}</span><small>{p.group}</small></Link>))}</div>
      </div>
    </div>
  );
}
