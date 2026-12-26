import { NextResponse } from "next/server";

import { reassignOverdue } from "@/lib/assign";
import { notifyLateJobs, notifyLateReplies } from "@/lib/jobs";
import { runDailyReminders } from "@/lib/messages";
import { runPlanOrders } from "@/lib/plan-orders";
import { remindCalls } from "@/lib/viewing-calls";
import { askAfterViewings } from "@/lib/viewing-feedback";
import { warmNearby } from "@/lib/nearby";
import { sendWeeklyReport } from "@/lib/weekly";

/** Vercel Cron (vercel.json) calls this once a day with "Authorization: Bearer <CRON_SECRET>". */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  // Each step on its own: one that fails is logged and never stops the ones after it.
  const step = async <T>(name: string, run: () => Promise<T>) => run().catch((e) => { console.error(`daily job, ${name}:`, (e as Error).message); return null; });
  return NextResponse.json({ ok: true, sent: await step("reminders", () => runDailyReminders()), lateJobs: await step("late jobs", () => notifyLateJobs()),
    lateReplies: await step("late replies", () => notifyLateReplies()), reassigned: await step("reassign", () => reassignOverdue()),
    weeklyReport: await step("weekly report", () => sendWeeklyReport()), calls: await step("calls before viewings", () => remindCalls()), visitsAsked: await step("after viewings", () => askAfterViewings()), planOrders: await step("plan orders", () => runPlanOrders()),
    nearby: await step("nearby", () => warmNearby()) });
}
