"use server";

import { del } from "@vercel/blob";
import { and, asc, eq, max, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { AVAILABILITY, images, projects, projectUnitTypes, properties, PROPERTY_STATUS, REST_PAYMENTS } from "@/db/schema";
import { audit, auditChange, requireUser } from "@/lib/auth";
import { showAreasOf, typedArea } from "@/lib/listing-area";
import { daysOf } from "@/lib/listing-message";
import { pointFromMapLink } from "@/lib/map-link";
import { matchSupply } from "@/lib/matching";
import { refreshWebsite } from "@/lib/refresh";
import { uploadImage } from "@/lib/storage";
import { slugify, textToHtml } from "@/lib/text";
import { LISTING_TYPES } from "@/lib/wa-admin-listing";

import type { FormState } from "./actions";

const EDITORS = ["admin", "manager"] as const;
const optNum = z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().finite().nonnegative().nullable());
const optInt = z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(0).max(1000).nullable());
const optText = (max = 300) => z.preprocess((v) => (v == null ? "" : v), z.string().trim().max(max));
const optHour = z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(0).max(24).nullable());
const optMonths = z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(0).max(120).nullable());
const check = z.preprocess((v) => v === "on" || v === "true", z.boolean());
const optDate = z.preprocess((v) => (v ? v : null), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable());
const coord = (limit: number) => z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().min(-limit).max(limit).nullable());

const unitTypeRow = z.object({ type: z.string().trim().min(1).max(60), bedrooms: optInt, sizeFrom: optNum, sizeTo: optNum,
  priceFrom: optNum, priceTo: optNum, available: optInt });

const projectSchema = z.object({
  id: z.coerce.number().int().positive().optional(), nameEn: z.string().trim().min(1).max(120), nameAr: optText(120),
  developer: optText(120), category: z.enum(["Residential", "Commercial", "Mixed-Use", "Land Plots"]),
  areaId: z.preprocess((v) => (v ? v : null), z.coerce.number().int().positive().nullable()),
  lat: coord(90), lng: coord(180), constructionStatus: z.preprocess((v) => (v ? v : null), z.enum(["Pre-Launch", "Under Construction", "Ready"]).nullable()),
  handover: optDate, priceFrom: optNum, priceTo: optNum, paymentPlanEn: optText(1000), paymentPlanAr: optText(1000),
  descriptionEn: optText(5000), descriptionAr: optText(5000), foreignOwnership: check, availability: z.enum(AVAILABILITY),
  public: check, verified: check, unitTypes: z.preprocess((v) => JSON.parse(String(v || "[]")), z.array(unitTypeRow).max(40)),
});

/** "Not in the list?": the area typed in the form. Both names are needed (the website is in two languages). */
async function newArea(form: FormData, userId: number): Promise<{ id: number | null } | { fields: Record<string, string> }> {
  const [ar, en] = ["newAreaAr", "newAreaEn"].map((k) => String(form.get(k) ?? "").trim().slice(0, 80));
  if (!ar && !en) return { id: null };
  if (ar.length < 2 || en.length < 2 || !/[a-z]/i.test(en)) return { fields: { [ar.length < 2 ? "newAreaAr" : "newAreaEn"]: "invalid" } };
  const got = await typedArea(ar, en);
  if (got.created) await audit("area_created", "area", got.id, { after: { nameAr: ar, nameEn: en } }, userId);
  return { id: got.id };
}

async function uniqueSlug(name: string, ownId?: number) {
  const base = slugify(name) || "project";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const [taken] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.slug, slug), ownId ? ne(projects.id, ownId) : undefined));
    if (!taken) return slug;
  }
}

export async function saveProject(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser([...EDITORS]);
  const parsed = projectSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "invalid", fields: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), "invalid"])) };
  const { id, unitTypes, descriptionEn, descriptionAr, ...p } = parsed.data;
  const typed = await newArea(form, user.id);
  if ("fields" in typed) return { error: "invalid", fields: typed.fields };
  if (typed.id) p.areaId = typed.id;
  // Price range follows the unit types unless typed in.
  const prices = unitTypes.flatMap((u) => [u.priceFrom, u.priceTo]).filter((v): v is number => !!v);
  const values = { ...p, descriptionEn: textToHtml(descriptionEn), descriptionAr: textToHtml(descriptionAr),
    priceFrom: p.priceFrom ?? (prices.length ? Math.min(...prices) : null), priceTo: p.priceTo ?? (prices.length ? Math.max(...prices) : null),
    updatedAt: new Date() };
  let projectId = id;
  const [had] = id ? await db.select().from(projects).where(eq(projects.id, id)) : [];
  if (id) {
    await db.update(projects).set(values).where(eq(projects.id, id));
  } else {
    const [created] = await db.insert(projects).values({ ...values, slug: await uniqueSlug(p.nameEn) }).returning({ id: projects.id });
    projectId = created.id;
  }
  const hadTypes = await db.select().from(projectUnitTypes).where(eq(projectUnitTypes.projectId, projectId!)).orderBy(asc(projectUnitTypes.sort));
  await db.delete(projectUnitTypes).where(eq(projectUnitTypes.projectId, projectId!));
  if (unitTypes.length) await db.insert(projectUnitTypes).values(unitTypes.map((u, i) => ({ ...u, projectId: projectId!, sort: i })));
  // Unit types are compared by the fields of the form (their ids are new on every save).
  const typeList = (rows: object[]) => rows.map((r) => Object.fromEntries(Object.keys(unitTypes[0] ?? r).filter((k) => !["id", "projectId", "sort"].includes(k)).map((k) => [k, (r as Record<string, unknown>)[k] ?? null])));
  if (id) await auditChange("project_updated", "project", id, { ...had, unitTypes: typeList(hadTypes) }, { ...values, unitTypes: typeList(unitTypes) }, user.id);
  else await audit("project_created", "project", projectId!, { public: p.public, verified: p.verified }, user.id);
  await showAreasOf({ projectIds: [projectId!] });
  await matchSupply({ projectIds: [projectId!] });
  refreshWebsite();
  if (!id) redirect(`/admin/projects/${projectId}?saved=1`);
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

const propertySchema = z.object({
  id: z.coerce.number().int().positive().optional(), title: optText(120), titleAr: optText(120), titleEn: optText(120), floor: optInt,
  kind: z.string().trim().min(2).max(40),
  purpose: z.enum(["sale", "rent", "sale_or_rent"]), salePrice: optNum, rentPrice: optNum, lowestRent: optNum, lowestSale: optNum, bedrooms: optInt, bathrooms: optInt,
  sizeSqm: optNum, furnished: z.preprocess((v) => (v ? v : null), z.enum(["Furnished", "Unfurnished"]).nullable()),
  areaId: z.preprocess((v) => (v ? v : null), z.coerce.number().int().positive().nullable()), lat: coord(90), lng: coord(180),
  showExactLocation: check, status: z.enum(PROPERTY_STATUS), public: check, verified: check, ownerName: optText(120),
  ownerPhone: optText(30), descriptionEn: optText(5000), descriptionAr: optText(5000), mediaLinks: optText(3000), photoLinks: optText(3000), mapUrl: z.preprocess((v) => v || "", z.string().trim().max(1000).regex(/^(https?:\/\/\S+)?$/)),
  viewingStart: optHour, viewingEnd: optHour, viewingByTeam: check, viewingNoteAr: optText(300), viewingNoteEn: optText(300),
  contractMinMonths: optMonths, advanceMonths: optMonths, restPayment: z.preprocess((v) => v ?? "", z.enum(["", ...REST_PAYMENTS])), termsAr: optText(1500), termsEn: optText(1500),
});

/** The point a Google Maps link shows, also for the short links phones share. null = it opens no exact point. */
export async function pointOfLink(link: string): Promise<[number, number] | null> {
  await requireUser([...EDITORS]);
  const got = await pointFromMapLink(String(link).trim().slice(0, 1000));
  return "point" in got ? got.point : null;
}

export async function saveProperty(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser([...EDITORS]);
  const parsed = propertySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "invalid", fields: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), "invalid"])) };
  const { id, descriptionEn, descriptionAr, ...p } = parsed.data;
  if (!(LISTING_TYPES as readonly string[]).includes(p.kind) && !(id && (await db.select({ kind: properties.kind }).from(properties).where(eq(properties.id, id)))[0]?.kind === p.kind)) return { error: "invalid", fields: { kind: "invalid" } };
  // A last viewing at or before the first one is a slip: said, not saved.
  if (p.viewingStart != null && p.viewingEnd != null && p.viewingEnd <= p.viewingStart) return { error: "invalid", fields: { viewingEnd: "invalid" } };
  const typed = await newArea(form, user.id);
  if ("fields" in typed) return { error: "invalid", fields: typed.fields };
  if (typed.id) p.areaId = typed.id;
  const viewingDays = daysOf(form.getAll("viewingDays").join(",")).join(",");
  const values = { ...p, viewingDays, descriptionEn: textToHtml(descriptionEn), descriptionAr: textToHtml(descriptionAr), updatedAt: new Date() };
  let propertyId = id;
  const [had] = id ? await db.select().from(properties).where(eq(properties.id, id)) : [];
  // A map link pasted without pressing "use link": its point goes on the map too, unless the pin was moved by hand.
  if (p.mapUrl && p.mapUrl !== had?.mapUrl && p.lat === (had?.lat ?? null) && p.lng === (had?.lng ?? null)) {
    const at = await pointFromMapLink(p.mapUrl);
    if ("point" in at) [values.lat, values.lng] = at.point;
  }
  if (id) {
    await db.update(properties).set(values).where(eq(properties.id, id));
  } else {
    const [created] = await db.insert(properties).values({ ...values,
      code: sql`'AQ-' || lpad(nextval('property_code_seq')::text, 5, '0')` }).returning({ id: properties.id });
    propertyId = created.id;
  }
  if (id) await auditChange("property_updated", "property", id, had, values, user.id);
  else await audit("property_created", "property", propertyId!, { after: { kind: p.kind, purpose: p.purpose, rentPrice: p.rentPrice, salePrice: p.salePrice, status: p.status, public: p.public } }, user.id);
  await showAreasOf({ propertyIds: [propertyId!] });
  await matchSupply({ propertyIds: [propertyId!] });
  refreshWebsite();
  if (!id) redirect(`/admin/properties/${propertyId}?saved=1`);
  revalidatePath(`/admin/properties/${propertyId}`);
  return { ok: true };
}

// ---- Units inside a project ------------------------------------------------------------------------------------
const UNIT_KIND: Record<string, string> = { Office: "Office", Shop: "Shop", Showroom: "Showroom", Warehouse: "Warehouse",
  "Land Plot": "Land", Villa: "Villa", Townhouse: "Villa" };

export async function addUnit(form: FormData) {
  const user = await requireUser([...EDITORS]);
  const parsed = z.object({ projectId: z.coerce.number().int().positive(), unitNumber: z.string().trim().min(1).max(30),
    floor: optInt, unitType: optText(60), bedrooms: optInt, sizeSqm: optNum, salePrice: optNum, status: z.enum(PROPERTY_STATUS) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const { projectId, unitType, ...u } = parsed.data;
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) return;
  const [unit] = await db.insert(properties).values({ ...u, unitType: unitType || null, projectId, kind: UNIT_KIND[unitType] ?? "Apartment",
    purpose: "sale", areaId: project.areaId, title: `${project.nameEn} ${u.unitNumber}`, public: project.public,
    verified: project.verified, code: sql`'AQ-' || lpad(nextval('property_code_seq')::text, 5, '0')` }).returning({ id: properties.id });
  await audit("unit_created", "property", unit.id, { projectId }, user.id);
  await matchSupply({ propertyIds: [unit.id] });
  refreshWebsite();
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function setUnitStatus(form: FormData) {
  const user = await requireUser([...EDITORS]);
  const parsed = z.object({ id: z.coerce.number().int().positive(), status: z.enum(PROPERTY_STATUS) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const [had] = await db.select({ status: properties.status }).from(properties).where(eq(properties.id, parsed.data.id));
  const [unit] = await db.update(properties).set({ status: parsed.data.status, updatedAt: new Date() })
    .where(eq(properties.id, parsed.data.id)).returning({ projectId: properties.projectId });
  await auditChange("unit_status", "property", parsed.data.id, had, { status: parsed.data.status }, user.id);
  await matchSupply({ propertyIds: [parsed.data.id] });
  refreshWebsite();
  if (unit?.projectId) revalidatePath(`/admin/projects/${unit.projectId}`);
}

// ---- Photos -----------------------------------------------------------------------------------------------------
const ownerSchema = z.object({ ownerType: z.enum(["project", "property"]), ownerId: z.coerce.number().int().positive() });
const editPath = (type: "project" | "property", id: number) => `/admin/${type === "project" ? "projects" : "properties"}/${id}`;

async function setCoverFor(type: "project" | "property", id: number, url: string | null) {
  if (type === "project") await db.update(projects).set({ coverImage: url, updatedAt: new Date() }).where(eq(projects.id, id));
  else await db.update(properties).set({ coverImage: url, updatedAt: new Date() }).where(eq(properties.id, id));
}

/** One (already shrunk) photo per call, so every request stays under the hosting upload limit. */
export async function uploadPhoto(form: FormData): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser([...EDITORS]);
  const owner = ownerSchema.safeParse(Object.fromEntries(form));
  const file = form.get("photo");
  if (!owner.success || !(file instanceof File)) return { ok: false, error: "invalid" };
  const { ownerType, ownerId } = owner.data;
  const result = await uploadImage(file, ownerType === "project" ? "projects" : "properties");
  if (!result.ok) return { ok: false, error: result.error };
  const [last] = await db.select({ n: max(images.sort) }).from(images).where(and(eq(images.ownerType, ownerType), eq(images.ownerId, ownerId)));
  await db.insert(images).values({ ownerType, ownerId, url: result.url, sort: (last?.n ?? 0) + 1 });
  const [current] = ownerType === "project"
    ? await db.select({ cover: projects.coverImage }).from(projects).where(eq(projects.id, ownerId))
    : await db.select({ cover: properties.coverImage }).from(properties).where(eq(properties.id, ownerId));
  if (!current?.cover) await setCoverFor(ownerType, ownerId, result.url);
  await audit("photo_uploaded", ownerType, ownerId, {}, user.id);
  refreshWebsite();
  revalidatePath(editPath(ownerType, ownerId));
  return { ok: true };
}

export async function makeCover(form: FormData) {
  const user = await requireUser([...EDITORS]);
  const parsed = z.object({ id: z.coerce.number().int().positive() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const [image] = await db.select().from(images).where(eq(images.id, parsed.data.id));
  if (!image) return;
  await setCoverFor(image.ownerType, image.ownerId, image.url);
  await audit("cover_changed", image.ownerType, image.ownerId, {}, user.id);
  refreshWebsite();
  revalidatePath(editPath(image.ownerType, image.ownerId));
}

/** One step earlier or later among the photos; the first one is the cover. */
export async function movePhoto(form: FormData) {
  const user = await requireUser([...EDITORS]);
  const parsed = z.object({ id: z.coerce.number().int().positive(), step: z.enum(["-1", "1"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const [image] = await db.select().from(images).where(eq(images.id, parsed.data.id));
  if (!image) return;
  const { ownerType, ownerId } = image, table = ownerType === "project" ? projects : properties;
  const [{ cover }] = await db.select({ cover: table.coverImage }).from(table).where(eq(table.id, ownerId));
  const all = (await db.select().from(images).where(and(eq(images.ownerType, ownerType), eq(images.ownerId, ownerId))).orderBy(asc(images.sort), asc(images.id)))
    .sort((a, b) => Number(b.url === cover) - Number(a.url === cover));
  const at = all.findIndex((x) => x.id === image.id), to = at + Number(parsed.data.step);
  if (to < 0 || to >= all.length) return;
  [all[at], all[to]] = [all[to], all[at]];
  await db.transaction(async (tx) => { for (const [i, x] of all.entries()) await tx.update(images).set({ sort: i }).where(eq(images.id, x.id)); });
  if (all[0].url !== cover) await setCoverFor(ownerType, ownerId, all[0].url);
  await audit("photos_ordered", ownerType, ownerId, { before: { place: at + 1 }, after: { place: to + 1 } }, user.id);
  refreshWebsite();
  revalidatePath(editPath(ownerType, ownerId));
}

/** What a photo shows ("المطبخ"), written on it on the listing's page. Empty takes it off. */
export async function labelPhoto(form: FormData) {
  const user = await requireUser([...EDITORS]);
  const parsed = z.object({ id: z.coerce.number().int().positive(), captionAr: optText(80), captionEn: optText(80) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const { id, captionAr, captionEn } = parsed.data, [had] = await db.select().from(images).where(eq(images.id, id));
  if (!had) return;
  await db.update(images).set({ captionAr: captionAr || null, captionEn: captionEn || null }).where(eq(images.id, id));
  await auditChange("photo_labelled", had.ownerType, had.ownerId, { ar: had.captionAr, en: had.captionEn }, { ar: captionAr, en: captionEn }, user.id);
  refreshWebsite();
  revalidatePath(editPath(had.ownerType, had.ownerId));
}

export async function removePhoto(form: FormData) {
  const user = await requireUser([...EDITORS]);
  const parsed = z.object({ id: z.coerce.number().int().positive() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const [image] = await db.delete(images).where(eq(images.id, parsed.data.id)).returning();
  if (!image) return;
  if (process.env.BLOB_READ_WRITE_TOKEN && image.url.includes(".blob.vercel-storage.com")) await del(image.url).catch(() => undefined);
  const [next] = await db.select().from(images).where(and(eq(images.ownerType, image.ownerType), eq(images.ownerId, image.ownerId)))
    .orderBy(asc(images.sort)).limit(1);
  const cover = image.ownerType === "project"
    ? (await db.select({ c: projects.coverImage }).from(projects).where(eq(projects.id, image.ownerId)))[0]?.c
    : (await db.select({ c: properties.coverImage }).from(properties).where(eq(properties.id, image.ownerId)))[0]?.c;
  if (cover === image.url) await setCoverFor(image.ownerType, image.ownerId, next?.url ?? null);
  await audit("photo_removed", image.ownerType, image.ownerId, {}, user.id);
  refreshWebsite();
  revalidatePath(editPath(image.ownerType, image.ownerId));
}
