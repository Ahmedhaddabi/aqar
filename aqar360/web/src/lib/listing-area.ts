// A listing's area: picked or typed in the listing's own form, and shown on the website by itself with its first listing.
import { and, eq, inArray, or } from "drizzle-orm";

import { db } from "@/db";
import { areas, projects, properties } from "@/db/schema";

import { ensureArea, placeFor } from "./oman-places";
import { slugify } from "./text";

/** Areas switched on because a listing in them is on the website (public and checked). Nothing is ever switched off here. */
export async function showAreasOf(ids: { propertyIds?: number[]; projectIds?: number[] }) {
  const rows = [
    ...(ids.propertyIds?.length ? await db.select({ id: properties.areaId }).from(properties).where(and(inArray(properties.id, ids.propertyIds), eq(properties.public, true), eq(properties.verified, true))) : []),
    ...(ids.projectIds?.length ? await db.select({ id: projects.areaId }).from(projects).where(and(inArray(projects.id, ids.projectIds), eq(projects.public, true), eq(projects.verified, true))) : []),
  ].map((x) => x.id).filter((x): x is number => x != null);
  return rows.length ? (await db.update(areas).set({ active: true }).where(and(inArray(areas.id, rows), eq(areas.active, false))).returning({ id: areas.id })).map((x) => x.id) : [];
}

/** The area for a name typed in a listing's form: ours when we have it, a place we know, else a new one (hidden until a listing in it is shown). */
export async function typedArea(nameAr: string, nameEn: string): Promise<{ id: number; created: boolean }> {
  const slug = slugify(nameEn);
  const [ours] = await db.select({ id: areas.id }).from(areas).where(or(eq(areas.nameAr, nameAr), eq(areas.nameEn, nameEn), eq(areas.slug, slug)));
  if (ours) return { id: ours.id, created: false };
  // Only when the whole name is that place ("Al Hail North" is not Al Hail).
  const place = placeFor(nameEn), same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (place && (same(place.en, nameEn) || same(place.ar, nameAr))) return { id: await ensureArea(place), created: false };
  const [row] = await db.insert(areas).values({ nameAr, nameEn, slug: slug || `area-${Date.now()}`, wilayatId: null, active: false }).returning({ id: areas.id });
  return { id: row.id, created: true };
}
