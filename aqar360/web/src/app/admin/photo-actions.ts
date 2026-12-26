"use server";
// "Add by photos" (admin design, 2026-12-23): read one photo at a time, then save what staff checked. AI only fills the form.
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { areas, marketListings, properties, propertyIntakes } from "@/db/schema";
import { guessArea } from "@/lib/agent-web";
import { aiReady, readPropertyPhoto, underLimit, writeListing } from "@/lib/ai";
import { audit, requireApp } from "@/lib/auth";
import { showAreasOf } from "@/lib/listing-area";
import { matchSupply } from "@/lib/matching";
import { INTAKE_KEYS, INTAKE_TYPES, keysFor, type PhotoRead, priceRange } from "@/lib/photo-intake";
import { refreshWebsite } from "@/lib/refresh";
import { textToHtml } from "@/lib/text";

type Problem = "off" | "limit" | "failed";
const staff = () => requireApp("crm", ["admin", "manager"]);
const TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

async function ready(userId: number): Promise<Problem | null> {
  if (!(await aiReady())) return "off";
  return (await underLimit(userId, 200)) ? null : "limit"; // one property is up to 20 photos
}

export async function readPhoto(form: FormData): Promise<{ ok: true; read: PhotoRead; areaId: number | null } | { ok: false; error: Problem }> {
  const user = await staff();
  const stop = await ready(user.id);
  if (stop) return { ok: false, error: stop };
  const file = form.get("photo");
  const type = file instanceof File ? TYPES.find((t) => t === file.type) : undefined;
  if (!(file instanceof File) || !type || file.size > 4_000_000) return { ok: false, error: "failed" };
  await audit("ai_read_photo", "ai", null, {}, user.id);
  try {
    const read = await readPropertyPhoto(Buffer.from(await file.arrayBuffer()).toString("base64"), type);
    if (!read) return { ok: false, error: "failed" };
    // The area is one of ours or it stays as text for a person to choose: nothing near it is picked instead.
    const place = read.fields.find((f) => f.key === "area")?.value;
    const hit = place ? guessArea(place, await db.select({ id: areas.id, nameEn: areas.nameEn, nameAr: areas.nameAr }).from(areas).where(eq(areas.active, true))) : null;
    return { ok: true, read, areaId: hit?.id ?? null };
  } catch (error) {
    console.error("photo reading failed:", (error as Error).message);
    return { ok: false, error: "failed" };
  }
}

const Facts = z.object({ kind: z.enum(INTAKE_TYPES), purpose: z.enum(["sale", "rent"]), areaId: z.number().int().positive().nullable(), fields: z.record(z.string(), z.string().max(160)), features: z.array(z.string().max(60)).max(12) });

/** The website text, from the checked facts only: owner, deed and plot numbers never reach the AI here. */
export async function writeIntakeText(input: z.input<typeof Facts>): Promise<{ ok: true; ar: string; en: string } | { ok: false; error: Problem }> {
  const user = await staff();
  const facts = Facts.safeParse(input);
  if (!facts.success) return { ok: false, error: "failed" };
  const stop = await ready(user.id);
  if (stop) return { ok: false, error: stop };
  await audit("ai_describe_property", "ai", null, {}, user.id);
  const { kind, purpose, areaId, fields, features } = facts.data;
  const [a] = areaId ? await db.select().from(areas).where(eq(areas.id, areaId)) : [];
  const open = Object.fromEntries(keysFor(kind).filter((k) => !INTAKE_KEYS[k].inside && !["area", "wilayat"].includes(k) && fields[k]?.trim()).map((k) => [INTAKE_KEYS[k].en, fields[k].trim()]));
  try {
    const out = await writeListing({ type: kind, purpose: purpose === "rent" ? "for rent" : "for sale", ...(a ? { area: `${a.nameEn} / ${a.nameAr}` } : {}), ...open, ...(features.length ? { features: features.join(", ") } : {}) });
    return out ? { ok: true, ...out } : { ok: false, error: "failed" };
  } catch (error) {
    console.error("intake text failed:", (error as Error).message);
    return { ok: false, error: "failed" };
  }
}

/** Asking prices of the same kind in the same area: ads on other sites from the last 90 days and our own listings. */
export async function intakePrices(kind: string, purpose: "sale" | "rent", areaId: number | null, bedrooms: number | null) {
  await staff();
  if (!areaId || !INTAKE_TYPES.includes(kind as (typeof INTAKE_TYPES)[number]) || !["sale", "rent"].includes(purpose)) return null;
  const [ads, ours] = await Promise.all([
    db.select({ price: marketListings.price, beds: marketListings.bedrooms }).from(marketListings).where(and(eq(marketListings.areaId, Number(areaId)), eq(marketListings.kind, kind),
      eq(marketListings.purpose, purpose), gt(marketListings.lastSeenAt, new Date(Date.now() - 90 * 86_400_000)))),
    db.select({ price: purpose === "rent" ? properties.rentPrice : properties.salePrice, beds: properties.bedrooms }).from(properties).where(and(eq(properties.areaId, Number(areaId)), eq(properties.kind, kind), eq(properties.status, "available"))),
  ]);
  return priceRange([...ads, ...ours].filter((x) => !bedrooms || x.beds === bedrooms).map((x) => x.price ?? 0));
}

const Save = z.object({ kind: z.enum(INTAKE_TYPES), purpose: z.enum(["sale", "rent"]), price: z.number().positive().max(100_000_000).nullable(), areaId: z.number().int().positive().nullable(),
  fields: z.record(z.string(), z.string().max(160)), read: z.array(z.string()).max(40), photos: z.number().int().min(0).max(20), ownerPhone: z.string().trim().max(30),
  descriptionAr: z.string().max(5000), descriptionEn: z.string().max(5000), public: z.boolean(), verified: z.boolean() });

/** Saves the property first; the browser then sends the photos to it one by one. Not shown on the website unless it was marked as checked. */
export async function saveIntake(input: z.input<typeof Save>): Promise<{ ok: true; id: number; code: string } | { ok: false; field?: string }> {
  const user = await staff();
  const parsed = Save.safeParse(input);
  if (!parsed.success) return { ok: false, field: String(parsed.error.issues[0]?.path[0] ?? "") };
  const v = parsed.data;
  const keys = keysFor(v.kind);
  const f = (k: string) => (keys.includes(k) ? v.fields[k]?.trim() || null : null);
  for (const k of keys) if (INTAKE_KEYS[k].num && f(k) != null && !/^\d+(\.\d+)?$/.test(f(k)!)) return { ok: false, field: k };
  const n = (k: string) => (f(k) == null ? null : Number(f(k))), whole = (k: string) => (n(k) == null ? null : Math.round(n(k)!));
  const furnished = f("furnished");
  const [p] = await db.insert(properties).values({ code: sql`'AQ-' || lpad(nextval('property_code_seq')::text, 5, '0')`, kind: v.kind, purpose: v.purpose,
    ...(v.purpose === "rent" ? { rentPrice: v.price } : { salePrice: v.price }), areaId: v.areaId, sizeSqm: n("sizeSqm"), bedrooms: whole("bedrooms"), bathrooms: whole("bathrooms"), floor: whole("floor"),
    furnished: furnished === "Furnished" || furnished === "Unfurnished" ? furnished : null, ownerName: f("ownerName"), ownerPhone: v.ownerPhone || null,
    descriptionAr: textToHtml(v.descriptionAr), descriptionEn: textToHtml(v.descriptionEn), verified: v.verified, public: v.public && v.verified }).returning();
  const details = Object.fromEntries(keys.filter((k) => f(k)).map((k) => [k, f(k)!]));
  await db.insert(propertyIntakes).values({ propertyId: p.id, photos: v.photos, fieldsRead: v.read.filter((k) => keys.includes(k)).length, fieldsTotal: keys.length, details, createdBy: user.id });
  await audit("property_created", "property", p.id, { by: "photos", after: { kind: p.kind, purpose: p.purpose, rentPrice: p.rentPrice, salePrice: p.salePrice, status: p.status, public: p.public } }, user.id);
  await showAreasOf({ propertyIds: [p.id] });
  await matchSupply({ propertyIds: [p.id] });
  refreshWebsite();
  return { ok: true, id: p.id, code: p.code };
}
