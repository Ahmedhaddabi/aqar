import type { ReactNode } from "react";

import type { Locale } from "@/lib/config";
import { breadcrumbLd } from "@/lib/seo";

import { JsonLd } from "./JsonLd";

/** Page title (one H1) and its short summary, centred and large like the approved design. Breadcrumbs stay in the
 *  structured data for search engines; the top menu already shows where you are. */
export function PageHead({ title, summary, crumbs, children }: {
  lang?: Locale; title: string; summary?: string; crumbs: { name: string; path: string }[]; compact?: boolean; children?: ReactNode;
}) {
  return (
    <div className="wrap">
      <div className="ph">
        <h1>{title}</h1>
        {summary && <p>{summary}</p>}
        {children}
        <JsonLd data={breadcrumbLd(crumbs)} />
      </div>
    </div>
  );
}

export const home = (lang: Locale, label: string) => ({ name: label, path: `/${lang}` });
