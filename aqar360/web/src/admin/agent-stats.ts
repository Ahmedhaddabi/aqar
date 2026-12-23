// Real numbers for the agents' screens (admin): counted from our own tables, never estimated.
import { and, count, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { activities, marketListings, matches, OPEN_STATUSES, requests } from "@/db/schema";

const n = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

export async function matcherStats() {
  const open = and(eq(requests.kind, "search"), inArray(requests.status, [...OPEN_STATUSES]));
  const [checked, waiting, sentWeek, viewings] = await Promise.all([
    n(db.select({ n: count() }).from(requests).where(open)),
    n(db.select({ n: count() }).from(matches).innerJoin(requests, eq(matches.requestId, requests.id)).where(and(eq(matches.status, "suggested"), inArray(requests.status, [...OPEN_STATUSES])))),
    n(db.select({ n: count() }).from(matches).where(gte(matches.sentAt, ago(7)))),
    // A viewing counts when the same request was sent a suggestion before it was booked.
    n(db.select({ n: sql<number>`count(distinct ${activities.id})::int` }).from(activities).innerJoin(matches, eq(matches.requestId, activities.requestId))
      .where(and(eq(activities.type, "viewing"), gte(activities.createdAt, ago(30)), isNotNull(matches.sentAt), sql`${matches.sentAt} <= ${activities.createdAt}`))),
  ]);
  return { checked, waiting, sentWeek, viewings };
}

export async function marketStats(sourceIds?: number[]) {
  const mine = sourceIds ? inArray(marketListings.sourceId, sourceIds.length ? sourceIds : [0]) : undefined;
  const [total, today, changed] = await Promise.all([
    n(db.select({ n: count() }).from(marketListings).where(mine)),
    n(db.select({ n: count() }).from(marketListings).where(and(mine, gte(marketListings.firstSeenAt, ago(1))))),
    n(db.select({ n: count() }).from(marketListings).where(and(mine, gte(marketListings.priceChangedAt, ago(7))))),
  ]);
  return { total, today, changed };
}
