// Small pieces shared by the admin screens (customer admin design, 2026-12-23).
import Link from "next/link";
import type { ReactNode } from "react";

import type { AdminLang } from "./i18n";
import { type AdminIcon, Ic } from "./icons";

/** Text of one screen, written where it is used: L("عربي", "English"). */
export const pick = (lang: AdminLang) => (ar: string, en: string) => (lang === "ar" ? ar : en);

export const Avatar = ({ name, lg }: { name: string; lg?: boolean }) => <span className={`a-av${lg ? " lg" : ""}`} aria-hidden="true">{[...name.trim()][0]?.toUpperCase() ?? "?"}</span>;
export const Back = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link className="a-back" href={href}><Ic name="back" size={14} className="a-flip" /> {children}</Link>
);
export const More = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link className="a-link a-more-link" href={href}>{children} <Ic name="arrow" size={14} className="a-flip" /></Link>
);
export const Empty = ({ icon, children }: { icon: AdminIcon; children: ReactNode }) => <div className="a-empty"><Ic name={icon} size={24} /><span>{children}</span></div>;

export function Head({ title, sub, back, children }: { title: ReactNode; sub?: ReactNode; back?: ReactNode; children?: ReactNode }) {
  return (
    <>
      {back && <p>{back}</p>}
      <header className="a-head a-request-head">
        <div><h1>{title}</h1>{sub && <p className="a-muted">{sub}</p>}</div>
        {children && <div className="a-quick">{children}</div>}
      </header>
    </>
  );
}

export type Stat = { label: string; value: ReactNode; href?: string; tone?: "alert" | "danger" };
export const Stats = ({ items }: { items: Stat[] }) => (
  <div className="a-cards">
    {items.map((s) => {
      const body = <><strong>{s.value}</strong><span>{s.label}</span></>;
      const cls = `a-card${s.tone ? ` ${s.tone}` : ""}`;
      return s.href ? <Link key={s.label} className={cls} href={s.href}>{body}</Link> : <div key={s.label} className={cls}>{body}</div>;
    })}
  </div>
);
