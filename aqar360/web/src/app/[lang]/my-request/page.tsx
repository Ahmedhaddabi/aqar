import type { Metadata } from "next";

import { MyRequest } from "@/components/MyRequest";
import { isLocale, type Locale } from "@/lib/config";
import { getMyRequest } from "@/lib/intake";
import { siteDictionary } from "@/lib/content";

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ token?: string }> };

// Private page: never indexed, and the token in the URL is not leaked through the Referer header.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  const dict = await siteDictionary(isLocale(lang) ? lang : "ar");
  return { title: dict.pages.myRequest.title, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function MyRequestPage({ params, searchParams }: Props) {
  const { lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "ar";
  const { token } = await searchParams;
  const dict = await siteDictionary(lang);
  const t = dict.pages.myRequest;
  const view = token ? await getMyRequest(token, lang).catch(() => null) : null;
  return (
    <section className="container section article">
      <h1>{t.title}</h1>
      {view ? <MyRequest token={token!} initial={view} dict={dict} /> : <p className="notice warn">{t.missing}</p>}
    </section>
  );
}
