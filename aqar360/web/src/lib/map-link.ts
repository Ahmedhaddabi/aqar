// A Google Maps link as people share it (short from the phone, maps.app.goo.gl/…, or the full address) → the point it shows. Only Google's own map
// addresses are opened, nothing about the person who sent it goes along, and a point outside Oman is never taken.
import { coordsFromLink } from "./text";

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

const SHORT = /^(maps\.app\.goo\.gl|goo\.gl|g\.co)$/i, MAPS = /^((www|maps|consent)\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$/i;
const isMaps = (u: URL) => u.protocol === "https:" && !u.username && !u.port
  && (/^maps\.app\.goo\.gl$/i.test(u.hostname) || (SHORT.test(u.hostname) && /^\/(maps|kgs)\//i.test(u.pathname)) || (MAPS.test(u.hostname) && (/^(maps|consent)\./i.test(u.hostname) || /^\/maps/i.test(u.pathname))));
const parse = (raw: string) => { try { return new URL(raw.replace(/^http:/i, "https:")); } catch { return null; } };

/** The Google Maps links in a text. */
export const mapLinksIn = (text: string) => [...text.matchAll(/https?:\/\/[^\s<>"'،]+/gi)].map((m) => m[0].replace(/[).,!؟?]+$/, "")).filter((l) => { const u = parse(l); return !!u && isMaps(u); });

/** Oman, with Musandam and the islands. */
export const inOman = ([lat, lng]: [number, number]) => lat >= 16.5 && lat <= 26.6 && lng >= 51.9 && lng <= 60;

/** The place's own point in a map page: its pin, not where the view is centred. */
function pointInPage(html: string): [number, number] | null {
  const text = html.replace(/\\u003d/gi, "=").replace(/\\u0026|&amp;/gi, "&");
  for (const re of [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /[?&;](?:center|markers|ll|q|daddr)=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/i, /\[null,null,(-?\d{1,2}\.\d{4,}),(-?\d{1,3}\.\d{4,})\]/]) {
    for (const m of text.matchAll(new RegExp(re.source, `${re.flags}g`))) { const at: [number, number] = [Number(m[1]), Number(m[2])]; if (inOman(at)) return at; }
  }
  // A place shared by its name (a villa, a shop) has no numbers in its address: the page opens on it, written east first.
  for (const re of [/APP_INITIALIZATION_STATE\s*=\s*\[\[\[-?[\d.]+,(-?\d+\.\d+),(-?\d+\.\d+)\]/, /!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/]) {
    for (const m of text.matchAll(new RegExp(re.source, "g"))) { const at: [number, number] = [Number(m[2]), Number(m[1])]; if (inOman(at)) return at; }
  }
  // Google's small map for other websites writes only where it looks from: [height in metres, east, north]. Close above one street that is the place;
  // from high up it is a whole town, which is no answer.
  for (const m of text.matchAll(/\[(\d+(?:\.\d+)?),\s*(-?\d+\.\d+),\s*(-?\d+\.\d+)\]/g)) { const at: [number, number] = [Number(m[3]), Number(m[2])]; if (Number(m[1]) <= 5_000 && inOman(at)) return at; }
  return null;
}

/** "HC4X+9R Muscat": the short code Google writes in the address of a place without a street number. It says where the place is, to a few metres. */
export function pointOfCode(text: string): [number, number] | null {
  const A = "23456789CFGHJMPQRVWX", m = /(?<![A-Z\d])([23456789CFGHJMPQRVWX]{4}(?:[23456789CFGHJMPQRVWX]{4})?)\+([23456789CFGHJMPQRVWX]{2,3})(?![A-Z\d])/.exec(text);
  if (!m) return null;
  const d = [...`${m[1]}${m[2].slice(0, 2)}`].map((c) => A.indexOf(c)), short = m[1].length === 4, p = short ? d : d.slice(4);
  const part = (i: number) => p[i] * 0.05 + p[i + 2] * 0.0025 + p[i + 4] * 0.000125 + 0.0000625;
  if (!short) return [d[0] * 20 + d[2] - 90 + part(0), d[1] * 20 + d[3] - 180 + part(1)];
  // (The short one leaves out the degree: the nearest to Muscat.)
  const near = (at: number, frac: number) => [-1, 0, 1].map((k) => Math.floor(at) + k + frac).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
  return [near(23.59, part(0)), near(58.41, part(1))];
}

/** The same place as Google's small map for other websites: a light page that always holds the place's point. */
function smallMap(at: URL): string[] {
  const q = at.searchParams.get("q") ?? at.searchParams.get("query") ?? /\/place\/([^/@]+)/.exec(at.pathname)?.[1];
  const ftid = at.searchParams.get("ftid") ?? /!1s(0x[0-9a-f]+(?::|%3A)0x[0-9a-f]+)/i.exec(at.href)?.[1], cid = at.searchParams.get("cid");
  if (!q && !ftid && !cid) return [];
  const to = new URL("https://www.google.com/maps?output=embed");
  if (q) { try { to.searchParams.set("q", decodeURIComponent(q.replace(/\+/g, " "))); } catch { to.searchParams.set("q", q); } }
  if (ftid) to.searchParams.set("ftid", ftid.replace(/%3A/i, ":"));
  if (cid) to.searchParams.set("cid", cid);
  // (And its page by Google's own number of the place, the second half of that id.)
  const no = cid ?? /:(0x[0-9a-f]+)$/i.exec(ftid?.replace(/%3A/i, ":") ?? "")?.[1];
  return [to.href, ...(no ? [`https://www.google.com/maps?cid=${BigInt(no)}`] : [])];
}

export type MapPoint = { point: [number, number] } | { error: "not_maps" | "not_found" | "outside_oman" | "no_answer" };

export async function pointFromMapLink(link: string, doFetch: Fetcher = fetch, /** each address opened, to see why a link gives no point */ trace?: string[]): Promise<MapPoint> {
  let at = parse(link);
  if (!at || !isMaps(at)) return { error: "not_maps" };
  let outside = false, more: string[] | null = null;
  const read = (u: string) => { const p = coordsFromLink(u) ?? coordsFromLink(decodeURIComponent(u.replace(/%(?![0-9a-f]{2})/gi, "%25"))) ?? pointOfCode(decodeURIComponent(u.replace(/\+/g, " ").replace(/%(?![0-9a-f]{2})/gi, "%25"))); if (p && !inOman(p)) outside = true; return p && inOman(p) ? p : null; };
  try {
    for (let hop = 0; hop < 9; hop++) {
      const here = read(at.href);
      if (here) return { point: here };
      const res = await doFetch(at.href, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(6_000), headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Accept-Language": "en" } });
      const next = res.headers.get("location");
      trace?.push(`${res.status} ${at.href}`);
      if (res.status >= 300 && res.status < 400 && next) {
        // (Google's "before you continue" page holds the real address inside it.)
        const to = parse(new URL(next, at).href), real = to && /^consent\./i.test(to.hostname) ? parse(to.searchParams.get("continue") ?? "") : to;
        if (!real || !isMaps(real)) return { error: "not_maps" };
        at = real;
        continue;
      }
      const page = res.ok ? (await res.text()).slice(0, 3_000_000) : "", found = pointInPage(page);
      trace?.push(`  page ${page.length}: ${/<title>([^<]*)/i.exec(page)?.[1] ?? ""} | ${[...new Set(page.match(/-?\d{2}\.\d{4,}/g) ?? [])].slice(0, 8).join(" ")}${page.length < 20_000 ? ` | ${/initEmbed\([\s\S]{0,300}/.exec(page)?.[0] ?? ""}` : ""}`);
      if (!found) { more ??= smallMap(at); const small = more.shift(); if (small) { at = new URL(small); continue; } }
      return found ? { point: found } : { error: outside ? "outside_oman" : "not_found" };
    }
  } catch { return { error: "no_answer" }; }
  return { error: outside ? "outside_oman" : "not_found" };
}
