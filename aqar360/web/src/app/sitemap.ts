import type { MetadataRoute } from "next";

import { features, locales, siteUrl } from "@/lib/config";
import { getSitemapEntries } from "@/lib/content";

// Public, indexable pages only; private pages (my-request) and unapproved policies are excluded (§15.4).
const STATIC = ["", "/find-me-a-property", "/market-my-property", "/map", "/projects", "/careers", "/partners-suppliers", "/about",
  "/contact", "/calculators", ...(features.consulting ? ["/consulting"] : []), ...(features.marketProject ? ["/market-my-project"] : []),
  ...(features.guides ? ["/areas", "/insights"] : [])];

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entry = (path: string, lastModified?: string) => ({
    url: `${siteUrl}/ar${path}`,
    lastModified: lastModified ? new Date(lastModified) : undefined,
    alternates: { languages: Object.fromEntries(locales.map((l) => [l, `${siteUrl}/${l}${path}`])) },
  });
  const content = (await getSitemapEntries()).filter((p) => features.guides || !["areas", "insights"].includes(p.section)).map((p) => entry(`/${p.section}/${p.slug}`, p.modified));
  return [...STATIC.map((path) => entry(path)), ...content];
}
