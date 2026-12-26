import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import type { ReactNode } from "react";

import { adminDict, adminLang } from "@/admin/i18n";
import { LatinDigits } from "@/components/LatinDigits";
import { currentUser } from "@/lib/auth";

import "./admin.css";
import "../report.css";

// Customer admin design (2026-12-23): the same fonts as the website.
const latin = Inter({ subsets: ["latin"], display: "swap", variable: "--font-latin" });
const arabic = IBM_Plex_Sans_Arabic({ subsets: ["arabic", "latin"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-arabic" });

export const metadata: Metadata = {
  title: "AQAR Admin", robots: { index: false, follow: false }, manifest: "/admin/manifest.webmanifest",
  appleWebApp: { capable: true, title: "AQAR", statusBarStyle: "default" },
  icons: { apple: "/admin/app-icon/180", icon: "/admin/app-icon/192" },
};
export const viewport: Viewport = { themeColor: "#F5F5F7", width: "device-width", initialScale: 1 };
export const dynamic = "force-dynamic";

export default async function AdminRootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser().catch(() => null);
  const lang = await adminLang(user?.language);
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className={`${latin.variable} ${arabic.variable}`}>
      <body>
        <title>{adminDict(lang).appName}</title>
        {children}
        <LatinDigits />
      </body>
    </html>
  );
}
