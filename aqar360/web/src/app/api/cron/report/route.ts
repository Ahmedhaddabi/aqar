import { NextResponse } from "next/server";

import { remindCalls } from "@/lib/viewing-calls";
import { askAfterViewings } from "@/lib/viewing-feedback";
import { maybeSendReport } from "@/lib/wa-agent";

/** Vercel Cron (vercel.json), 19:00 UTC = 23:00 Muscat: a safety net for the daily report. The report goes at the hour the
 *  admin chose in Agent settings, checked on every WhatsApp event too; this only sends it if that has not happened yet. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  return NextResponse.json({ ok: true, sent: await maybeSendReport(), visitsAsked: await askAfterViewings().catch(() => 0), calls: await remindCalls().catch(() => 0) });
}
