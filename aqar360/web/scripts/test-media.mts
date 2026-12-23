// The 23 Dec design on the TEST database: owner proposals (made, seen, accepted, ended), reading a platform's own file, and the
// rules of "Add by photos". Every number is invented. npm run test:media
import "./test-guard.mts";

import { desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { auditLog, contacts, invoices, marketingPlans, outbox, planOrderEvents, planOrders, planOrderTasks, planTerms, properties, requests, users } from "@/db/schema";
import { cleanPhoto, cleanValue, keysFor, mergePhotos, priceRange } from "@/lib/photo-intake";
import { acceptOffer, offerEnded, orderById } from "@/lib/plan-orders";
import { createProposal, ownerChoices, proposalSeen, type ProposalInput } from "@/lib/plan-proposals";
import { addTerms, approvedTerms, approveTerms } from "@/lib/plans";
import { readPlatformFile } from "@/lib/platform-file";

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok ? ` — ${JSON.stringify(detail)}` : ""}`); if (!ok) failures++; };
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

// ---- A platform's own file
same("a total line is used as it is", readPlatformFile('Campaign name,Reach,Impressions,Link clicks,Messaging conversations started\n"Villa, A","1,200",3000,45,7\nB,900,2000,30,3\nTotal,1800,5000,75,10\n'), { reach: 1800, views: 5000, clicks: 75, messages: 10 });
same("without a total, rows are added but people reached are not", readPlatformFile("Day;Reach;Impressions\n1;100;300\n2;100;200"), { views: 500 });
same("titles above the header are skipped, Arabic digits read", readPlatformFile("تقرير الحملة\n\nالحملة\tالوصول\tالنقرات\nفيلا\t١٢٠\t٨"), { reach: 120, clicks: 8 });
same("a file without known numbers gives nothing", readPlatformFile("name,phone\nA,1"), {});

// ---- Add by photos
same("one number is kept", [cleanValue("sizeSqm", "600 م²"), cleanValue("sizeSqm", "٦٠٠"), cleanValue("sizeSqm", "1,250.5 sqm")], ["600", "600", "1250.5"]);
same("two numbers, zero and 'unknown' are not", [cleanValue("sizeSqm", "600 or 610"), cleanValue("bedrooms", "0"), cleanValue("area", "Unknown"), cleanValue("nokey", "x")], ["", "", "", ""]);
same("the ground floor is a floor", cleanValue("floor", "0"), "0");
same("a room photo cannot say how many rooms there are", cleanPhoto({ shot: "kitchen", propertyType: "Villa", typeConfidence: 0.7, fields: [{ key: "bedrooms", value: "9", confidence: 0.9 }], features: [{ ar: "مطبخ", en: "Fitted kitchen" }] })?.fields, []);
same("an owner's name comes only from a paper", cleanPhoto({ shot: "sign", propertyType: null, typeConfidence: 0, fields: [{ key: "ownerName", value: "Someone", confidence: 90 }], features: [] })?.fields, []);
same("an ID card gives only the person", cleanPhoto({ shot: "id_card", propertyType: "Villa", typeConfidence: 90, fields: [{ key: "ownerName", value: "Someone", confidence: 90 }, { key: "area", value: "Khoudh", confidence: 90 }], features: [{ ar: "ا", en: "a" }] }),
  { shot: "id_card", propertyType: null, typeConfidence: 0, fields: [{ key: "ownerName", value: "Someone", confidence: 90 }], features: [] });
check("an answer that is not in the form is refused", cleanPhoto({ hello: 1 }) === null && cleanPhoto("text") === null);
const read = (v: string, c: number) => cleanPhoto({ shot: "croquis", propertyType: "Land", typeConfidence: 90, fields: [{ key: "sizeSqm", value: v, confidence: c }], features: [] });
same("two photos that differ are marked to be checked", mergePhotos([{ id: 1, read: read("600", 95) }, { id: 2, read: read("610", 90) }]).found.sizeSqm, { value: "600", confidence: 60, photo: 1, differs: true });
same("two photos that agree keep the surest", mergePhotos([{ id: 1, read: read("600", 80) }, { id: 2, read: read("600", 95) }]).found.sizeSqm, { value: "600", confidence: 95, photo: 2, differs: false });
check("land has no bedrooms, a flat has no plot number", !keysFor("Land").includes("bedrooms") && !keysFor("Apartment").includes("plotNumber"));
check("no price range from three prices", priceRange([1, 2, 3]) === null);
same("the middle half of the prices", priceRange([100, 200, 300, 400, 500]), { low: 200, mid: 300, high: 400, n: 5 });

// ---- Owner proposals
const tag = `md${Date.now().toString(36)}`, phone = `+9687${String(Date.now()).slice(-7)}`;
const orders: number[] = []; let userId = 0, propId = 0, ownTerms = 0;
const [plan] = await db.select().from(marketingPlans).where(eq(marketingPlans.key, "basic"));
try {
  if (!plan) throw new Error("no basic package in the test database");
  await db.update(marketingPlans).set({ public: true }).where(eq(marketingPlans.key, "basic"));
  [{ id: userId }] = await db.insert(users).values({ name: `Media ${tag}`, email: `${tag}@test.invalid`, passwordHash: "x", role: "manager", apps: ["crm"] }).returning();
  [{ id: propId }] = await db.insert(properties).values({ code: tag, slug: tag, title: `Test ${tag}`, kind: "Villa", purpose: "sale", status: "available", salePrice: 90000 }).returning();
  let terms = await approvedTerms("sale");
  if (!terms) {
    await addTerms("sale", `Test ${tag}`, "Test agreement text. ".repeat(20), { via: "admin", name: "Tester" });
    const [t] = await db.select().from(planTerms).orderBy(desc(planTerms.id)).limit(1); ownTerms = t.id;
    await approveTerms(t.id, { via: "admin", name: "Tester" }); terms = await approvedTerms("sale");
  }
  const by = { name: "Tester", userId };
  const base: ProposalInput = { about: `p${propId}`, name: "Owner Test", phone, language: "en", plan: "basic", purpose: "sale", days: 60, total: 333.5, note: "Hello", validDays: 7, withReport: true };
  check("the property is offered in the list", (await ownerChoices()).some((x) => x.value === `p${propId}`));
  same("wrong input is refused with its reason", await Promise.all([{ ...base, phone: "12" }, { ...base, total: 0 }, { ...base, total: NaN }, { ...base, days: 45 }, { ...base, about: "p0" }, { ...base, about: "x1" }].map(async (x) => { const r = await createProposal(x, by); return r.ok ? "made" : r.error; })),
    ["owner", "price", "price", "plan", "property", "property"]);
  const made = await createProposal(base, by);
  if (!made.ok) throw new Error(made.error);
  orders.push(made.id);
  let o = (await orderById(made.id))!;
  check("the offer keeps the price staff wrote, the days and the note", o.total === 333.5 && o.days === 60 && o.proposal?.note === "Hello" && o.stage === "new", o);
  check("nothing internal is in what the owner gets", !/production|management fee|margin|cost/i.test(JSON.stringify([o.snapshot, o.proposal, o.brief])), o.snapshot);
  await proposalSeen(o, "WhatsApp/2.0 link preview"); check("a link preview is not the owner", !(await orderById(o.id))!.proposal?.viewedAt);
  await proposalSeen(o, "Mozilla/5.0 (iPhone)"); check("the owner opening it is", !!(await orderById(o.id))!.proposal?.viewedAt);
  same("accepting needs the ownership statement, the same price and agreement", [await acceptOffer(o.id, terms!.id, 333.5), await acceptOffer(o.id, terms!.id, 300, true), await acceptOffer(o.id, 0, 333.5, true)].map((r) => (r.ok ? "ok" : r.error)), ["declare", "changed", "changed"]);
  const yes = await acceptOffer(o.id, terms!.id, 333.5, true); o = (await orderById(o.id))!;
  const [inv] = o.invoiceId ? await db.select().from(invoices).where(eq(invoices.id, o.invoiceId)) : [];
  check("accepted: invoice for the same amount, statements kept", yes.ok && o.stage === "awaiting_payment" && Math.abs(inv.total - 333.5) < 0.001 && !!o.consents.ownership_declaration && !!o.consents.terms, { yes, stage: o.stage, total: inv?.total });
  check("it cannot be accepted twice", !(await acceptOffer(o.id, terms!.id, 333.5, true)).ok);
  const late = await createProposal(base, by); if (!late.ok) throw new Error(late.error); orders.push(late.id);
  const l = (await orderById(late.id))!;
  await db.update(planOrders).set({ proposal: { ...l.proposal!, validUntil: "2026-01-01" } }).where(eq(planOrders.id, l.id));
  const ended = await acceptOffer(l.id, terms!.id, 333.5, true);
  check("an ended offer cannot be accepted", offerEnded((await orderById(l.id))!) && !ended.ok && ended.error === "ended", ended);
  check("the last day still counts", !offerEnded({ proposal: { ...l.proposal!, validUntil: "2026-05-10" } }, new Date("2026-05-10T18:00:00Z")) && offerEnded({ proposal: { ...l.proposal!, validUntil: "2026-05-10" } }, new Date("2026-05-10T21:00:00Z")));
  await db.update(marketingPlans).set({ public: false }).where(eq(marketingPlans.key, "basic"));
  const hidden = await createProposal(base, by); check("a hidden package cannot be offered", !hidden.ok && hidden.error === "plan", hidden);
} catch (e) { console.log(`FAIL  ${(e as Error).stack}`); failures++; } finally {
  if (plan) await db.update(marketingPlans).set({ public: plan.public }).where(eq(marketingPlans.key, "basic"));
  const people = (await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.phone, phone))).map((c) => c.id);
  if (orders.length) { await db.delete(planOrderEvents).where(inArray(planOrderEvents.orderId, orders)); await db.delete(planOrderTasks).where(inArray(planOrderTasks.orderId, orders)); await db.delete(planOrders).where(inArray(planOrders.id, orders)); }
  if (people.length) { await db.delete(invoices).where(inArray(invoices.contactId, people)); await db.delete(outbox).where(inArray(outbox.contactId, people)); await db.delete(requests).where(inArray(requests.contactId, people)); await db.delete(contacts).where(inArray(contacts.id, people)); }
  if (propId) await db.delete(properties).where(eq(properties.id, propId));
  if (ownTerms) await db.delete(planTerms).where(eq(planTerms.id, ownTerms));
  if (userId) { await db.delete(auditLog).where(eq(auditLog.userId, userId)); await db.delete(users).where(eq(users.id, userId)); }
  console.log(failures ? `\n${failures} failed` : "\nAll media checks passed");
  process.exit(failures ? 1 : 0);
}
