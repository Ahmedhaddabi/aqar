import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { Analytics } from "@/components/Analytics";
import { ChatWidget } from "@/components/ChatWidget";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { LatinDigits } from "@/components/LatinDigits";
import { WaLogo } from "@/components/site/art";
import { WaDesktop } from "@/components/site/WaDesktop";
import { chatAvailable } from "@/lib/chat";
import { getContact, siteDictionary } from "@/lib/content";
import { companyName, dir, gtmId, isLocale, locales, siteUrl } from "@/lib/config";

import "../globals.css";
import "../aqar.css";

// Design (client-approved 2026-12-09): the Apple system font where there is one, otherwise Inter; the same for both languages.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-inter" });
// Inter has no Arabic letters, so without this each device fell back to its own Arabic font (uneven on Windows and Android).
const arabic = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-arabic" });

export const revalidate = 300;

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return {
    metadataBase: new URL(siteUrl),
    title: { default: companyName[lang], template: `%s | ${companyName[lang]}` },
    description: (await siteDictionary(lang)).meta.description,
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#fbfbfd" };

export default async function LangLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await siteDictionary(lang);
  const [chat, contact] = await Promise.all([chatAvailable().catch(() => false), getContact()]);
  return (
    <html lang={lang} dir={dir(lang)}>
      <body className={`${inter.variable} ${arabic.variable}`}>
        <Header lang={lang} dict={dict} brand={companyName} />
        <main id="main">{children}</main>
        <Footer lang={lang} dict={dict} brand={companyName} contact={contact} />
        {/* Floating WhatsApp button on every page. Until a number is set in Admin → Settings it opens the contact page. */}
        <a className={chat ? "wa with-chat" : "wa"} href={contact.whatsapp ? `https://wa.me/${contact.whatsapp}` : `/${lang}/contact`}
          {...(contact.whatsapp ? { target: "_blank", rel: "noopener noreferrer" } : {})} aria-label={dict.nav.whatsapp}>
          <WaLogo size={30} />
        </a>
        <WaDesktop />
        {chat && <ChatWidget lang={lang} t={dict.chat} />}
        <LatinDigits />
        <Analytics gtmId={gtmId} dict={dict.consent} />
      </body>
    </html>
  );
}
