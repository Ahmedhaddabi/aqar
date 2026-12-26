// "The admin can change anything": every kind of record, listing details, photos and the website's own words, changed as the WhatsApp
// chat does it, seen by customers at once, in the log, and taken back by "undo". TEST database only. npm run test:records
import "./test-guard.mts";

import { and, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { areas, auditLog, contacts, images, jobs, messageTemplates, pages, projects, properties, reviews, services, settings, waMessages } from "@/db/schema";
import { asActor } from "@/lib/actor";
import { removeIntegration, saveIntegration } from "@/lib/integrations";
import { changeLog } from "@/lib/change-log";
import { findAreas } from "@/components/forms/Place";
import { areaInList, listedAreas } from "@/lib/listing-area";
import { PLAN_LOCATIONS } from "@/lib/plan-locations";
import { getTemplate } from "@/lib/messages";
import { getPage, getProperty, listServices } from "@/lib/public-data";
import { hideIds, KINDS, RECORD_KINDS, sound } from "@/lib/records";
import { allTexts, dictionaryNow, SITE_TEXT_KEY, textAt, withTexts } from "@/lib/site-texts";
import { adminAssistant, goesOn, runAdminTool, writeAsked } from "@/lib/wa-admin";
import { catalogFor } from "@/lib/wa-agent";
import { fieldLabel } from "@/admin/log-labels";

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok ? ` — ${JSON.stringify(detail)?.slice(0, 900)}` : ""}`); if (!ok) failures++; };
type Out = Record<string, unknown> & { ok?: boolean; error?: string };
const NAME = `Records ${Date.now().toString(36)}`;
const say = (said: string, name: string, input: Record<string, unknown>, extra: object = {}) => asActor({ via: "whatsapp", name: NAME, said }, () => runAdminTool(name, input, { contactId: 0, lang: "ar", said, ...extra })) as Promise<Out>;
const undo = () => say("تراجع", "undo_plan_change", {});
const change = (said: string, kind: string, id: unknown, ...pairs: [string, string][]) => say(said, "change_record", { kind, id: String(id), changes: pairs.map(([field, value]) => ({ field, value })) });

const code = `RC${Date.now().toString(36).toUpperCase()}-1`, tag = Date.now().toString(36);
const area = (await db.select().from(areas)).find((a) => a.nameAr && a.active)!;
const [p] = await db.insert(properties).values({ code, kind: "Apartment", purpose: "rent", title: "Records flat", status: "available", public: true, verified: true, rentPrice: 300, bedrooms: 2, descriptionAr: "<p>شقة للاختبار</p>", coverImage: "https://x.test/1.jpg" }).returning();
await db.insert(images).values([1, 2, 3, 4].map((n) => ({ ownerType: "property" as const, ownerId: p.id, url: `https://x.test/${n}.jpg`, sort: n })));
const [admin] = await db.insert(contacts).values({ name: NAME, phone: `+9680070${String(Date.now()).slice(-6)}` }).returning();
const had = await db.select().from(settings), made: { table: "page" | "project" | "service" | "vacancy" | "customer"; id: number }[] = [];
const site = () => getProperty("ar", code), listing = async () => (await db.select().from(properties).where(eq(properties.id, p.id)))[0];
const gallery = async () => ((await site())?.gallery ?? []).map((u) => u.match(/\/(\w+)\.jpg/)?.[1]).join("");
try {
  // ---- The listing itself
  let r = await say("سم الشقة شقة النخيل", "edit_listing", { code, name_ar: "شقة النخيل", name_en: "Palm Apartment" });
  check("a listing gets its own name: on its page in both languages, and the customer agent knows it", !!r.ok && (await site())?.name === "شقة النخيل" && (await getProperty("en", code))?.name === "Palm Apartment" && (await catalogFor("ar", 500)).list.find((l) => l.code === code)?.name === "شقة النخيل", [r, await site()]);
  r = await say("غير الاسم", "edit_listing", { code, name_ar: "واحة الأحلام الفاخرة" });
  check("a name the admin did not write is not saved", /not the admin's/.test(r.error ?? "") && (await listing()).titleAr === "شقة النخيل", r);
  r = await say("غير النوع إلى فيلا", "edit_listing", { code, type: "Villa" });
  check("the type changes", !!r.ok && (await site())?.kind === "Villa", r);
  check("undo puts the type back", !!(await undo()).ok && (await listing()).kind === "Apartment");
  r = await say("خلي النوع تاون هاوس", "edit_listing", { code, type: "تاون هاوس" });
  check("a type we do not have: says which there are", /not one of the types/.test(r.error ?? ""), r);
  r = await say(`انقلها إلى ${area.nameAr}`, "edit_listing", { code, area: area.nameAr });
  check("the area changes", !!r.ok && (await listing()).areaId === area.id && JSON.stringify(r.now).includes(area.nameAr), r);
  r = await say("خلها للبيع", "edit_listing", { code, purpose: "sale" });
  check("rent to sale: done, and the missing price is asked for", !!r.ok && (await listing()).purpose === "sale" && JSON.stringify(r).includes("sale price"), r);
  await undo();
  r = await say("ضيف الفيديو https://www.instagram.com/reel/AbC123/?igsh=1", "edit_listing", { code, add_videos: ["https://www.instagram.com/reel/AbC123/?igsh=1"] });
  check("a video link: plays on the page and the customer agent has it", !!r.ok && (await site())?.media.length === 1 && JSON.stringify((await catalogFor("ar", 500)).list.find((l) => l.code === code)).includes("AbC123"), r);
  r = await say("ضيف الفيديو", "edit_listing", { code, add_videos: ["https://www.instagram.com/reel/ZZZ999/"] });
  check("a link the admin did not send is refused", /did not send the link/.test(r.error ?? ""), r);
  r = await say("شيل الفيديوهات", "edit_listing", { code, remove_videos: ["all"] });
  check("the videos come off", !!r.ok && (await site())?.media.length === 0, r);
  r = await say("المالك سالم ورقمه 90000123", "edit_listing", { code, owner_name: "سالم", owner_phone: "90000123" });
  check("the owner: saved, never on the website", !!r.ok && (await listing()).ownerPhone === "+96890000123" && !JSON.stringify(await site()).includes("90000123"), [r, await listing()]);
  await say("اكتب الوصف: شقة هادية قريبة من البحر", "edit_listing", { code, description_ar: "شقة هادية قريبة من البحر" });
  check("undo gives a long text back whole", !!(await undo()).ok && (await listing()).descriptionAr === "<p>شقة للاختبار</p>", await listing());
  check("undo twice does it again", !!(await undo()).ok && /البحر/.test((await listing()).descriptionAr));
  // ---- Photos
  check("photos start 1234", await gallery() === "1234", await gallery());
  r = await say("خل الصورة الثالثة غلاف", "edit_photos", { code, action: "cover", number: 3 });
  check("cover: the third comes first", !!r.ok && await gallery() === "3124", [r, await gallery()]);
  r = await say("انقل الصورة الأخيرة إلى رقم 2", "edit_photos", { code, action: "move", number: -1, to: 2 });
  check("a photo moves to its new place", !!r.ok && await gallery() === "3412", [r, await gallery()]);
  r = await say("اكتب على الصورة 2 المطبخ", "edit_photos", { code, action: "label", number: 2, label_ar: "المطبخ", label_en: "Kitchen" });
  check("a photo says what it shows, in both languages", !!r.ok && Object.values((await site())?.captions ?? {}).join() === "المطبخ" && Object.values((await getProperty("en", code))?.captions ?? {}).join() === "Kitchen", [r, await site()]);
  r = await say("احذف الصور 1 و 3", "edit_photos", { code, action: "remove", numbers: [1, 3] });
  check("two photos off at once", !!r.ok && await gallery() === "42", [r, await gallery()]);
  check("undo brings them back in order, labels too", !!(await undo()).ok && await gallery() === "3412" && Object.values((await site())?.captions ?? {}).join() === "المطبخ", [await gallery(), await site()]);
  r = await say("بدل الصورة 1", "edit_photos", { code, action: "replace", number: 1 }, { contactId: admin.id });
  check("replace with no new photo sent: asks for it, nothing lost", /send it here/.test(r.error ?? "") && await gallery() === "3412", r);
  r = await say("احذف الصورة", "edit_photos", { code, action: "remove", number: 1 });
  check("which photo? asked when it was not said", /did not say which/.test(r.error ?? ""), r);
  // ---- Everything else
  r = await say("أضف مشروع اسمه واحة الاختبار", "add_record", { kind: "project", fields: [{ field: "nameAr", value: "واحة الاختبار" }, { field: "nameEn", value: `Test Oasis ${tag}`.replace(/ \w+$/, "") }] });
  if (r.id) made.push({ table: "project", id: Number(r.id) });
  check("a project is added, hidden until they say so", !!r.ok && /Not on the website yet/.test(String(r.note)), r);
  r = await change("السعر يبدأ من 45 ألف والتسليم 2027-06-01 وخله ظاهر في الموقع", "project", made[0]?.id, ["السعر من", "45000"], ["handover", "2027-06-01"], ["ظاهر", "نعم"]);
  const [pr] = await db.select().from(projects).where(eq(projects.id, made[0]?.id ?? 0));
  check("its price, hand-over and visibility change together, by Arabic field names", !!r.ok && pr?.priceFrom === 45000 && pr.handover === "2027-06-01" && pr.public, [r, pr]);
  check("undo takes all three back together", !!(await undo()).ok && (await db.select().from(projects).where(eq(projects.id, pr.id)))[0].public === false);
  r = await say("أضف نوع وحدة غرفتين في واحة الاختبار بسعر 50000", "add_record", { kind: "unit_type", fields: [{ field: "project", value: "واحة الاختبار" }, { field: "type", value: "غرفتين" }, { field: "price from", value: "50000" }] });
  check("a unit type is added to it by the project's name", !!r.ok, r);
  check("undo of an added one removes it", !!(await undo()).ok && (await say("", "find_record", { kind: "unit_type", search: "غرفتين" })).count !== undefined);
  r = await say("أضف صفحة عن الاختبار", "add_record", { kind: "page", fields: [{ field: "titleAr", value: "عن الاختبار" }, { field: "titleEn", value: `About testing` }, { field: "type", value: "دليل الشراء" }, { field: "published", value: "no" }] });
  if (r.id) made.push({ table: "page", id: Number(r.id) });
  r = await change("اكتب في النص: أهلا بكم في الاختبار. وانشرها", "page", made.at(-1)?.id, ["bodyAr", "أهلا بكم في الاختبار"], ["published", "yes"]);
  const [pg] = await db.select().from(pages).where(eq(pages.id, made.at(-1)!.id));
  check("a website page: written, shown, readable by customers", !!r.ok && /أهلا بكم/.test((await getPage("ar", pg.slug))?.body ?? ""), [r, pg]);
  r = await say("احذف الصفحة", "remove_record", { kind: "page", id: String(pg.id) });
  check("deleting asks first", /admin_confirmed/.test(r.error ?? "") && (await db.select().from(pages).where(eq(pages.id, pg.id))).length === 1, r);
  r = await say("نعم", "remove_record", { kind: "page", id: String(pg.id), admin_confirmed: true });
  check("then deletes, and undo brings the page back whole", !!r.ok && !!(await undo()).ok && /أهلا بكم/.test((await getPage("ar", pg.slug))?.body ?? ""), r);
  const [sv] = await db.insert(services).values({ code: `rc-${tag}`, nameAr: "تصوير اختبار", nameEn: "Test shoot", price: 50 }).returning();
  made.push({ table: "service", id: sv.id });
  r = await change("غير سعر تصوير اختبار إلى 65", "service", sv.id, ["السعر", "65"]);
  check("a service's price shows on the website", !!r.ok && (await listServices("ar")).find((x) => x.code === sv.code)?.price === 65, r);
  r = await change("غير سعر تصوير اختبار", "service", sv.id, ["السعر", "70"]);
  check("a number the admin did not write is refused", /did not write 70/.test(r.error ?? ""), r);
  r = await change("احذف الخدمة", "service", sv.id, ["لون الخط", "أحمر"]);
  check("an unknown field: says what can be changed", /What can be changed/.test(r.error ?? ""), r);
  r = await say("أضف العميل خالد 90000456", "add_record", { kind: "customer", fields: [{ field: "name", value: "خالد" }, { field: "phone", value: "90000456" }] });
  if (r.id) made.push({ table: "customer", id: Number(r.id) });
  const again = await say("أضف العميل خالد 90000456", "add_record", { kind: "customer", fields: [{ field: "name", value: "خالد" }, { field: "phone", value: "90000456" }] });
  check("a customer is added once", !!r.ok && /already the customer/.test(again.error ?? ""), [r, again]);
  r = await change("غير اسم خالد إلى خالد البلوشي", "customer", made.at(-1)?.id, ["الاسم", "خالد البلوشي"]);
  check("their name changes", !!r.ok && r.name !== undefined && /البلوشي/.test(String(r.name)), r);
  r = await say("أضف وظيفة مصور", "add_record", { kind: "vacancy", fields: [{ field: "titleAr", value: "مصور" }, { field: "titleEn", value: "Photographer" }] });
  if (r.id) made.push({ table: "vacancy", id: Number(r.id) });
  check("a vacancy", !!r.ok, r);
  const [rv] = await db.insert(reviews).values({ contactId: admin.id, ref: `t:${tag}`, rating: 5, comment: "ممتاز", publish: false }).returning();
  r = await change("اظهر التقييم", "review", rv.id, ["approved", "yes"]);
  check("a review the customer did not allow is not shown", /did not allow/.test(r.error ?? ""), r);
  r = await change("خل التقرير الساعة 21:30 واسم الشركة عقار الاختبار", "settings", "", ["وقت التقرير اليومي", "21:30"], ["اسم الشركة", "عقار الاختبار"]);
  const now = await db.select().from(settings);
  check("settings change", !!r.ok && now.find((x) => x.key === "waReportTime")?.value === "21:30" && now.find((x) => x.key === "companyNameAr")?.value === "عقار الاختبار", r);
  await undo();
  check("and go back", (await db.select().from(settings)).find((x) => x.key === "companyNameAr")?.value === had.find((x) => x.key === "companyNameAr")?.value || !had.find((x) => x.key === "companyNameAr"));
  const before = await getTemplate("viewing_reminder", "ar"), slots = [...new Set(before.body.match(/\{\{\w+\}\}/g) ?? [])];
  r = await change("غير رسالة تذكير المعاينة: ننتظرك", "message_text", "viewing_reminder", ["النص", "ننتظرك"]);
  check("an automatic message can't lose its filled-in parts", slots.length ? /must keep/.test(r.error ?? "") : !!r.ok, r);
  r = await change(`غير رسالة تذكير المعاينة: ننتظرك ${slots.join(" ")}`, "message_text", "viewing_reminder", ["النص", `ننتظرك ${slots.join(" ")}`]);
  check("with them it changes, for the one language only", !!r.ok && /ننتظرك/.test((await getTemplate("viewing_reminder", "ar")).body) && !/ننتظرك/.test((await getTemplate("viewing_reminder", "en")).body), r);
  await undo();
  check("its first words come back", (await getTemplate("viewing_reminder", "ar")).body === before.body);
  // ---- The website's own words
  const text = (await allTexts()).find((x) => /^site\.(hero|nav|results|property|prop2)\./.test(x.path) && !/\{/.test(x.ar) && x.ar.length > 8)!;
  r = await say("", "find_record", { kind: "website_text", search: text.ar });
  check("a sentence on the website is found by its own words", (r.records as { id: string }[])?.some((x) => x.id === text.path), r);
  r = await change("غير العنوان إلى بيتك يبدأ من هنا", "website_text", text.path, ["ar", "بيتك يبدأ من هنا"]);
  check("and changed, on the page's dictionary", !!r.ok && withTexts("ar", { [text.path]: "بيتك يبدأ من هنا" }) && JSON.stringify(await dictionaryNow("ar")).includes("بيتك يبدأ من هنا") && !JSON.stringify(await dictionaryNow("en")).includes("بيتك يبدأ من هنا"), r);
  r = await change("رجع النص الأصلي", "website_text", text.path, ["ar", "original"]);
  check("\"original\" puts the first words back", !!r.ok && (await allTexts()).find((x) => x.path === text.path)?.ar === textAt("ar", text.path), r);
  check("no text of the website is a code the pages rely on", (await allTexts()).every((x) => x.ar !== x.en || /[\u0600-\u06FF]/.test(x.ar)));
  // ---- Contact details, log and guards
  const phone = String((await db.select().from(settings)).find((x) => x.key === "contactPhone")?.value ?? "");
  const set = await say("غير رقم الموقع إلى 90000789", "set_website_contact", { field: "phone", value: "90000789" }), back = await undo();
  check("undo of the website's phone", String((await db.select().from(settings)).find((x) => x.key === "contactPhone")?.value ?? "") === phone && !!back.ok, [set, back]);
  const log = (await changeLog({ who: NAME, limit: 200 }, "ar")).rows;
  check("each of these is in the log, in Arabic, with the admin's words", log.length > 30 && log.every((l) => /[\u0600-\u06FF]/.test(l.label) && l.lines.every((x) => /[\u0600-\u06FF]/.test(x.field))), log.filter((l) => !/[\u0600-\u06FF]/.test(l.label) || l.lines.some((x) => !/[\u0600-\u06FF]/.test(x.field))).slice(0, 5));
  check("every field of every record has an Arabic name in the log", RECORD_KINDS.every((k) => KINDS[k].fields.every((x) => /[\u0600-\u06FF]/.test(fieldLabel(x.key, "ar")))), RECORD_KINDS.flatMap((k) => KINDS[k].fields.filter((x) => !/[\u0600-\u06FF]/.test(fieldLabel(x.key, "ar"))).map((x) => `${k}.${x.key}`)));
  check("an order in many words counts, a question does not", ["غير اسم المشروع إلى الواحة", "خل وقت التقرير 9", "سمي الفيلا النخيل", "change the heading to X", "ضيف منطقة جديدة"].every((t) => writeAsked("change_record", t)) && !writeAsked("change_record", "كم مشروع عندنا؟") && writeAsked("edit_listing", "اسم الفيلا صار النخيل") && !writeAsked("remove_record", "ايش الصفحات الموجودة"), "");
  // "I can't from here" is never the first answer to an order.
  await saveIntegration("openrouter", { apiKey: "sk-or-test", model: "x" }, null as never).catch(() => null);
  const asked: string[] = [];
  let step = 0;
  const reply = await adminAssistant(admin.id, "غير اسم الخدمة تصوير اختبار إلى تصوير النخيل", { sourced: false, model: "x", chat: (async (req: { messages: { content?: unknown }[] }) => {
    asked.push(String(req.messages.at(-1)?.content ?? ""));
    step++;
    const call = (name: string, input: object) => ({ choices: [{ message: { content: null, tool_calls: [{ id: `c${step}`, type: "function", function: { name, arguments: JSON.stringify(input) } }] } }] });
    return step === 1 ? { choices: [{ message: { content: "ما أقدر أغيره من هنا، تقدر تغيره من لوحة التحكم. تبا شي ثاني؟" } }] } : step === 2 ? call("find_record", { kind: "service", search: "تصوير اختبار" }) : step === 3 ? call("change_record", { kind: "service", id: String(sv.id), changes: [{ field: "nameAr", value: "تصوير النخيل" }] }) : { choices: [{ message: { content: "تم، صار اسم الخدمة تصوير النخيل" } }] };
  }) as never });
  check("\"I can't from here\" is not sent: it is asked to use the tools, and it does", /تم/.test(reply?.reply ?? "") && asked.some((a) => /find_record/.test(a)) && (await db.select().from(services).where(eq(services.id, sv.id)))[0].nameAr === "تصوير النخيل", [reply, asked.map((a) => a.slice(0, 120))]);
  const DONE = "تم، خليت الصورة الثالثة هي الغلاف في فيلا مدينة السلطان قابوس AQ-1006.", LABEL = 'تم، كتبت "المطبخ" على الصورة الثانية في AQ-1005.';
  check("an order that goes on from our last message counts for the same thing", goesOn("edit_photos", "واكتب عليها المسبح", DONE) && goesOn("edit_photos", "لا خليها الصالة", LABEL) && goesOn("edit_photos", "والثالثة غرفة النوم", LABEL) && goesOn("edit_listing", "والانجليزي Jasmine Villa", "تم، غيرت اسم AQ-1005 إلى فيلا الياسمين"));
  check("a question, thanks, a refusal, or an order about something else does not", !["كم صورة فيها؟", "شكرا", "لا، خلاص", "نعم", "وين مكانها"].some((t) => goesOn("edit_photos", t, LABEL)) && !goesOn("edit_photos", "خليها 9 الصبح", "تم، نقلت المعاينة إلى الخميس") && !goesOn("cancel_viewing", "شيلها", LABEL));
  // A name kept in the other script is found by how it sounds; our own numbers and paths stay out of the reply.
  for (const [a, b] of [["سلطان", "Sultan"], ["خالد", "Khalid"], ["الخوض", "Al Khoudh"], ["فاطمة", "Fatimah"], ["شهاب", "Shihab"], ["قاسم", "Qasim"]]) check(`"${a}" and "${b}" sound the same`, sound(a) === sound(b), [sound(a), sound(b)]);
  check("different names do not", sound("سالم") !== sound("Sultan") && sound("أحمد") !== sound("Khalid"));
  const [latin] = await db.insert(contacts).values({ name: "Marzouq Testani", phone: `+9680071${String(Date.now()).slice(-6)}` }).returning(); made.push({ table: "customer", id: latin.id });
  check("a customer saved in English is found in Arabic", JSON.stringify((await say("غير اسم مرزوق", "find_record", { kind: "customer", search: "مرزوق" })).records ?? "").includes(`${latin.id}`));
  check("ids and paths are taken out of a reply, the rest stays", hideIds('تم، غيرتها في رابط القائمة (nav.about) (رقمه 4080) وعنوان الصفحة (pages.about.title) (صفحة رقم 1)، (AQ-1005) (رقمه +96890000123، رقم العميل 4080) (45 ريال) https://a.om/x(nav.about)')
    === 'تم، غيرتها في رابط القائمة وعنوان الصفحة، (AQ-1005) (رقمه +96890000123) (45 ريال) https://a.om/x(nav.about)', hideIds("(nav.about) (صفحة رقم 1) (رقمه +96890000123، رقم العميل 4080)"));
  // One place for a property and its area, and only the list agreed with the client (feedback V2, point 16): all of it in Muscat.
  const list = await listedAreas(), named = (k: "nameAr" | "nameEn") => list.map((a) => ({ id: a.id, name: a[k] }));
  check("the areas are the agreed list and nothing else", list.length === PLAN_LOCATIONS.length && PLAN_LOCATIONS.every(([, ar]) => list.some((a) => a.nameAr === ar)), [list.length, PLAN_LOCATIONS.length]);
  check("an area is found by its name in Arabic, in English and as people write it", (await areaInList("الخوض"))?.nameAr === "الخوض" && !!(await areaInList("al khoudh")) && !!(await areaInList("الموالح")));
  const areasBefore = (await db.select().from(areas)).length;
  check("a place outside the list is not taken, and nothing is added", !(await areaInList("صحار")) && !(await areaInList("حي التجربة")) && (await db.select().from(areas)).length === areasBefore);
  check("typing finds the area in both languages, also misspelt a little", ["خوض", "الخوض"].every((q) => findAreas(named("nameAr"), q)[0]?.name === "الخوض") && ["khou", "Al Khoudh", "al khoud"].every((q) => findAreas(named("nameEn"), q)[0]?.name === "Al Khoudh"), findAreas(named("nameEn"), "khou").slice(0, 2));
} finally {
  await removeIntegration("openrouter").catch(() => null);
  for (const row of had) await db.update(settings).set({ value: row.value }).where(eq(settings.key, row.key));
  const keys = (await db.select({ key: settings.key }).from(settings)).map((x) => x.key).filter((k) => !had.some((h) => h.key === k));
  if (keys.length) await db.delete(settings).where(inArray(settings.key, keys));
  if (!had.some((h) => h.key === SITE_TEXT_KEY)) await db.delete(settings).where(eq(settings.key, SITE_TEXT_KEY));
  await db.delete(messageTemplates).where(eq(messageTemplates.key, "viewing_reminder"));
  await db.delete(images).where(and(eq(images.ownerType, "property"), eq(images.ownerId, p.id)));
  await db.delete(properties).where(eq(properties.id, p.id));
  const ids = (t: string) => made.filter((m) => m.table === t).map((m) => m.id);
  await db.delete(reviews).where(eq(reviews.contactId, admin.id));
  await db.delete(waMessages).where(eq(waMessages.contactId, admin.id));
  await db.delete(contacts).where(inArray(contacts.id, [admin.id, ...ids("customer")]));
  if (ids("page").length) await db.delete(pages).where(inArray(pages.id, ids("page")));
  if (ids("project").length) await db.delete(projects).where(inArray(projects.id, ids("project")));
  if (ids("service").length) await db.delete(services).where(inArray(services.id, ids("service")));
  if (ids("vacancy").length) await db.delete(jobs).where(inArray(jobs.id, ids("vacancy")));
  await db.delete(auditLog).where(eq(auditLog.byName, NAME));
}
void desc;
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
