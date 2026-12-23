// Matches, viewings and offers for one request (admin).
import { and, count, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { areas, contacts, matches, offers, OPEN_STATUSES, projects, projectUnitTypes, properties, requests } from "@/db/schema";
import { optionLabel } from "@/i18n/dictionaries";
import type { CurrentUser } from "@/lib/auth";

import { visibleTo } from "./crm";
import { siteDict } from "./format";
import type { AdminLang } from "./i18n";

export type MatchRow = Awaited<ReturnType<typeof matchesFor>>[number];

export async function matchesFor(requestId: number) {
  return withPlaces(await db.select({ match: matches, property: properties, unitType: projectUnitTypes }).from(matches)
    .leftJoin(properties, eq(matches.propertyId, properties.id)).leftJoin(projectUnitTypes, eq(matches.unitTypeId, projectUnitTypes.id))
    .where(eq(matches.requestId, requestId)).orderBy(desc(matches.score)));
}

/** Suggestions waiting for a decision, best first, with the customer they are for. Closed requests are left out. */
export async function waitingMatches(user: CurrentUser, limit = 100) {
  const rows = await db.select({ match: matches, property: properties, unitType: projectUnitTypes, request: requests, customer: contacts.name }).from(matches)
    .innerJoin(requests, eq(matches.requestId, requests.id)).innerJoin(contacts, eq(requests.contactId, contacts.id))
    .leftJoin(properties, eq(matches.propertyId, properties.id)).leftJoin(projectUnitTypes, eq(matches.unitTypeId, projectUnitTypes.id))
    .where(and(eq(matches.status, "suggested"), inArray(requests.status, [...OPEN_STATUSES]), visibleTo(user)))
    .orderBy(desc(matches.score), desc(matches.id)).limit(limit);
  const placed = await withPlaces(rows);
  return placed as (MatchRow & Pick<(typeof rows)[number], "request" | "customer">)[];
}

async function withPlaces<R extends { match: typeof matches.$inferSelect; property: typeof properties.$inferSelect | null; unitType: typeof projectUnitTypes.$inferSelect | null }>(rows: R[]) {
  const projectIds = [...new Set(rows.map((r) => r.property?.projectId ?? r.unitType?.projectId).filter((v): v is number => !!v))];
  const areaIds = [...new Set(rows.map((r) => r.property?.areaId).filter((v): v is number => !!v))];
  const [projectRows, areaRows] = await Promise.all([
    projectIds.length ? db.select().from(projects).where(inArray(projects.id, projectIds)) : Promise.resolve([]),
    areaIds.length ? db.select().from(areas).where(inArray(areas.id, areaIds)) : Promise.resolve([]),
  ]);
  const project = new Map(projectRows.map((p) => [p.id, p]));
  const area = new Map(areaRows.map((a) => [a.id, a]));
  return rows.map((r) => {
    const proj = project.get(r.property?.projectId ?? r.unitType?.projectId ?? 0);
    return { ...r, project: proj ?? null, area: area.get(r.property?.areaId ?? proj?.areaId ?? 0) ?? null };
  });
}

export async function offersFor(requestId: number) {
  return db.select({ offer: offers, property: properties }).from(offers).leftJoin(properties, eq(offers.propertyId, properties.id))
    .where(eq(offers.requestId, requestId)).orderBy(desc(offers.createdAt));
}

export async function suggestionsToReview(requestIds?: number[]) {
  const [row] = await db.select({ n: count() }).from(matches).where(and(eq(matches.status, "suggested"),
    requestIds ? inArray(matches.requestId, requestIds.length ? requestIds : [0]) : undefined));
  return row.n;
}

export function matchTitle(m: MatchRow, lang: AdminLang) {
  const project = m.project ? (lang === "ar" ? m.project.nameAr || m.project.nameEn : m.project.nameEn) : null;
  if (m.unitType) return `${project} · ${m.unitType.type}`;
  if (m.property?.projectId) return `${project} · ${m.property.unitNumber ?? m.property.code}`;
  return `${m.property?.kind ? optionLabel(siteDict(lang), m.property.kind) : ""} · ${m.property?.code ?? ""}`;
}
