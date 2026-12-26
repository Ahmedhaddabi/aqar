// Everything about one of our listings that the admin can change in plain words besides its price, status, place and description: its
// name on the website, type, sale or rent, area, project, unit, video links, owner and photos. Checked here, saved in wa-admin.ts.
import { and, asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { images, projects, properties, REST_PAYMENTS } from "@/db/schema";

import { audit } from "./auth";
import { areaInList, notInList } from "./listing-area";
import { refreshSite } from "./plans";
import { breaksOf } from "./listing-message";
import { changeOffer } from "./offers";
import { notTheirs, valueFor } from "./records";
import { saidNumbers } from "./wa-admin-plans";

type Listing = typeof properties.$inferSelect;
export const LISTING_TYPES = ["Apartment", "Villa", "Land", "Building", "Shop", "Office", "Warehouse", "Showroom", "Room", "Commercial", "Other"] as const;
const TYPE_WORDS: Record<(typeof LISTING_TYPES)[number], RegExp> = {
  Apartment: /شق[ةه]|شقق|استوديو|ستوديو|\b(flat|apartment|studio)s?\b/iu, Villa: /فيل[اه]|فل[ةه]|فلل|\bvillas?\b/iu, Land: /(?<!\p{L})(ال)?[أا]رض(?!\p{L})|[أا]راضي|\b(land|plot)s?\b/iu, Building: /بناي[ةه]|عمار[ةه]|\bbuildings?\b/iu,
  Shop: /محل|دكان|\bshops?\b/iu, Office: /مكتب|مكاتب|\boffices?\b/iu, Warehouse: /مخزن|مخازن|مستودع|\bwarehouses?\b/iu, Showroom: /معرض|\bshowrooms?\b/iu, Room: /غرف[ةه]|سكن مشترك|\brooms?\b/iu, Commercial: /تجاري|\bcommercial\b/iu, Other: /غير ذلك|نوع [آا]خر|\bother\b/iu };
export const listingType = (t: string) => LISTING_TYPES.find((k) => k.toLowerCase() === t.trim().toLowerCase()) ?? LISTING_TYPES.find((k) => TYPE_WORDS[k].test(t));
export const LISTING_FIELDS = {
  name_ar: { type: "string", description: "its name on the website, in Arabic ('سمّها فيلا النخيل'). Without one the website shows \"type in area\". \"-\" goes back to that" }, name_en: { type: "string", description: "the same name in English (translate their Arabic one, so the English page has it too)" },
  type: { type: "string", enum: [...LISTING_TYPES] }, purpose: { type: "string", enum: ["rent", "sale", "sale_or_rent"] }, area: { type: "string", description: "the area as they wrote it" },
  project: { type: "string", description: "the project it belongs to; \"-\" for none" }, unit_number: { type: "string" }, unit_type: { type: "string" },
  exact_on_map: { type: "boolean", description: "show its exact place to customers (true) or only the area (false)" },
  add_videos: { type: "array", items: { type: "string" }, description: "links of videos or posts to show on its page (Instagram, YouTube…); the customer agent sends them too" }, remove_videos: { type: "array", items: { type: "string" }, description: "those links to take off; \"all\" for every one" },
  add_photo_links: { type: "array", items: { type: "string" }, description: "links where its PHOTOS are (an Instagram post, an album); customers get them under 'photo links'. Videos and reels: add_videos" }, remove_photo_links: { type: "array", items: { type: "string" }, description: "those photo links to take off; \"all\" for every one" },
  viewing_days: { type: "array", items: { type: "integer" }, description: "the days THIS property can be seen (0 Sunday … 6 Saturday); [] = the general days again" }, viewing_from: { type: "integer", description: "the hour its viewings start, 24-hour clock ('من 4 العصر' = 16); -1 = the general hour again" }, viewing_to: { type: "integer", description: "the hour its viewings end, 24-hour clock; -1 = the general hour again" },
  viewing_by_team: { type: "boolean", description: "true: no direct booking for this property, our team arranges every viewing (e.g. it is rented and the tenant must agree)" }, viewing_note_ar: { type: "string", description: "what customers should know about seeing it, e.g. 'نرجو تأكيد الحضور قبل ساعتين'; \"-\" takes it off" }, viewing_note_en: { type: "string", description: "the same in English (translate)" },
  contract_months: { type: "integer", description: "its shortest contract in months ('سنة' = 12); -1 = as usual (12)" }, advance_months: { type: "integer", description: "how many months' rent are paid in advance (0 = none); -1 = as usual (1)" },
  rest_payment: { type: "string", enum: [...REST_PAYMENTS, "usual"], description: "how the rest of the contract is paid: cheques (the usual), transfer, monthly, cash, agreed" },
  terms_ar: { type: "string", description: "its other contract terms, one per line; replaces the ones there now; \"-\" takes them off" }, terms_en: { type: "string", description: "the same in English (translate)" },
  lowest_rent: { type: "number", description: "INTERNAL: the lowest monthly rent we accept ('ممكن ننزلها إلى 900', 'أقل سعر 900', 'we can go down to'). Only staff and admins see it; the price on the website and what customers are told stay as they are. -1 takes it off" }, lowest_sale: { type: "number", description: "the same for its sale price" },
  negotiable: { type: "boolean", description: "is its price negotiable ('قابل للتفاوض', 'فيه مجال' = true; 'ثابت', 'نهائي', 'fixed' = false)? Fixed: the agent says so kindly to who asks for less. Negotiable: that chat is passed to the team. Not a price" },
  internal_note: { type: "string", description: "a note about it for staff only (keys, the owner's wishes…), never shown to customers; replaces the one there now; \"-\" takes it off" },
  viewing_breaks: { type: "array", items: { type: "object", properties: { from: { type: "integer" }, to: { type: "integer" } } }, description: "hours inside its viewing times when nobody can see it ('استراحة من 1 إلى 4' = from 13 to 16, 24-hour clock). ALL its breaks: give the ones it keeps too; [] = none any more" },
  owner_name: { type: "string" }, owner_phone: { type: "string" }, internal_title: { type: "string", description: "our own title in the CRM, never shown to customers" },
};
const linksOf = (t: string) => t.split(/\s+/).filter(Boolean);

/** What of the above the admin asked to change, ready to save; or what is wrong. */
export async function listingDetails(p: Listing, input: Record<string, unknown>, said?: string): Promise<{ set: Partial<Listing>; notes: string[] } | { error: string }> {
  const set: Partial<Listing> = {}, notes: string[] = [], no = (why: string) => ({ error: `Nothing was changed: ${why}` });
  const text = (k: string) => (typeof input[k] === "string" && (input[k] as string).trim() ? (input[k] as string).trim() : undefined);
  const texts: { key: "titleAr" | "titleEn" | "title" | "ownerName" | "unitNumber" | "unitType"; from: string; nullable?: true }[] = [{ key: "titleAr", from: "name_ar" }, { key: "titleEn", from: "name_en" }, { key: "title", from: "internal_title" }, { key: "ownerName", from: "owner_name", nullable: true }, { key: "unitNumber", from: "unit_number", nullable: true }, { key: "unitType", from: "unit_type", nullable: true }];
  const given = texts.flatMap((x) => { const v = text(x.from); return v === undefined ? [] : [{ ...x, value: v === "-" ? "" : v, x: { key: x.key, type: "text" as const, names: "" } }]; });
  for (const g of given) {
    if (g.value.length > 120) return no(`${g.from} is too long (at most 120 characters).`);
    const why = g.key === "unitNumber" || g.key === "unitType" ? (said === undefined || !g.value || said.includes(g.value) || notTheirs(g.x, g.value, said) === null ? null : "not in the admin's words") : notTheirs(g.x, g.value, said, given.map((o) => ({ x: o.x, value: o.value })));
    if (why) return no(`${g.from} "${g.value}": ${why}. Use the name exactly as the admin wrote it (the other language may be a translation), or ask what it should be.`);
    set[g.key] = (g.value || (g.nullable ? null : "")) as never;
  }
  const type = text("type");
  if (type) {
    const kind = listingType(type);
    if (!kind) return no(`"${type}" is not one of the types: ${LISTING_TYPES.join(", ")}. If the admin's word is another one (تاون هاوس, شاليه…), offer to use the nearest type and put their word in its name (name_ar).`);
    if (said !== undefined && !TYPE_WORDS[kind].test(said)) return no(`the admin did not say the type "${kind}". Ask which type: ${LISTING_TYPES.join(", ")}.`);
    set.kind = kind;
  }
  const purpose = text("purpose");
  if (purpose) {
    if (!["rent", "sale", "sale_or_rent"].includes(purpose)) return no("purpose is rent, sale or sale_or_rent.");
    // (A rent and a sale have their own price, description and terms: the side it leaves is put aside and comes back with it.)
    const turned = changeOffer(p, purpose as Listing["purpose"]), after = { ...p, ...turned };
    if (Object.keys(turned).length && !turned.descriptionAr && !turned.descriptionEn) {
      delete turned.descriptionAr; delete turned.descriptionEn;
      if (p.descriptionAr || p.descriptionEn) notes.push(`Its description was written for the ${p.purpose} offer and is still the same: read it and ask whether it needs changing.`);
    }
    Object.assign(set, turned, { purpose });
    const missing = [purpose !== "sale" && !after.rentPrice ? "a monthly rent" : "", purpose !== "rent" && !after.salePrice ? "a sale price" : ""].filter(Boolean);
    if (missing.length) notes.push(`It has no ${missing.join(" and no ").replace(/^a |and no a /g, "")} yet, so customers see "price on request": ask the admin for ${missing.join(" and ")}.`);
  }
  const area = text("area");
  if (area) {
    const its = await areaInList(area);
    if (!its) return no(notInList(area));
    set.areaId = its.id;
    if (p.lat != null) notes.push("Its point on the map did not move: if the place was wrong too, ask for its Google Maps link.");
  }
  const project = text("project");
  if (project === "-") set.projectId = null;
  else if (project) {
    const v = await valueFor({ key: "project", type: "project", names: "" }, project);
    if ("error" in v) return no(`${v.error}.`);
    set.projectId = Number(v.value);
    const [pr] = await db.select().from(projects).where(eq(projects.id, set.projectId));
    notes.push(`From now on it is shown on the page of the project "${pr?.nameAr || pr?.nameEn}", not as a listing of its own.`);
  }
  if (typeof input.exact_on_map === "boolean") {
    if (input.exact_on_map && (p.lat == null || p.lng == null)) return no("it has no exact place yet. Ask for its Google Maps link (set_listing_location).");
    set.showExactLocation = input.exact_on_map;
  }
  const phone = text("owner_phone");
  if (phone === "-") set.ownerPhone = null;
  else if (phone) {
    const v = await valueFor({ key: "owner_phone", type: "phone", names: "" }, phone);
    if ("error" in v) return no(`${v.error}.`);
    const why = notTheirs({ key: "owner_phone", type: "phone", names: "" }, v.value, said);
    if (why) return no(`${why}.`);
    set.ownerPhone = String(v.value);
  }
  const list = (k: string) => (Array.isArray(input[k]) ? (input[k] as unknown[]).map((x) => String(x).trim()).filter(Boolean) : text(k) ? linksOf(text(k)!) : []);
  const flat = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
  // An Instagram post is photos and a reel is a video, whichever list it was handed in for.
  const isPost = (u: string) => /instagram\.com\/(?:[^/\s]+\/)?p\//i.test(u), isVideo = (u: string) => /instagram\.com\/(?:[^/\s]+\/)?(?:reels?|tv)\/|youtu\.?be|tiktok\.com|vimeo\.com/i.test(u);
  const handed = { videos: list("add_videos"), photos: list("add_photo_links") }, given2 = [...handed.videos, ...handed.photos];
  for (const kind of ["videos", "photos"] as const) {
    const more = given2.filter((u) => (isPost(u) ? "photos" : isVideo(u) ? "videos" : handed.photos.includes(u) ? "photos" : "videos") === kind), less = list(kind === "videos" ? "remove_videos" : "remove_photo_links"), key = kind === "videos" ? "mediaLinks" as const : "photoLinks" as const;
    if (!more.length && !less.length) continue;
    let now = linksOf(p[key]);
    if (less.some((x) => /^(all|الكل|كل)/i.test(x))) now = [];
    for (const u of less) now = now.filter((x) => flat(x) !== flat(u));
    for (const u of more) {
      const v = await valueFor({ key: kind === "videos" ? "add_videos" : "add_photo_links", type: "url", names: "" }, u);
      if ("error" in v) return no(`"${u}" is not a full https link.`);
      if (said !== undefined && !said.toLowerCase().includes(flat(u))) return no(`the admin did not send the link ${u}. Use only links from their messages.`);
      if (!now.some((x) => flat(x) === flat(u))) now.push(u);
    }
    if (now.length > 20) return no("at most 20 links fit on one listing.");
    set[key] = now.join("\n");
    if (kind === "videos" && more.some((u) => !/instagram\.com|youtu\.?be/i.test(u))) notes.push("Only Instagram and YouTube links play on the page itself; the others are given to customers by the agent.");
  }
  // When it can be seen, and its contract terms: the admin's own days and numbers, in digits or in words.
  const spoken = said === undefined ? null : saidNumbers(said), has = (...n: number[]) => !spoken || n.some((x) => spoken.includes(x));
  const hourSaid = (v: number) => has(v, v > 12 ? v - 12 : v === 0 ? 12 : v) || (v === 12 && /ظهر|noon/i.test(said ?? "")) || (v === 24 && /منتصف|midnight/i.test(said ?? "")) || SPOKEN_HOUR(said ?? "", v);
  const hour = (k: string, name: "viewingStart" | "viewingEnd") => {
    const v = input[k];
    if (typeof v !== "number" || !Number.isInteger(v)) return null;
    if (v === -1) { set[name] = null; return null; }
    if (v < 0 || v > 24) return `${k} is an hour from 0 to 24.`;
    if (!hourSaid(v)) return `the admin did not say the hour ${v}. Ask from which hour to which hour.`;
    set[name] = v;
    return null;
  };
  const wrongHour = hour("viewing_from", "viewingStart") ?? hour("viewing_to", "viewingEnd");
  if (wrongHour) return no(wrongHour);
  const from = "viewingStart" in set ? set.viewingStart : p.viewingStart, to = "viewingEnd" in set ? set.viewingEnd : p.viewingEnd;
  if (from != null && to != null && to <= from) { if ("viewingEnd" in set && "viewingStart" in set) return no("its viewings would end before they start. Ask from which hour to which hour."); if ("viewingStart" in set) set.viewingEnd = null; else return no(`its viewings start at ${from}:00, so they can't end at ${to}:00. Ask for both hours.`); }
  if (Array.isArray(input.viewing_days)) {
    const days = [...new Set(input.viewing_days.map(Number).filter((d) => d >= 0 && d <= 6))];
    if (days.length && said !== undefined && !/سبت|[أا]حد|[إا]ثنين|ثلاثاء|[أا]ربعاء|خميس|جمع[ةه]|يومي|كل يوم|كل (ال)?[أا]يام|[أا]يام|\b(sun|mon|tues|wednes|thurs|fri|satur)day|every ?day|week/iu.test(said)) return no("the admin did not say which days.");
    set.viewingDays = days.join(",");
  }
  for (const [k, name, listed] of [["lowest_rent", "lowestRent", p.rentPrice], ["lowest_sale", "lowestSale", p.salePrice]] as const) {
    const v = input[k];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    if (v === -1) { set[name] = null; continue; }
    if (v <= 0 || !has(v)) return no(`the admin did not say ${v}. Ask what the lowest price is.`);
    if (listed && v > Number(listed)) return no(`${v} is above the price on the website (${listed}). If the price itself changes, that is set_listing_price.`);
    set[name] = v;
    notes.push(`${v} OMR is kept as the lowest price: internal, only in the CRM and here. Customers are still told ${listed ?? "the listed price"}.`);
  }
  if (Array.isArray(input.viewing_breaks)) {
    const wanted = input.viewing_breaks.map((b) => { const x = b as { from?: unknown; to?: unknown }; return [Number(x?.from), Number(x?.to)] as const; }), had = breaksOf(p.viewingBreaks).flat();
    for (const [a, b] of wanted) {
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b > 24 || b <= a) return no("a break has an hour it starts and a later hour it ends (24-hour clock). Ask from when to when.");
      const unsaid = [a, b].find((h) => !had.includes(h) && !hourSaid(h));
      if (unsaid !== undefined) return no(`the admin did not say the hour ${unsaid}. Ask from when to when the break is.`);
    }
    const start = "viewingStart" in set ? set.viewingStart : p.viewingStart, end = "viewingEnd" in set ? set.viewingEnd : p.viewingEnd;
    if (start != null && end != null && wanted.some(([a, b]) => a <= start && b >= end)) return no("that break covers all its viewing hours. Ask for the break again, or whether nobody can see it at all.");
    set.viewingBreaks = breaksOf(wanted.map((b) => b.join("-")).join(",")).map((b) => b.join("-")).join(",");
    notes.push(set.viewingBreaks ? "The agent leaves these hours out of the times it offers and books, from now on. They are not shown on the website." : "No breaks any more: the agent offers all its viewing hours again.");
  }
  if (typeof input.negotiable === "boolean") {
    if (said !== undefined && !/تفاوض|مفاوض|ثابت|نهائي|مجال|negotia|\bfixed\b|\bfinal\b|\bfirm\b/iu.test(said)) return no("the admin did not say whether the price is negotiable or fixed. Ask them.");
    set.negotiable = input.negotiable;
    notes.push(input.negotiable ? "From now on, a customer who asks for a lower price is passed to the team with the whole chat; the agent gives no discount itself." : "From now on, a customer who asks for a lower price is told kindly that it is fixed.");
  }
  if (typeof input.viewing_by_team === "boolean") set.viewingByTeam = input.viewing_by_team;
  const months = (k: string, name: "contractMinMonths" | "advanceMonths", words: (n: number) => boolean) => {
    const v = input[k];
    if (typeof v !== "number" || !Number.isInteger(v)) return null;
    if (v === -1) { set[name] = null; return null; }
    if (v < 0 || v > 120) return `${k} is a number of months.`;
    if (said !== undefined && !has(v, ...(v % 12 === 0 && v ? [v / 12] : [])) && !words(v)) return `the admin did not say ${v} month(s). Ask how many.`;
    set[name] = v;
    return null;
  };
  const t = said ?? "";
  const inWords = (n: number) => (n === 1 && /شهر(?!ين)|\bmonth\b/iu.test(t)) || (n === 2 && /شهرين/u.test(t)) || (n === 12 && /سن[ةه](?!\p{L})|\byear\b/iu.test(t)) || (n === 24 && /سنتين|two years/iu.test(t)) || (n === 6 && /(نص|نصف) سن[ةه]|half a year/iu.test(t)) || (n === 0 && /بدون|ما في|ما شي|\bno\b|without/iu.test(t));
  const wrongMonths = months("contract_months", "contractMinMonths", inWords) ?? months("advance_months", "advanceMonths", inWords);
  if (wrongMonths) return no(wrongMonths);
  const rest = text("rest_payment");
  if (rest) {
    if (rest !== "usual" && !(REST_PAYMENTS as readonly string[]).includes(rest)) return no(`rest_payment is one of: ${REST_PAYMENTS.join(", ")}, usual.`);
    if (said !== undefined && rest !== "usual" && !({ cheques: /شيك|cheque|check/i, transfer: /تحويل|حوال[ةه]|transfer|bank/i, monthly: /شهر|month/i, cash: /كاش|نقد|cash/i, agreed: /اتفاق|يتفق|agree/i } as Record<string, RegExp>)[rest].test(said)) return no("the admin did not say how the rest is paid. Ask them.");
    set.restPayment = rest === "usual" ? "" : (rest as Listing["restPayment"]);
  }
  const pairs = [["terms_ar", "termsAr"], ["terms_en", "termsEn"], ["viewing_note_ar", "viewingNoteAr"], ["viewing_note_en", "viewingNoteEn"], ["internal_note", "internalNote"]] as const;
  const wrote = pairs.flatMap(([k, name]) => { const v = text(k); return v === undefined ? [] : [{ k, name, value: v === "-" ? "" : v.slice(0, 1500), x: { key: name, type: "long" as const, names: "" } }]; });
  for (const w of wrote) {
    const why = notTheirs(w.x, w.value, said, wrote.map((o) => ({ x: o.x, value: o.value })));
    if (why) return no(`${w.k}: ${why}. Use what the admin wrote (the other language may be a translation).`);
    set[w.name] = w.value;
  }
  return { set, notes };
}
/** "خمس العصر", "ست المسا": an hour said in a word. */
const HOUR_WORDS = ["وحد[ةه]", "ثنتين", "ثلاث", "[أا]ربع", "خمس", "ست", "سبع", "ثمان", "تسع", "عشر", "حد[اع]?عش", "اثن[اع]?عش"];
const SPOKEN_HOUR = (t: string, h: number) => new RegExp(`(?<!\\p{L})(?:ال)?${HOUR_WORDS[((h % 12) || 12) - 1]}(?:[ةه])?(?!\\p{L})`, "u").test(t);

// ---- Photos ----------------------------------------------------------------------------------------------------------
type Photo = typeof images.$inferSelect;
export type PhotoUndo = { photos: number; cover: string | null; rows: Photo[]; /** how they stood after the change: undone only while they still do */ now?: string[] };
const photoRows = (id: number) => db.select().from(images).where(and(eq(images.ownerType, "property"), eq(images.ownerId, id))).orderBy(asc(images.sort), asc(images.id));
/** The listing's photos in the order of its page: the cover, then the rest. */
export async function photosNow(p: Pick<Listing, "id" | "coverImage">) {
  const rows = await photoRows(p.id), urls = [...new Set([p.coverImage, ...rows.map((r) => r.url)].filter((u): u is string => !!u))];
  return { rows, urls };
}
/** Saves the photos in this order (first = cover); those not in it are taken off. Undo puts the old set back. */
export async function savePhotos(p: Pick<Listing, "id" | "coverImage">, urls: string[], action: string, data: { before: Record<string, unknown>; after: Record<string, unknown> }, captions: Record<string, { ar?: string | null; en?: string | null }> = {}) {
  const rows = await photoRows(p.id), undo: PhotoUndo = { photos: p.id, cover: p.coverImage, rows, now: urls };
  await db.transaction(async (tx) => {
    await tx.delete(images).where(and(eq(images.ownerType, "property"), eq(images.ownerId, p.id)));
    if (urls.length) await tx.insert(images).values(urls.map((url, i) => { const had = rows.find((r) => r.url === url), c = captions[url]; return { ownerType: "property" as const, ownerId: p.id, url, sort: i, captionAr: c && "ar" in c ? c.ar || null : had?.captionAr ?? null, captionEn: c && "en" in c ? c.en || null : had?.captionEn ?? null }; }));
    await tx.update(properties).set({ coverImage: urls[0] ?? null, updatedAt: new Date() }).where(eq(properties.id, p.id));
  });
  await refreshSite();
  await audit(action, "property", p.id, { ...data, undo });
}
export async function undoPhotos(u: PhotoUndo) {
  const [p] = await db.select().from(properties).where(eq(properties.id, u.photos));
  if (!p) return { error: "Nothing was undone: the listing no longer exists." };
  const now = await photosNow(p);
  if (u.now && u.now.join() !== now.urls.join()) return { error: `Nothing was undone: the photos of ${p.code} were changed again since then. Ask the admin what they want them to be.` };
  const urls = [...new Set([u.cover, ...u.rows.map((r) => r.url)].filter((x): x is string => !!x))];
  await savePhotos(p, urls, "wa_admin_photos_edited", { before: { photos: now.urls.length }, after: { photos: urls.length } }, Object.fromEntries(urls.map((url) => { const r = u.rows.find((x) => x.url === url); return [url, { ar: r?.captionAr ?? null, en: r?.captionEn ?? null }]; })));
  return { ok: true, undone: "the photos are as they were before", code: p.code, photos_now: urls.length };
}
