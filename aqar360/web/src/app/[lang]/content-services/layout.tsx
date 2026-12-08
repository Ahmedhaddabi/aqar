import { redirect } from "next/navigation";

/** Content services now live as three packages on "Market my property" (client feedback 2026-12-08). */
export default async function ContentServicesMoved({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  redirect(`/${lang === "en" ? "en" : "ar"}/market-my-property#packages`);
}
