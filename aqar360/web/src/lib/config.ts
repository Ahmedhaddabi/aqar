export const locales = ["ar", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "ar";

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

// On Vercel without NEXT_PUBLIC_SITE_URL, the production address (WhatsApp photo links and listing links must be public).
export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
export const gtmId = process.env.NEXT_PUBLIC_GTM_ID || "";
// Vector map style (MapLibre). OpenFreeMap needs no key; a production provider (e.g. MapTiler) is a customer input.
export const mapStyleUrl = process.env.NEXT_PUBLIC_MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/positron";
export const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

// Customer-provided contact details; empty values hide the related links (customer_inputs.md).
export const contact = {
  phone: process.env.NEXT_PUBLIC_CONTACT_PHONE || "",
  whatsapp: (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "").replace(/[^\d]/g, ""),
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "",
  instagram: "", facebook: "", threads: "", // set in Admin → Settings → Website
};

export const companyName: Record<Locale, string> = {
  ar: process.env.NEXT_PUBLIC_COMPANY_NAME_AR || "عقار",
  en: process.env.NEXT_PUBLIC_COMPANY_NAME_EN || "AQAR",
};

/** Parts of the website the client asked to hide for now (feedback 2026-12-08). The pages and their data stay in the code
 *  and the admin; set NEXT_PUBLIC_SHOW_<NAME>=1 to bring one back. */
const on = (name: string) => process.env[`NEXT_PUBLIC_SHOW_${name}`] === "1";
export const features = {
  customerAccounts: on("ACCOUNTS"), // customer log in and sign up
  consulting: on("CONSULTING"), // site and project consulting
  marketForYou: on("MARKET_FOR_YOU"), // "we market your property for you" section on the home page
  guides: on("GUIDES"), // guides and knowledge, area guides
  marketProject: on("MARKET_PROJECT"), // "market my project" (merged into "market my property")
};

export const dir = (lang: Locale) => (lang === "ar" ? "rtl" : "ltr");
