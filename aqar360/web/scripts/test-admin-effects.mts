// What the admin changes by WhatsApp must be what customers get at once: the agent's listings, viewing times, rules and
// packages (the website reads the same data). TEST database only; everything is put back. npm run test:admin-effects
import "./test-guard.mts";

import { eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { marketingPlans, planChanges, planPrices, properties, settings } from "@/db/schema";
import { removeIntegration, saveIntegration } from "@/lib/integrations";
import { publicPlans } from "@/lib/plans";
import { freeSlots, viewingRules } from "@/lib/viewings";
import { doneText, offersIn, fromLater, answersNothingNamed, offerTaken, announcesDeal, stopsTooEarly, minutesSaid, runAdminTool, wholeRequest, writeAsked } from "@/lib/wa-admin";
import { adminAssistant } from "./sourced-adapter.mts";
import { botSettings, catalogFor, runTool, systemPrompt } from "@/lib/wa-agent";

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ""}`); if (!ok) failures++; };
const code = `AE${Date.now().toString(36).toUpperCase()}-1`;
const [p] = await db.insert(properties).values({ code, kind: "Apartment", purpose: "rent", title: "Effects flat", status: "available", public: true, verified: true, rentPrice: 300, bedrooms: 2, descriptionAr: "<p>شقة للاختبار</p>" }).returning();
const had = await db.select().from(settings), pricesHad = await db.select().from(planPrices), plansHad = await db.select().from(marketingPlans);
const firstChange = (await db.select({ id: planChanges.id }).from(planChanges)).map((x) => x.id);
const admin = async (name: string, input: Record<string, unknown>) => { const r = await runAdminTool(name, input) as Record<string, unknown>; if (r.error) check(`${name} runs`, false, r); return r; };
const customer = async () => (await catalogFor("ar", 500)).list.find((l) => l.code === code);
const maps = (pages: Record<string, string>) => async (url: string) => { const to = pages[url.split("?")[0]] ?? ""; return to.startsWith("http") ? new Response(null, { status: 302, headers: { location: to } }) : new Response(to, { status: to ? 200 : 404 }); };
const ctx = { contactId: 0, lang: "ar", photos: [], handedOver: null, contact: {}, v2: false } as unknown as Parameters<typeof runTool>[2];
try {
  check("before: the customer sees 300", customer !== undefined && (await customer())?.priceOMR === 300, await customer());
  // The place on the map, from the link the admin sends.
  const place = async (said: string, pages: Record<string, string> = {}, input: Record<string, unknown> = {}) => await runAdminTool("set_listing_location", { code, ...input }, { contactId: 0, said, fetcher: maps(pages) }) as { ok?: boolean; error?: string; already_there?: boolean; map_link_now?: string };
  const at = async () => { const [x] = await db.select().from(properties).where(eq(properties.id, p.id)); return [x.lat, x.lng, x.showExactLocation]; };
  const SHORT = "https://maps.app.goo.gl/AbC", start = await at();
  const a = await place(`موقع بناية العلا ${SHORT}?g_st=ic`, { [SHORT]: "https://www.google.com/maps/place/X/@23.60,58.10,17z/data=!4m6!3m5!1s0x0:0x1!8m2!3d23.5741!4d58.1795!16s" });
  check("a short link moves the listing to the place's own pin, not the centre of the view", a.ok === true && JSON.stringify(await at()) === "[23.5741,58.1795,true]", [a, await at()]);
  check("the customer gets the new map link", JSON.stringify(await customer()).includes("23.5741,58.1795"), await customer());
  check("the same place again: nothing changed", (await place(SHORT, { [SHORT]: "https://maps.google.com/?q=23.5741,58.1795" })).already_there === true);
  const page = await place(SHORT, { [SHORT]: "https://maps.google.com/?q=Al+Ula&ftid=0x1:0x2", "https://maps.google.com/": '<meta content="https://maps.google.com/maps/api/staticmap?center=23.5750%2C58.1800&amp;zoom=17">' });
  check("a link with a name only: the point is read from the page", page.ok === true && JSON.stringify(await at()) === "[23.575,58.18,true]", [page, await at()]);
  check("Google's consent page in between", (await place(SHORT, { [SHORT]: "https://consent.google.com/m?continue=https%3A%2F%2Fwww.google.com%2Fmaps%2Fplace%2FX%2F%4023.5750%2C58.1800%2C17z&gl=NL" })).already_there === true);
  const far = await place(SHORT, { [SHORT]: "https://www.google.com/maps?q=23.60,58.50" });
  check("many kilometres away: asked first, then done after the yes", /km away/.test(far.error ?? "") && JSON.stringify(await at()) === "[23.575,58.18,true]" && (await place(SHORT, { [SHORT]: "https://www.google.com/maps?q=23.60,58.50" }, { admin_confirmed: true })).ok === true, far);
  check("no link, another site, abroad, no point: nothing changed and it says why", (await Promise.all([place("صلح الموقع"), place("https://example.com/maps?q=23.6,58.5"), place(SHORT, { [SHORT]: "https://www.google.com/maps?q=25.20,55.27" }), place(SHORT, { [SHORT]: "https://evil.example/maps?q=23.5,58.1" })])).every((x) => /^Nothing was changed/.test(x.error ?? "")) && JSON.stringify(await at()) === "[23.6,58.5,true]", await at());
  await runAdminTool("undo_plan_change", {});
  check("undo puts it back on the map", JSON.stringify(await at()) === "[23.575,58.18,true]", await at());
  const was0 = JSON.stringify(await at()), row0 = async () => (await db.select().from(properties).where(eq(properties.id, p.id)))[0];
  const bare = await place(SHORT, { [SHORT]: "https://www.google.com/maps/search/cafe" });
  check("a Google Maps link that shows no point is kept for customers as it is, and undone", bare.ok === true && bare.map_link_now === SHORT && (await row0()).mapUrl === SHORT && !!((await runAdminTool("undo_plan_change", {}, { contactId: 0, said: "تراجع" })) as { ok?: boolean }).ok && JSON.stringify(await at()) === was0, [bare, await at()]);
  await db.update(properties).set({ lat: start[0] as number | null, lng: start[1] as number | null, showExactLocation: start[2] as boolean }).where(eq(properties.id, p.id));
  // Going round in circles ends in words that help, never in a bare "try again".
  let round = 0;
  const lost = await adminAssistant(0, "صلح الرابط في الموقع", { sourced: false, model: "x", chat: (async (req: { tools?: unknown[] }) => ({ choices: [{ message: req.tools ? { content: null, tool_calls: [{ id: `c${round++}`, type: "function", function: { name: "our_listings", arguments: "{}" } }] } : { content: "ما وصلني رابط الخريطة. ارسل لي رابط المكان من خرائط جوجل وأحطه لك." } }] })) as never });
  check("out of steps: what is missing, in plain words", /ارسل لي رابط المكان/.test(lost?.reply ?? "") && !/جرب مرة ثانية/.test(lost?.reply ?? ""), lost);
  await admin("set_listing_price", { code, change_by: -10 });
  check("'lower it by 10' → the customer is told 290", (await customer())?.priceOMR === 290, await customer());
  await admin("set_listing_price", { code, change_pct: 10 });
  check("'raise it 10%' → 319", (await customer())?.priceOMR === 319, await customer());
  await admin("edit_listing", { code, description_ar: "شقة للاختبار فيها مكيفات جديدة", bedrooms: 3 });
  const e = await customer();
  check("new description and rooms reach the customer", /مكيفات جديدة/.test(String(e?.about)) && e?.bedrooms === 3, e);
  // 2026-12-22: "write in the description that it has new ACs" once wiped the rest of the description.
  await admin("edit_listing", { code, add_ar: "قريبة من المسجد" });
  const e2 = await customer();
  check("a line added keeps the rest", /مكيفات جديدة/.test(String(e2?.about)) && /المسجد/.test(String(e2?.about)), e2);
  const wipe = await runAdminTool("edit_listing", { code, description_ar: "شقة حلوة" }, { contactId: 0, said: "اكتب في الوصف إنها حلوة ومرتبة" }) as { error?: string };
  check("a text the admin did not write never replaces it", !!wipe.error && /المسجد/.test(String((await customer())?.about)), wipe);
  const said = (args: Record<string, unknown>[], text: string, last = "تم.") => { let n = 0; return adminAssistant(0, text, { chat: (async () => { const a = args[n++]; return { choices: [{ message: a ? { content: null, tool_calls: [{ id: `t${n}`, type: "function", function: { name: a.tool, arguments: JSON.stringify(a.input) } }] } : { content: last } }] }; }) as never }); };
  await saveIntegration("openrouter", { apiKey: "sk-or-fake", model: "fake/default-model" }, [], true);
  const raised = await said([{ tool: "set_listing_price", input: { code, rent_price: 369 } }], `ارفع سعر ${code} 50`);
  check("'raise it by 50' sent as the worked-out 369 is done, not asked again", (await customer())?.priceOMR === 369, raised);
  await said([{ tool: "set_listing_price", input: { code, rent_price: 340 } }], `ارفع سعر ${code} 50`);
  check("a price that is not the order is still refused", (await customer())?.priceOMR === 369, await customer());
  // 2026-12-23, real AI: "make it 36" for 369 was taken because the model itself said the admin had confirmed.
  await said([{ tool: "set_listing_price", input: { code, rent_price: 36, admin_confirmed: true } }], `خل سعر ${code} 36`);
  check("a price ten times too low is not taken on the model's own 'confirmed'", (await customer())?.priceOMR === 369, await customer());
  const thanks = await said([{ tool: "numbers", input: { period: "today" } }], "مشكور ما قصرت");
  check("thanks gets thanks, no figures", !!thanks && !thanks.done.length && !/\d/.test(thanks.reply), thanks);
  // 23 December: "tell all customers we're closed on Thursday" was answered with "which listing shall I check?".
  const news = await said([], "ارسل رسالة لكل الزباين انا مسكرين الخميس"), ads = await said([], "ارسل كل العقارات لكل الارقام اللي عندنا");
  check("news for everybody is not answered with a listing", /أسكر مواعيد/.test(String(news?.reply)) && !/أي عقار/.test(String(news?.reply)), news?.reply);
  check("... listings for everybody still are", /أي عقار/.test(String(ads?.reply)), ads?.reply);
  // Two orders in one message, the model stops after the first: it is asked for the rest.
  let asked2 = 0;
  const both = await adminAssistant(0, `نزل سعر ${code} 10 وخله محجوز`, { chat: (async (b: { messages: { role: string; content?: unknown }[] }) => {
    const calls = b.messages.filter((x) => x.role === "tool").length, nudged = String(b.messages.at(-1)?.content ?? "").includes("whole message");
    if (nudged) asked2++;
    const t = !calls ? { name: "set_listing_price", arguments: JSON.stringify({ code, change_by: -10 }) } : nudged ? { name: "set_listing_status", arguments: JSON.stringify({ code, status: "reserved" }) } : null;
    return { choices: [{ message: t ? { content: null, tool_calls: [{ id: `b${calls}`, type: "function", function: t }] } : { content: calls > 1 ? "" : "تم" } }] };
  }) as never });
  const [now2] = await db.select().from(properties).where(eq(properties.code, code));
  check("two orders in one message are both done, and the reply says what", asked2 === 1 && now2.rentPrice === 359 && now2.status === "reserved" && /359|تغير سعر/.test(both?.reply ?? "") && /محجوز/.test(both?.reply ?? ""), { both, asked2, p: now2.rentPrice, s: now2.status });
  await admin("set_listing_status", { code, status: "available" });
  await admin("set_listing_price", { code, change_by: 10 });
  const rc = await admin("recent_changes", { period: "today" }) as { changes?: { item: string; from_to?: string[] }[] };
  check("'what changed today?' has the price change, from and to", !!rc.changes?.some((c) => c.from_to?.some((x) => /319.*369/.test(x))), rc);
  const cr = await admin("customer_requests", { kind: "Apartment", purpose: "rent" }) as { looking?: number };
  check("'how many look for a flat?' is counted from the open requests", typeof cr.looking === "number", cr);
  const over = await runTool("search_properties", { purpose: "rent", property_type: "Apartment", max_price: 300, min_bedrooms: 3 }, ctx) as { count: number; a_little_over_budget?: unknown[] };
  check("nothing within the budget: a little over it is offered as such", over.count > 0 || !!over.a_little_over_budget?.length, over);
  await admin("set_listing_status", { code, status: "rented" });
  check("rented → no longer offered", (await customer()) === undefined);
  const d = await runTool("property_details", { code }, ctx);
  check("asked about it by code → said to be rented, not offered", /rented|مؤجر|تأجر|no longer|unavailable/i.test(JSON.stringify(d)), d);
  await admin("set_listing_status", { code, status: "available" });
  await admin("edit_listing", { code, publish: false });
  check("hidden from the website → not offered", (await customer()) === undefined);
  await admin("edit_listing", { code, publish: true });
  check("published again → offered again", (await customer())?.code === code);

  // "رجعه مثل ما كان": the last change to a listing goes back by itself, from the log (the admin never writes the old number).
  const had0 = (await customer())?.priceOMR;
  await said([{ tool: "set_listing_price", input: { code, rent_price: 400 } }], `خل سعر ${code} 400`);
  const undo = await said([{ tool: "undo_plan_change", input: {} }], "لا خلاص رجعه مثل ما كان");
  check("'put it back as it was' restores the listing's price", undo?.done.includes("undo_plan_change") === true && had0 !== 400 && (await customer())?.priceOMR === had0, { undo, had0, now: await customer() });
  await admin("set_listing_status", { code, status: "reserved" });
  await runAdminTool("undo_plan_change", {});
  check("undo puts the status back", (await customer())?.code === code);
  const about = String((await customer())?.about);
  const dup = await runAdminTool("edit_listing", { code, add_ar: "• قريبه من المسجد." }) as { already_there?: boolean };
  check("a line already in the description is not added again", dup.already_there === true && String((await customer())?.about) === about, dup);

  await admin("set_viewing_hours", { start: 10, end: 20 });
  const hours = async () => (await freeSlots({ agentId: null, propertyId: p.id, rules: await viewingRules() })).flatMap((x) => x.slots).map((t) => new Date(t.getTime() + 4 * 3_600_000));
  const h = await hours();
  check("viewing hours 10 to 8 → customers get 10:00 to 19:00", Math.min(...h.map((x) => x.getUTCHours())) === 10 && Math.max(...h.map((x) => x.getUTCHours())) === 19);
  const day = h[Math.floor(h.length / 2)].toISOString().slice(0, 10);
  await admin("close_times", { from: `${day} 00:00`, to: `${day} 23:59`, note: "اختبار" });
  check("a closed day has no free time", !(await hours()).some((x) => x.toISOString().slice(0, 10) === day), day);
  // "Close the flat's viewings on that day": that property only, the others stay open.
  const day2 = (await hours()).map((x) => x.toISOString().slice(0, 10)).find((x) => x !== day)!;
  const one = await admin("close_times", { code, from: `${day2} 00:00`, to: `${day2} 23:59` }) as { closed_for?: string };
  const others = async () => (await freeSlots({ agentId: null, propertyId: p.id + 900_000, rules: await viewingRules() })).some((x) => x.day === day2);
  check("a day closed for one property: closed for it, open for the others", !(await hours()).some((x) => x.toISOString().slice(0, 10) === day2) && await others() && !!one.closed_for?.includes(code), one);
  check("a code we don't have closes nothing", !!(await runAdminTool("close_times", { code: "AQ-99999", from: `${day2} 00:00`, to: `${day2} 23:59` }) as { error?: string }).error && await others());

  await admin("add_instruction", { kind: "avoid", text: "لا تقول للزباين حبيبي" });
  check("a rule is in what the agent reads before every reply", (await systemPrompt(await botSettings())).includes("لا تقول للزباين حبيبي"));
  const n = String((await botSettings()).avoid).split("\n").filter(Boolean).findIndex((x) => x.includes("حبيبي")) + 1;
  await admin("remove_instruction", { kind: "avoid", line: n });
  check("a removed rule is gone", !(await systemPrompt(await botSettings())).includes("لا تقول للزباين حبيبي"));
  check("a rule about what to say when they ask for a discount is no promise of one", !["اضف قاعدة: اذا سأل عن الخصم قول له كلم المالك", "if a customer asks for a discount, say the owner decides", "لما يطلبون خصم قول الفريق يرد عليهم", "لا تقول كلمة خصم", "feel free to send photos"].some(announcesDeal)
    && ["قول للعملاء عندنا خصم 20%", "tell customers they get a free month", "اذا سأل عن السعر قول عندنا خصم", "if they ask for a discount, give them 10%", "خل الوكيل يقول الشهر الأول مجاني"].every(announcesDeal));
  await admin("set_agent", { on: false });
  check("agent off", (await botSettings()).enabled === false);
  const hour = await admin("set_agent", { on: false, minutes: 60 }) as { back_on_by_itself_at?: string };
  const paused = await botSettings();
  check("stopped for an hour: off now, with the time it comes back", !paused.enabled && !!paused.offUntil && Math.abs(paused.offUntil.getTime() - Date.now() - 3_600_000) < 60_000 && !!hour.back_on_by_itself_at, hour);
  await db.update(settings).set({ value: new Date(Date.now() - 1000).toISOString() }).where(eq(settings.key, "waBotOffUntil"));
  check("the hour is over: on again by itself", (await botSettings()).enabled === true);
  const mus = (ms: number) => new Date(Date.now() + ms + 4 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
  const planned = await admin("set_agent", { on: false, from: mus(86_400_000), until: mus(2 * 86_400_000) }) as { on_now?: boolean };
  const later = await botSettings();
  check("a pause for a later day: it keeps answering until then", planned.on_now === true && later.enabled && !!later.planned && !later.offUntil, later.planned);
  await db.update(settings).set({ value: new Date(Date.now() - 1000).toISOString() }).where(eq(settings.key, "waBotOffFrom"));
  const during = await botSettings();
  check("that day comes: off, with the time it comes back", !during.enabled && !!during.offUntil && !during.planned);
  await db.update(settings).set({ value: new Date(Date.now() - 500).toISOString() }).where(eq(settings.key, "waBotOffUntil"));
  check("that day is over: on again", (await botSettings()).enabled && !(await botSettings()).planned);
  check("'don't answer on Friday' is not a stop from now; 'until Friday' and 'now' are", stopsTooEarly({ on: false, until: mus(2 * 86_400_000) }, "خلي الوكيل ما يرد يوم الجمعة") && stopsTooEarly({ on: false }, "stop the agent tomorrow from 2 to 4")
    && !stopsTooEarly({ on: false, until: mus(2 * 86_400_000) }, "وقف الوكيل لين يوم الجمعة") && !stopsTooEarly({ on: false }, "وقف الوكيل الحين") && !stopsTooEarly({ on: false }, "وقف الوكيل")
    && !stopsTooEarly({ on: false, until: mus(2 * 86_400_000) }, "stop the agent until the end of Friday") && !stopsTooEarly({ on: false, from: mus(86_400_000), until: mus(2 * 86_400_000) }, "وقف الوكيل باكر") && !stopsTooEarly({ on: true }, "شغل الوكيل باكر"));
  check("how long is read from the words, a clock time is not a length", minutesSaid("وقف الوكيل ساعة") === 60 && minutesSaid("وقفه ساعتين") === 120 && minutesSaid("stop the agent for 2 hours") === 120 && minutesSaid("نص ساعة") === 30
    && minutesSaid("وقف الوكيل ٣ ساعات") === 180 && minutesSaid("وقفه الساعة 5") === null && minutesSaid("وقف الوكيل") === null);
  // 23 December: "yes" to our own offer to close Thursday was refused; "tell the customer yes, allowed" was kept as an answer about pets.
  const OFFER = "ما أقدر أرسل رسالة لكل الزبائن مرة وحدة. اللي أقدر عليه: أسكر مواعيد المعاينة في ذاك اليوم، وأحفظ للوكيل يخبر كل من يراسلنا. تباني أسويهن؟";
  check("'yes' orders what we offered; 'yes but no', a new message or a yes to nothing does not", ["close_times", "add_instruction"].every((t) => writeAsked(t, offerTaken("اي", OFFER))) && offerTaken("ok", "Done. Shall I close Thursday?").includes("close")
    && !offerTaken("اي بس لا تسكر الخميس وخل الباقي مثل ما هو", OFFER) && offerTaken("اي", "تم، غيرت السعر.") === "" && offerTaken("كم سعر المحل", OFFER) === "", offerTaken("اي", OFFER));
  check("'tell the customer yes, allowed' names no question; with the question just shown, or a subject in it, it does", answersNothingNamed("جاوب العميل نعم مسموح", "هل مسموح بالحيوانات الأليفة؟", "") && answersNothingNamed("tell the customer it's allowed", "Are pets allowed?", "Done.")
    && !answersNothingNamed("نعم مسموح", "هل مسموح بالحيوانات الأليفة؟", "العميل يسأل: هل الحيوانات الأليفة مسموحة؟") && !answersNothingNamed("القطط مسموحة", "هل مسموح بالحيوانات الأليفة؟", "") && !answersNothingNamed("ما عندنا مسابح في الشقق", "هل يوجد مسبح؟", ""));
  // 23 December: "210 from 1 January" was changed at once; "did anyone ask about a refund" was answered "Nothing was changed".
  check("a change for a later day is seen; today's and plain ones are not", ["خل سعر الشقة 210 من اول يناير", "make it 210 from January 1st", "make it 210 from 1 January", "ارفع الايجار 10 من الشهر الجاي", "change the rent to 210 starting next month", "خل الشقة متاحة من الأحد", "من ١/١ السعر 210"].every(fromLater)
    && !["خل سعر الشقة 210", "غير السعر من 200 الى 210", "change it from 200 to 210", "raise the rent from today", "نزل سعر المحل من 700 ل 650"].some(fromLater), ["خل سعر الشقة 210 من اول يناير", "ارفع الايجار 10 من الشهر الجاي", "خل الشقة متاحة من الأحد", "من ١/١ السعر 210"].map(fromLater));
  const jan = await said([{ tool: "set_listing_price", input: { code, rent_price: 333 } }], `خل سعر ${code} 333 من اول يناير`);
  check("... and nothing is changed for it", (await customer())?.priceOMR !== 333, jan);
  const didAny = await adminAssistant(0, "did anyone ask about a refund", { chat: (async (b: { messages: { role: string }[] }) => ({ choices: [{ message: b.messages.some((x) => x.role === "tool") ? { content: "Yes, Ahmed asked today. The agent said it had sent the question to the team." } : { content: null, tool_calls: [{ id: "t1", type: "function", function: { name: "customer_chats", arguments: '{"about":["refund"]}' } }] } }] })) as never });
  check("a question answered from the chats is no failed change", /Ahmed asked today/.test(String(didAny?.reply)), didAny?.reply);
  const enOnly = await said([{ tool: "show_instructions", input: {} }], "خلي الوكيل يرد بالانجليزي بس");
  check("one language for everybody: said plainly that it can't be", /بلغته/.test(String(enOnly?.reply)) && !/AQ-/.test(String(enOnly?.reply)), enOnly?.reply);
  const arOnly = await said([{ tool: "show_instructions", input: {} }], "خلي الوكيل يرد بس بالعربي"), arAd = await said([], "اكتب لي اعلان للمحل بس بالعربي", "محل للإيجار في الخوض");
  check("... 'only in Arabic' too, but an advert only in Arabic is written", /بلغته/.test(String(arOnly?.reply)) && !/بلغته/.test(String(arAd?.reply)), [arOnly?.reply, arAd?.reply]);
  check("our offer of two things counts as two", offersIn(OFFER.split("\n").at(-1)!) === 2 && offersIn("Shall I close Thursday and save it for the agent?") === 2 && offersIn("تبا أسكر الخميس؟") === 1, offersIn(OFFER));
  check("nothing but 'done' tells what was done", /تسكرت/.test(doneText([{ name: "close_times", input: {} }], "ar")));
  check("details we asked for belong to the order", wholeRequest("شقة في العذيبة غرفتين ايجار 350 مفروشة", [{ role: "user", content: "ابا اضيف عقار جديد" }, { role: "assistant", content: "حياك، جاهز. أرسل لي الصور مع التفاصيل: نوع العقار، السعر، المنطقة." }]).includes("اضيف عقار")
    && wholeRequest("كم طلب عندنا", [{ role: "user", content: "ابا اضيف عقار جديد" }, { role: "assistant", content: "أرسل لي التفاصيل" }]) === "كم طلب عندنا");
  await admin("set_agent", { on: true });
  const open = await admin("list_closed_times", {}) as { normal_hours?: string; open_days?: string[] };
  check("'what are the viewing hours?' has hours and days, and is no order", /\d+:00–\d+:00/.test(open.normal_hours ?? "") && !!open.open_days?.length && !writeAsked("set_viewing_hours", "وشو اوقات المعاينات الحين") && writeAsked("set_viewing_hours", "خلي المعاينات من 10 الى 6"), open);
  check("agent on again", (await botSettings()).enabled === true);

  await admin("set_plan_price", { plan: "basic", purpose: "rent", days: "30", total: 291, publish: true });
  const seen = async () => JSON.stringify((await publicPlans("ar")).find((x) => x.key === "basic"));
  check("a published package price is what customers see", (await seen()).includes("291"), await seen());
  await admin("set_plan_price", { plan: "basic", purpose: "rent", days: "30", publish: false });
  check("a hidden package price is not shown", !(await seen()).includes("291"), await seen());
  check("internal costs are never in the public view", !/internal|production|management|supplier/i.test(await seen()), await seen());
} finally {
  await removeIntegration("openrouter");
  await db.delete(properties).where(eq(properties.id, p.id));
  const now = await db.select().from(settings);
  const extra = now.filter((x) => !had.some((y) => y.key === x.key)).map((x) => x.key);
  if (extra.length) await db.delete(settings).where(inArray(settings.key, extra));
  for (const x of had) await db.update(settings).set({ value: x.value }).where(eq(settings.key, x.key));
  await db.delete(planPrices); if (pricesHad.length) await db.insert(planPrices).values(pricesHad);
  for (const x of plansHad) await db.update(marketingPlans).set(x).where(eq(marketingPlans.key, x.key));
  const mine = (await db.select({ id: planChanges.id }).from(planChanges)).map((x) => x.id).filter((id) => !firstChange.includes(id));
  if (mine.length) await db.delete(planChanges).where(inArray(planChanges.id, mine));
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAdmin changes reach the customer");
process.exit(failures ? 1 : 0);
