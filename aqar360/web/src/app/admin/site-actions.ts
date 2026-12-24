"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { areas, pages } from "@/db/schema";
import { audit, auditChange, requireUser } from "@/lib/auth";
import { changeRecord } from "@/lib/records";
import { asActor } from "@/lib/actor";
import { allTexts, textAt } from "@/lib/site-texts";
import { slugify, textToHtml } from "@/lib/text";

const STAFF = ["admin", "manager"] as const;
const coord = (min: number, max: number) => z.coerce.number().min(min).max(max).optional().or(z.literal("").transform(() => undefined));
const ring = z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(4).max(500);
const polygon = z.object({ type: z.literal("Polygon"), coordinates: z.array(ring).length(1) });

export async function saveArea(form: FormData) {
  const user = await requireUser([...STAFF]);
  const target = String(form.get("id") || "new");
  const parsed = z.object({ nameEn: z.string().trim().min(2).max(80), nameAr: z.string().trim().min(2).max(80),
    slug: z.string().trim().max(80).default(""), wilayatId: z.coerce.number().int().positive().optional().or(z.literal("").transform(() => undefined)),
    lat: coord(-90, 90), lng: coord(-180, 180), boundary: z.string().max(60_000).default("") }).safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect(`/admin/site/areas/${target}?error=invalid`);
  const v = parsed.data;
  const slug = slugify(v.slug || v.nameEn);
  let boundary: z.infer<typeof polygon> | null = null;
  if (v.boundary) {
    const shape = polygon.safeParse((() => { try { return JSON.parse(v.boundary); } catch { return null; } })());
    if (!shape.success) redirect(`/admin/site/areas/${target}?error=invalid`);
    boundary = shape.data;
  }
  const [clash] = await db.select({ id: areas.id }).from(areas)
    .where(target === "new" ? eq(areas.slug, slug) : and(eq(areas.slug, slug), ne(areas.id, Number(target))));
  if (clash || !slug) redirect(`/admin/site/areas/${target}?error=slug`);
  const values = { nameEn: v.nameEn, nameAr: v.nameAr, slug, wilayatId: v.wilayatId ?? null, lat: v.lat ?? null, lng: v.lng ?? null,
    boundary, active: form.get("active") === "on" };
  let areaId = Number(target);
  const [had] = target === "new" ? [] : await db.select().from(areas).where(eq(areas.id, areaId));
  if (target === "new") [{ id: areaId }] = await db.insert(areas).values(values).returning({ id: areas.id });
  else await db.update(areas).set(values).where(eq(areas.id, areaId));
  if (target === "new") await audit("area_created", "area", areaId, { slug }, user.id);
  else await auditChange("area_updated", "area", areaId, had, values, user.id);
  revalidateTag("aqar-content");
  redirect(`/admin/site/areas/${areaId}?saved=1`);
}

/** One text of the website, in both languages, by the same rules as from the admin's WhatsApp ({parts} stay, the log keeps old and new). */
export async function saveText(form: FormData) {
  const user = await requireUser([...STAFF]);
  const parsed = z.object({ path: z.string().max(200), ar: z.string().trim().max(1500), en: z.string().trim().max(1500), q: z.string().max(200).default(""), original: z.string().optional() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/admin/site?tab=texts&error=invalid");
  const { path, q, original } = parsed.data, had = (await allTexts()).find((x) => x.path === path), back = `/admin/site?tab=texts&q=${encodeURIComponent(q)}`;
  if (!had) redirect(`${back}&error=invalid`);
  const want = original ? { ar: textAt("ar", path), en: textAt("en", path) } : { ar: parsed.data.ar || textAt("ar", path), en: parsed.data.en || textAt("en", path) };
  const changes = (["ar", "en"] as const).filter((l) => want[l] !== had[l]).map((l) => ({ field: l, value: want[l] === textAt(l, path) ? "original" : want[l] }));
  // (The words put back to the original and new ones are saved apart: one call takes one kind.)
  for (const part of [changes.filter((c) => c.value === "original"), changes.filter((c) => c.value !== "original")]) {
    if (!part.length) continue;
    const r = await asActor({ via: "admin", name: user.name, said: "", userId: user.id }, () => changeRecord({ kind: "website_text", id: path, changes: part })) as { error?: string };
    if (r.error) redirect(`${back}&error=parts`);
  }
  revalidateTag("aqar-content");
  redirect(`${back}&saved=1`);
}

const faq = z.object({ questionEn: z.string().max(300), answerEn: z.string().max(3000), questionAr: z.string().max(300), answerAr: z.string().max(3000) });

export async function savePage(form: FormData) {
  const user = await requireUser([...STAFF]);
  const target = String(form.get("id") || "new");
  const parsed = z.object({ type: z.string().trim().min(2).max(40), titleEn: z.string().trim().min(2).max(200), titleAr: z.string().trim().min(2).max(200),
    slug: z.string().trim().max(120).default(""), summaryEn: z.string().max(600).default(""), summaryAr: z.string().max(600).default(""),
    bodyEn: z.string().max(60_000).default(""), bodyAr: z.string().max(60_000).default(""),
    factsEn: z.string().max(4000).default(""), factsAr: z.string().max(4000).default(""), sources: z.string().max(4000).default(""),
    areaId: z.coerce.number().int().positive().optional().or(z.literal("").transform(() => undefined)),
    lastReviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("").transform(() => undefined)),
    faqs: z.preprocess((s) => { try { return JSON.parse(String(s || "[]")); } catch { return null; } }, z.array(faq).max(30)),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect(`/admin/site/pages/${target}?error=invalid`);
  const v = parsed.data;
  const slug = slugify(v.slug || v.titleEn);
  const [clash] = await db.select({ id: pages.id }).from(pages)
    .where(target === "new" ? eq(pages.slug, slug) : and(eq(pages.slug, slug), ne(pages.id, Number(target))));
  if (clash || !slug) redirect(`/admin/site/pages/${target}?error=slug`);
  const values = { ...v, slug, bodyEn: textToHtml(v.bodyEn), bodyAr: textToHtml(v.bodyAr), sources: v.sources || null,
    areaId: v.areaId ?? null, lastReviewed: v.lastReviewed ?? null, published: form.get("published") === "on", updatedAt: new Date() };
  let pageId = Number(target);
  const [had] = target === "new" ? [] : await db.select().from(pages).where(eq(pages.id, pageId));
  if (target === "new") [{ id: pageId }] = await db.insert(pages).values(values).returning({ id: pages.id });
  else await db.update(pages).set(values).where(eq(pages.id, pageId));
  if (target === "new") await audit("page_created", "page", pageId, { slug, published: values.published }, user.id);
  else await auditChange("page_updated", "page", pageId, had, values, user.id);
  revalidateTag("aqar-content");
  redirect(`/admin/site/pages/${pageId}?saved=1`);
}
