// Admin listing queries: projects, stand-alone properties, units, photos, area choices.
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { areas, images, projects, projectUnitTypes, properties, wilayats } from "@/db/schema";

import { PLAN_LOCATIONS } from "@/lib/plan-locations";

import type { AdminLang } from "./i18n";

/** The agreed list of areas ("Other" last); `own`: the area a listing has already, also when it left the list. */
export async function areaChoices(lang: AdminLang, own?: number | null) {
  const rows = await db.select().from(areas).where(own ? or(eq(areas.active, true), eq(areas.id, own)) : eq(areas.active, true)).orderBy(asc(eq(areas.slug, "other")), asc(lang === "ar" ? areas.nameAr : areas.nameEn));
  return rows.map((a) => ({ id: a.id, name: lang === "ar" ? a.nameAr : a.nameEn }));
}

const areaHit = (term: string) => [ilike(areas.nameEn, `%${term}%`), ilike(areas.nameAr, `%${term}%`)];

export async function listingCounts() {
  const [[p], [o], [a]] = await Promise.all([db.select({ n: count() }).from(projects), db.select({ n: count(), rent: count(sql`case when ${properties.purpose} <> 'sale' then 1 end`), sale: count(sql`case when ${properties.purpose} <> 'rent' then 1 end`) }).from(properties).where(isNull(properties.projectId)), db.select({ n: count() }).from(areas).where(eq(areas.active, true))]);
  return { projects: p.n, properties: o.n, rent: o.rent, sale: o.sale, areas: a.n };
}

/** The agreed areas with how many properties are in each: those with some first. */
export async function listAreas(q?: string) {
  const term = q?.trim(), n = count(properties.id);
  return db.select({ area: areas, wilayat: wilayats, n }).from(areas).leftJoin(wilayats, eq(areas.wilayatId, wilayats.id)).leftJoin(properties, eq(properties.areaId, areas.id))
    .where(and(or(eq(areas.active, true), inArray(areas.nameAr, PLAN_LOCATIONS.map((l) => l[1]))), term ? or(...areaHit(term)) : undefined)).groupBy(areas.id, wilayats.id).orderBy(desc(areas.active), desc(n), asc(areas.nameEn));
}

export async function listProjects(q?: string, areaId?: number) {
  const term = q?.trim();
  return db.select({ project: projects, area: areas }).from(projects).leftJoin(areas, eq(projects.areaId, areas.id))
    .where(and(areaId ? eq(projects.areaId, areaId) : undefined,
      term ? or(ilike(projects.nameEn, `%${term}%`), ilike(projects.nameAr, `%${term}%`), ilike(projects.developer, `%${term}%`), ...areaHit(term)) : undefined))
    .orderBy(desc(projects.updatedAt));
}

export type Offer = "rent" | "sale";
export async function listProperties(q?: string, areaId?: number, offer?: Offer) {
  const term = q?.trim();
  return db.select({ property: properties, area: areas }).from(properties).leftJoin(areas, eq(properties.areaId, areas.id))
    .where(and(isNull(properties.projectId), areaId ? eq(properties.areaId, areaId) : undefined,
      offer ? inArray(properties.purpose, [offer, "sale_or_rent"]) : undefined,
      term ? or(ilike(properties.code, `%${term}%`), ilike(properties.title, `%${term}%`), ilike(properties.ownerName, `%${term}%`), ...areaHit(term)) : undefined))
    .orderBy(desc(properties.updatedAt));
}

export async function photosOf(ownerType: "project" | "property", ownerId: number) {
  return db.select().from(images).where(and(eq(images.ownerType, ownerType), eq(images.ownerId, ownerId))).orderBy(asc(images.sort));
}

export async function getProjectForEdit(id: number) {
  const [project] = await db.select().from(projects).where(eq(projects.id, id));
  if (!project) return null;
  const [types, units, photos] = await Promise.all([
    db.select().from(projectUnitTypes).where(eq(projectUnitTypes.projectId, id)).orderBy(asc(projectUnitTypes.sort)),
    db.select().from(properties).where(eq(properties.projectId, id)).orderBy(asc(properties.unitNumber)),
    photosOf("project", id),
  ]);
  return { project, types, units, photos };
}

export async function getPropertyForEdit(id: number) {
  const [property] = await db.select().from(properties).where(eq(properties.id, id));
  if (!property || property.projectId) return null;
  return { property, photos: await photosOf("property", id) };
}
