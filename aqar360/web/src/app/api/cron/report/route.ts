import { NextResponse } from "next/server";

import { dailyReport } from "@/lib/radar";
import { tellAdminText } from "@/lib/wa-agent";

/** Vercel Cron (vercel.json) at 19:00 UTC = 23:00 Muscat: the day's report to the admin's WhatsApp (client brief: 11pm report).
 *  WhatsApp allows free text only within 24 hours of the admin's last message to the business number. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const text = await dailyReport();
  const sent = await tellAdminText(text).catch(() => null);
  return NextResponse.json({ ok: true, sent: !!sent });
}
