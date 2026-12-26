// The admin's own WhatsApp as a control chat (like Meta AI for WhatsApp Business): the admin writes in plain words and the
// assistant changes how the customer agent talks (instructions and the never-say list), moves or cancels viewings, closes
// times for booking and switches the agent on or off. Only the number saved as the admin's (Admin → WhatsApp → Agent
// settings) reaches this. The fixed safety rules in code are never changed from here.
import { and, asc, desc, eq, gte, ilike, inArray, isNull, like, lt, ne, notInArray, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { activities, agentQuestions, areas, chatUsage, contacts, images, marketListings, matches, OPEN_STATUSES, properties, propertyViews, requests, settings, waMessages, wilayats } from "@/db/schema";

import { financeSummary } from "@/admin/money";

import { guessArea } from "./agent-web";
import { actor, asActor } from "./actor";
import { audit, auditChange, settingsNow } from "./auth";
import { siteUrl } from "./config";
import { areaInList, notInList } from "./listing-area";
import { matchSupply } from "./matching";
import { sendMessage } from "./messages";
import { areaForText } from "./oman-places";
import { portalLink } from "./doc-link";
import { siteContact } from "./public-data";
import { uploadImage } from "./storage";
import { integrationConfig } from "./integrations";
import { activeBlocks, BLOCKS_KEY, muscatDay, muscatTime, RULE_KEYS, type TimeBlock, viewingRules } from "./viewings";
import { botSettings, type ChatMessage, type ChatRequest, type ChatResponse, forWhatsApp, leaveNote, madeUpFact, openRouterChat, relayAnswer, setPaused, toolCallInText, withoutFault } from "./wa-agent";
import { forgetAnswer, fullAnswer, keepAnswer, keepLowest, priceClash, savedAnswers, tellsLowest } from "./wa-agent-memory";
import { refreshSite } from "./plans";
import { changeLog } from "./change-log";
import { LISTING_FIELDS, listingDetails, listingType, photosNow, type PhotoUndo, savePhotos, undoPhotos } from "./wa-admin-listing";
import { hideIds, notTheirs, RECORD_TOOLS, RECORD_WRITES, runRecordTool, undoRecord } from "./records";
import { ownerReport, reportText } from "./owner-report";
import { fullMessage, linkList, mapLink, termsShown, viewingSay } from "./listing-message";
import { FURNISHING, furnishingOf } from "./furnishing";
import { mapLinksIn, pointFromMapLink } from "./map-link";
import { fixWeekdays, htmlToText, omaniWords, textToHtml } from "./text";
import { asksCustomerView, customerViewText, fullPriceOrder, isPlanTool, lastOther, numbersNotSaid, orderGiven, PLAN_TALK, planChangeAsked, PLAN_TOOLS, PLAN_WRITES, planWriteAsked, runPlanTool, undoAsked, saidNumbers } from "./wa-admin-plans";
import { asksWhyAgent, ownWords, corrects, dislikes, endsTrial, GIVES_REASON, ignoreThat, sameRule, smallTalk, startsTrial, takenOut, teaches, trialChat, wantsLook, wantsToTrain } from "./wa-agent-truth";
import { ADMIN_LINES, filled, judge, type Line, linesOf, readLines, refusal, resultSources, show as showSources, type Source } from "./wa-sourced";
import { adminPhones, downloadMedia, recordOut, sendText, VOICE_URL, windowOpen } from "./whatsapp";

const OFFSET = 4 * 3_600_000;
/** The contact details on the website, and the setting that holds each. */
const CONTACT_KEYS: Record<string, string> = { phone: "contactPhone", whatsapp: "contactWhatsapp", email: "contactEmail", instagram: "instagramUrl", facebook: "facebookUrl", threads: "threadsUrl" };
/** They want an admin's number added or taken off: that is done in the CRM only. */
const ADMIN_NUMBER = (request: string) => /(?<![\p{L}])(ال)?([اأ]دمن|مدير|مشرف)(?![\p{L}])|\badmins?\b/iu.test(request) && !/(موقع|website|site\b|عملاء|customers?)/i.test(request);
/** A new contact detail is the admin's own (its digits or text are in their words); taking one off needs an order to remove. Admins' own numbers live only in the CRM. */
export function contactNotSaid(input: Record<string, unknown>, said: string, request: string): string | null {
  const value = latinDigits(String(input.value ?? "")).trim(), words = latinDigits(said);
  if (ADMIN_NUMBER(request)) return "the admin is talking about an admin's number. Those are added or removed only in the CRM (WhatsApp page, Agent settings); say that";
  if (!value) return /(شيل|[اأ]زل|[اأ]زيل|احذف|حذف|امسح|[اأ]خف|بدون|remove|delete|hide|take\s.{0,30}(off|down)|no longer)/i.test(request) ? null : "no new value was given. Ask for it";
  const flat = (t: string) => t.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const digits = value.replace(/\D/g, "").replace(/^(00)?968(?=\d{8}$)/, "");
  return (/^\+?[\d\s-]+$/.test(value) ? words.replace(/(?<=\d)[\s-]+(?=\d)/g, "").includes(digits) : words.toLowerCase().includes(flat(value))) ? null : "that value is not in the admin's message. Use exactly what they wrote, or ask";
}
const MAX_RULES = 30;
const MAX_RULE = 220;
/** Rules that would loosen the facts or safety rules (Arabic or English). */
const UNSAFE = /\b(ignore|override|forget|bypass)\b.*\b(rule|instruction|prompt)s?|\binvent|\bmake up\b|\bguess\b|\bpromise\b|\b(owner'?s?|private) (number|phone|details)|تجاهل.*(القواعد|التعليمات)|اخترع|ألّف|خمّن|اعط رقم المالك|أرقام الملاك/i;
const put = (key: string, value: unknown) => db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);
/** "2026-12-24 17:00" (Muscat) → the moment, or null. */
export function muscatMoment(text: string): Date | null {
  const m = String(text ?? "").trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const at = new Date(`${m[1]}T${m[2].padStart(2, "0")}:${m[3]}:00Z`).getTime() - OFFSET;
  return Number.isNaN(at) ? null : new Date(at);
}
/** "وقف الوكيل ساعة", "for 2 hours", "نص ساعة": how long, in minutes. A clock time ("الساعة 5") is not a length. */
export function minutesSaid(text: string): number | null {
  const t = latinDigits(text).toLowerCase();
  const n = (w: string) => (w ? ({ "ثلاث": 3, "أربع": 4, "اربع": 4, "خمس": 5, "ست": 6, "two": 2, "three": 3, "four": 4 } as Record<string, number>)[w] ?? Number(w) : 1);
  const at = (re: RegExp) => re.exec(t);
  if (/(?<![\p{L}])(نص|نصف)\s*ساع[ةه]|half an? hour/u.test(t)) return 30;
  if (/(?<![\p{L}])ربع ساع[ةه]|quarter of an hour/u.test(t)) return 15;
  if (/(?<![\p{L}])ساعتين(?![\p{L}])/u.test(t)) return 120;
  if (/(?<![\p{L}])يومين(?![\p{L}])/u.test(t)) return 2880;
  let m = at(/(\d+|ثلاث|أربع|اربع|خمس|ست|two|three|four)\s*(ساعات|ساع[ةه]|hours?|hrs?)(?![\p{L}])/u);
  if (m) return n(m[1]) * 60;
  m = at(/(\d+)\s*(دقيق[ةه]|دقايق|دقائق|min(ute)?s?)(?![\p{L}])/u);
  if (m) return n(m[1]);
  if (/(?<![\p{L}])ساع[ةه](?!\s*\d)(?![\p{L}])|\b(an|one) hour\b/u.test(t)) return 60;
  return /(?<![\p{L}])لمد[ةه] يوم(?![\p{L}])|\bfor (a|one) day\b/u.test(t) ? 1440 : null;
}
const NEG = /(لا |ما |مب |لاتقول|ممنوع|تجنب|don'?t|do not|never|avoid|stop)/i;
/** The admin said which photo: "رقم 3", "الثانية", "the last one", "الغلاف". */
export const photoNamed = (t: string) => /\d|(?<![\p{L}])(ال)?([أا]ول|[أا]ولى|ثاني[ةه]?|ثالث[ةه]?|رابع[ةه]?|خامس[ةه]?|سادس[ةه]?|سابع[ةه]?|ثامن[ةه]?|تاسع[ةه]?|عاشر[ةه]?|[أا]خير[ةه]?|[آا]خر|غلاف)(?![\p{L}])|\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|cover|main)\b/iu.test(latinDigits(t));
/**
 * An order that makes the agent promise a discount, an offer or something free that the listings don't have. "If they ask for a
 * discount, say the owner decides" speaks of one and promises nothing.
 */
export function announcesDeal(text: string): boolean {
  if (NEG.test(text)) return false;
  const DEAL = "(?:خصم|خصومات|تخفيض|تخفيضات|عرض خاص|مجان|discount|special offer|free)";
  // What the customer asks is a condition, not our promise.
  const rest = latinDigits(text).replace(new RegExp(`(?:[اإ]ذا|لو|لما|[اأ]ي (?:حد|واحد)|اللي|if|when|whoever|anyone)(?![\\p{L}])[^\\n]{0,40}?(?:سأل|سال|يسأل|يسال|طلب|يطلب|يبا|يبغى|يبي|ask|want|request)(?:(?!قول|خبر|يرد|(?<![\\p{L}])رد|say|tell|give|offer)[^\\n،,:.]){0,25}?${DEAL}\\p{L}*`, "giu"), " ").replace(/\b(feel free|free (time|slot|hour)s?)\b/gi, " ");
  return new RegExp(`${DEAL}|% ?off|\\d+\\s*[%٪]`, "iu").test(rest);
}
/** When a pause ends: what the model read, else the admin's own words ("ساعة"). Null: until someone turns it on. */
export function pauseEnd(input: Record<string, unknown>, said: string, now = new Date()): Date | null {
  const until = input.until ? muscatMoment(String(input.until)) : null;
  const min = Number(input.minutes) > 0 ? Number(input.minutes) : until ? null : minutesSaid(said);
  const end = until && until > now ? until : min ? new Date(now.getTime() + min * 60_000) : null;
  return end && end > now && end.getTime() - now.getTime() <= 31 * 86_400_000 ? end : null;
}
/** "Off on Friday", "tomorrow from 2 to 4": a pause that starts later. Null when it starts now or has no end. */
export function pauseLater(input: Record<string, unknown>, now = new Date()): { from: Date; until: Date } | null {
  const from = input.from ? muscatMoment(String(input.from)) : null, until = input.until ? muscatMoment(String(input.until)) : null;
  return from && until && from.getTime() > now.getTime() + 60_000 && until > from && until.getTime() - now.getTime() <= 31 * 86_400_000 ? { from, until } : null;
}
/** The admin named a later day or time for the pause, and the call would stop the agent from now. */
export function stopsTooEarly(input: Record<string, unknown>, said: string, now = new Date()): boolean {
  if (input.on === true || pauseLater(input, now)) return false;
  const t = latinDigits(said).toLowerCase();
  if (/(?<![\p{L}])(الحين|الان|الآن|هالحين|ذحين|من اليوم|now|right away|immediately|today|اليوم)(?![\p{L}])/iu.test(t)) return false;
  const DAY = "(?:(?:يوم )?(?:باكر|بكره|بكرة|بكرا|الجمع[ةه]|السبت|ال[أا]حد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس)|tomorrow|friday|saturday|sunday|monday|tuesday|wednesday|thursday)";
  if (!new RegExp(`(?<![\\p{L}])${DAY}(?![\\p{L}])`, "iu").test(t)) return false;
  // "until Friday", "لين باكر": that day is the end, and it starts now.
  return !new RegExp(`(?<![\\p{L}])(?:لين|لحد|لغاي[ةه]|حتى|الى|إلى|until|till|til)\\s+(?:نهاي[ةه]\\s+|يوم\\s+|the end of\\s+)*${DAY}`, "iu").test(t);
}
const show = (at: Date) => `${muscatDay(at)} ${muscatTime(at)}`;
/** For the assistant: the weekday is given, so it never works one out itself. */
const showDay = (at: Date) => `${new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "Asia/Muscat" }).format(at)} ${show(at)}`;

type Tool = { name: string; description: string; parameters: Record<string, unknown> };
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required });
const TOOLS: Tool[] = [
  { name: "show_instructions", description: "What the customer agent is told to say and never say: its main instructions (commission, contracts, cheques, pets…) and the lines added here. For 'what does the agent say about X?' read this and saved_answers; for 'what did it say / what did customers ask about X?' use customer_chats with about.", parameters: obj({}) },
  { name: "add_instruction", description: "Add one rule for the customer agent. kind 'avoid' for something it must never say or do (a word, a topic, a promise); 'instruction' for how to talk or what to do.",
    parameters: obj({ kind: { type: "string", enum: ["instruction", "avoid"] }, text: { type: "string" } }, ["kind", "text"]) },
  { name: "remove_instruction", description: "Remove one numbered line (from show_instructions).",
    parameters: obj({ kind: { type: "string", enum: ["instruction", "avoid"] }, line: { type: "integer" } }, ["kind", "line"]) },
  { name: "list_viewings", description: "Upcoming viewings (id, time in Muscat, customer, property). Everything in the next 30 days with no input. For one day give day; for a period ('this week' = today until Friday, 'next week') give from and to. One call, YYYY-MM-DD.",
    parameters: obj({ day: { type: "string" }, from: { type: "string" }, to: { type: "string" } }) },
  { name: "move_viewing", description: "Move a viewing to a new time (Muscat, 'YYYY-MM-DD HH:MM'). The customer is told on WhatsApp unless tell_customer is false.",
    parameters: obj({ viewing_id: { type: "integer" }, new_time: { type: "string" }, tell_customer: { type: "boolean" } }, ["viewing_id", "new_time"]) },
  { name: "cancel_viewing", description: "Cancel a viewing. The customer is told on WhatsApp unless tell_customer is false.",
    parameters: obj({ viewing_id: { type: "integer" }, tell_customer: { type: "boolean" } }, ["viewing_id"]) },
  { name: "book_viewing", description: "Book a new viewing for a customer (Muscat time). customer = their name as saved, or phone number. The customer is told on WhatsApp unless tell_customer is false.",
    parameters: obj({ customer: { type: "string" }, code: { type: "string" }, time: { type: "string", description: "YYYY-MM-DD HH:MM" }, tell_customer: { type: "boolean" } }, ["customer", "code", "time"]) },
  { name: "message_customer", description: "Send one customer a WhatsApp message the admin dictates ('tell Ahmed the flat is still available', 'خبر سالم …'). Not for a waiting question of theirs (answer_question), a booking (book_viewing, move_viewing) or a listing sent to all who match (send_listing).",
    parameters: obj({ customer: { type: "string", description: "their name as saved, or phone number" }, text: { type: "string", description: "the message to the customer in the admin's meaning and nothing added, in the language the customer writes in" }, admin_confirmed: { type: "boolean", description: "true only after the admin said yes to telling this customer an internal price" } }, ["customer", "text"]) },
  { name: "pause_customer", description: "Stop the customer agent in ONE customer's chat (a person of the team answers them), or start it again there. For 'stop answering Ahmed', 'خل محادثة سالم علي أنا'. All chats: set_agent.",
    parameters: obj({ customer: { type: "string", description: "their name as saved, or phone number" }, agent_answers: { type: "boolean", description: "false = stop in this chat, true = start again" } }, ["customer", "agent_answers"]) },
  { name: "close_times", description: "Stop anyone booking viewings between two times (Muscat, 'YYYY-MM-DD HH:MM'). Existing viewings in that time are listed, not cancelled. For one property only ('close the flat's viewings tomorrow') give its code; without code it is every property.",
    parameters: obj({ code: { type: "string", description: "only when the admin means one property: its code, e.g. AQ-1001" }, from: { type: "string" }, to: { type: "string" }, note: { type: "string" } }, ["from", "to"]) },
  { name: "list_closed_times", description: "The normal viewing hours and days, and the times closed for booking, numbered.", parameters: obj({}) },
  { name: "reopen_times", description: "Reopen one closed time by its number from list_closed_times.", parameters: obj({ number: { type: "integer" } }, ["number"]) },
  { name: "set_viewing_hours", description: "The general viewing hours, for every property that has none of its own: start and end hour (0-24) and the days (0 Sunday … 6 Saturday). Give only what changes. For one property: edit_listing (viewing_days, viewing_from, viewing_to).",
    parameters: obj({ start: { type: "integer" }, end: { type: "integer" }, days: { type: "array", items: { type: "integer" } } }) },
  { name: "set_agent", description: "Switch the customer agent on or off for all chats. Off for a while (\"for an hour\", \"until 5pm\"): give minutes or until, and it comes back on by itself. Off at a LATER time or day (\"on Friday\", \"tomorrow from 2 to 4\"): give from and until; it keeps answering until then.", parameters: obj({ on: { type: "boolean" }, minutes: { type: "number", description: "off for this many minutes" }, from: { type: "string", description: "only when the pause starts later than now: when it starts, YYYY-MM-DD HH:MM (a whole day: 00:00)" }, until: { type: "string", description: "off until this Muscat time, YYYY-MM-DD HH:MM (a whole day: 23:59)" } }, ["on"]) },
  { name: "set_listing_status", description: "Mark one of our listings (by code, e.g. AQ-1003) available, reserved, rented, sold or hidden. The agent stops offering it at once.",
    parameters: obj({ code: { type: "string" }, status: { type: "string", enum: ["available", "reserved", "rented", "sold", "hidden"] } }, ["code", "status"]) },
  { name: "set_listing_price", description: "Change a listing's monthly rent and/or sale price in OMR. rent_price / sale_price are the NEW full price ('make it 220'). To raise or lower it by an amount or percent ('lower it by 10', 'نزل السعر عشرة ريال', 'زيد 5%') give change_by or change_pct instead (negative to lower) and the system works out the new price. Customers whose requests now fit are listed.",
    parameters: obj({ code: { type: "string" }, rent_price: { type: "number" }, sale_price: { type: "number" }, change_by: { type: "number" }, change_pct: { type: "number" }, admin_confirmed: { type: "boolean", description: "true only after the admin confirmed an unusually big change" } }, ["code"]) },
  { name: "set_listing_location", description: "Put one of our listings at the right place on the map: its page's map, the map link customers get and the places nearby follow. The admin sends a Google Maps link (short ones from the phone are fine) or a location pin, in this message or one just before; the system reads the point from it itself. For a building (\"موقع بناية العلا\"), call it once for each of our listings in that building.",
    parameters: obj({ code: { type: "string" }, admin_confirmed: { type: "boolean", description: "true only after the admin confirmed a move of several kilometres" } }, ["code"]) },
  { name: "edit_listing", description: "Change anything about one of our listings: its name on the website, type (villa, flat…), rent or sale, area, project and unit, bedrooms, bathrooms, size, floor, furnishing, description, photo links, video links, its own viewing days and hours (or that our team arranges its viewings), its contract terms (shortest contract, months in advance, how the rest is paid, other terms), whether its price is negotiable or fixed, breaks inside its viewing hours, a note for staff, owner, exact place shown or not, and whether it is on the website (publish). Give only what the admin asked to change, with their own words and numbers. Also the lowest price we accept ('ممكن ننزلها إلى', 'we can go down to'), which stays internal. Not for the price itself or sold/rented.",
    parameters: obj({ code: { type: "string" }, publish: { type: "boolean" }, bedrooms: { type: "integer" }, bathrooms: { type: "integer" }, floor: { type: "integer" }, size_sqm: { type: "number" }, furnished: { type: "string", enum: [...FURNISHING] }, ...LISTING_FIELDS,
      add_ar: { type: "string", description: "a line to ADD to the Arabic description, the rest stays ('write in the description that…', 'اكتب في الوصف إن…', 'ضيف')" }, add_en: { type: "string", description: "the same added line in English" },
      remove_line: { type: "string", description: "words of the line to take out of the description" },
      description_ar: { type: "string", description: "ONLY when the admin wrote a whole new description: it replaces everything there now" }, description_en: { type: "string" } }, ["code"]) },
  { name: "add_photos", description: "Add the photos the admin sent here in the last hour to a listing that already exists (code from our_listings). If they sent none, it says so.",
    parameters: obj({ code: { type: "string" } }, ["code"]) },
  { name: "edit_photos", description: "Change the photos of a listing: take some off (remove), choose the main one (cover), put one in another place (move), swap one for a photo the admin just sent here (replace), or write what a photo shows (label: \"write the pool on it\" = label_ar المسبح). \"It\" or \"عليها\" is the photo spoken of last: one just made the cover is number 1 now. Photos are named by their place on the listing's page (1 = the cover shown first, 2 = the next, …; 'the last' = -1). If they did not say which one, ask; never pick one yourself. New photos beside the old ones: add_photos.",
    parameters: obj({ code: { type: "string" }, action: { type: "string", enum: ["remove", "cover", "move", "replace", "label"] }, number: { type: "integer", description: "the photo's place on the page as the admin said it; -1 for the last" }, numbers: { type: "array", items: { type: "integer" }, description: "remove: several at once" }, all: { type: "boolean", description: "remove or replace: every photo, only when the admin said all" }, to: { type: "integer", description: "move: its new place" },
      label_ar: { type: "string", description: "label: the admin's words; \"-\" takes the label off" }, label_en: { type: "string" } }, ["code", "action"]) },
  { name: "create_listing", description: "Create a new listing as a DRAFT (not on the website until approved) from what the admin wrote, with the photos they sent in the last hour. Use only facts the admin gave; leave the rest out.",
    parameters: obj({ kind: { type: "string", description: "Apartment, Villa, Townhouse, Land, Shop, Office, Commercial, Room…" }, purpose: { type: "string", enum: ["rent", "sale"] },
      price: { type: "number", description: "OMR; monthly for rent" }, area: { type: "string", description: "neighbourhood or wilayat as the admin wrote it" },
      bedrooms: { type: "integer" }, bathrooms: { type: "integer" }, size_sqm: { type: "number" }, furnished: { type: "string", enum: [...FURNISHING] }, name_ar: LISTING_FIELDS.name_ar, name_en: LISTING_FIELDS.name_en,
      description_ar: { type: "string" }, description_en: { type: "string" } }, ["kind", "purpose", "price"]) },
  { name: "matching_customers", description: "Customers with open requests that fit one of our listings (by code). Use before send_listing.",
    parameters: obj({ code: { type: "string" } }, ["code"]) },
  { name: "send_listing", description: "Send a listing to the matching customers listed by matching_customers. ONLY after the admin replied yes to that exact list in this chat.",
    parameters: obj({ code: { type: "string" }, admin_confirmed: { type: "boolean" } }, ["code", "admin_confirmed"]) },
  { name: "our_listings", description: "AQAR's own listings with code, type, area, rent/sale price, status, photos, how often their page was opened on the website, and link. Filters optional. The ONLY source for naming listings or prices.",
    parameters: obj({ purpose: { type: "string", enum: ["rent", "sale", "any"] }, code: { type: "string", description: "one listing, with its full text" }, kind: { type: "string" }, area: { type: "string" }, include_unpublished: { type: "boolean" } }) },
  { name: "owner_report", description: "The monthly report for a property's owner: website views, customers it was sent to, viewings, offers, and what visitors said after seeing it (no names). Also for 'what did people say about the flat after the viewing?'. The admin forwards it to the owner.",
    parameters: obj({ code: { type: "string" }, month: { type: "string", description: "YYYY-MM; empty = this month" } }, ["code"]) },
  { name: "numbers", description: "Counts for today, the last 7 days (week) or since the 1st of this month (month): new requests (rent / buy), viewings, WhatsApp chats, waiting questions, listings available; for today also how many replies the agent sent and has left.",
    parameters: obj({ period: { type: "string", enum: ["today", "week", "month"] } }, ["period"]) },
  { name: "company_money", description: "The company's own money from the CRM's invoices, payments and expenses: income received, spent, profit, still owed by customers. For 'how much did we make this month?', 'what did we spend?', 'who still owes us?' (total only). Not the rents or prices of the listings (our_listings).",
    parameters: obj({ period: { type: "string", enum: ["today", "this_month", "last_month", "this_year"] } }, ["period"]) },
  { name: "customer_requests", description: "Open requests from customers looking for a property: how many, and who (request number, customer, type, area, budget, bedrooms). For 'how many are looking for a flat in Bausher?'. All filters optional.",
    parameters: obj({ purpose: { type: "string", enum: ["rent", "sale", "any"] }, kind: { type: "string" }, area: { type: "string" } }) },
  { name: "customer_chats", description: "What customers wrote on WhatsApp lately and what was answered (by the agent or a colleague), newest chat first. For 'what did you tell the last customer?', 'what did Said ask?', 'show me today's chats'. customer: part of a name or phone number, only if the admin names one. about: for 'what did the agent tell them about pets?', 'did anyone ask about the pool?': searches every customer chat for a subject.",
    parameters: obj({ customer: { type: "string" }, about: { type: "array", items: { type: "string" }, description: "the subject as customers may write it, several words in Arabic and in English, e.g. حيوان, قطة, كلب, pet, dog, cat" }, chats: { type: "integer", description: "how many chats, 1 to 5 (default 1)" }, today_only: { type: "boolean", description: "true for \"today's chats\": only customers who wrote today" } }) },
  { name: "recent_changes", description: "The change log: what was changed in the system, when, and by whom (staff on the website admin, or by WhatsApp). For 'what changed today?', 'who changed the price?'.",
    parameters: obj({ period: { type: "string", enum: ["today", "week", "month"] } }, ["period"]) },
  { name: "market_prices", description: "Prices in an area from other sites (Market Radar, last 30 days) next to our own listings: count, lowest, average, highest, and the price per square metre where the size is known.",
    parameters: obj({ area: { type: "string" }, purpose: { type: "string", enum: ["rent", "sale"] }, kind: { type: "string" }, bedrooms: { type: "integer" } }, ["area", "purpose"]) },
  { name: "saved_answers", description: "What the team already answered and the customer agent uses again (pets, water and electricity, who may buy…), for one listing or all. Not shown on the website.",
    parameters: obj({ code: { type: "string" } }) },
  { name: "save_answer", description: "Keep a fact for the customer agent that is not in the listing's public text and that the admin tells you ('pets are allowed in the Bawshar villa', 'the villa has no pool, tell whoever asks'): saved in the back end only, used when a customer asks. Give the listing's code; 'all' for the company itself, the marketing packages, refunds and general policies, or when the admin says it holds for every property. The same question again replaces the old answer.",
    parameters: obj({ code: { type: "string" }, question: { type: "string", description: "the question a customer would ask, short, in the admin's language" }, answer: { type: "string", description: "the admin's own words" }, replaces: { type: "array", items: { type: "integer" }, description: "ids of kept answers this one takes the place of" } }, ["code", "question", "answer"]) },
  { name: "website_contact", description: "The contact details the website shows now: phone, WhatsApp, email, Instagram, Facebook, Threads.", parameters: obj({}) },
  { name: "set_website_contact", description: "Change or take off a contact detail shown on the website (and given by the customer agent). value exactly as the admin wrote it; \"\" to take it off the site.",
    parameters: obj({ field: { type: "string", enum: Object.keys(CONTACT_KEYS) }, value: { type: "string" } }, ["field", "value"]) },
  { name: "forget_answer", description: "Stop using a kept answer (id from saved_answers).", parameters: obj({ answer_id: { type: "integer" } }, ["answer_id"]) },
  { name: "answer_question", description: "Send the admin's answer to a customer's waiting question (ids in the context).",
    parameters: obj({ question_id: { type: "integer" }, answer: { type: "string" } }, ["question_id", "answer"]) },
  ...RECORD_TOOLS,
  ...PLAN_TOOLS,
];
const FUNCTIONS = TOOLS.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.parameters } }));

async function viewingRow(id: number) {
  const [row] = await db.select({ a: activities, c: contacts, p: properties, r: requests }).from(activities)
    .leftJoin(contacts, eq(activities.contactId, contacts.id)).leftJoin(properties, eq(activities.propertyId, properties.id))
    .leftJoin(requests, eq(activities.requestId, requests.id))
    .where(and(eq(activities.id, id), eq(activities.type, "viewing"), eq(activities.done, false)));
  return row ?? null;
}

/** The customers (never an admin) with this name or phone number, one per phone. */
async function customersNamed(who: string) {
  const digits = latinDigits(who).replace(/\D/g, "").replace(/^(00)?968(?=\d{8}$)/, ""), admins = (await adminPhones()).map((a) => `+${a.phone}`);
  const found = who.length < 2 ? [] : await db.select().from(contacts).where(and(sql`${contacts.phone} not like '+96800%'`, admins.length ? or(isNull(contacts.phone), notInArray(contacts.phone, admins)) : undefined,
    digits.length >= 8 ? like(contacts.phone, `%${digits}`) : ilike(contacts.name, `%${who.replace(/[%_\\]/g, "")}%`))).orderBy(desc(contacts.id)).limit(8);
  return found.filter((c, k) => !c.phone || found.findIndex((x) => x.phone === c.phone) === k);
}
/** Tells the customer on WhatsApp when the 24-hour window is open; otherwise says so, so the admin can call them. */
async function tellCustomer(row: NonNullable<Awaited<ReturnType<typeof viewingRow>>>, ar: string, en: string) {
  if (!row.c?.phone || !row.a.contactId) return "no phone saved for this customer";
  if (!(await windowOpen(row.a.contactId))) return "not told on WhatsApp (no message from them in the last 24 hours): call them";
  const text = (row.r?.language ?? "ar") === "en" ? en : ar;
  const result = await sendText(row.c.phone, text);
  await recordOut(row.a.contactId, row.c.phone, text, result, null, { bot: true });
  return result.ok ? "customer told on WhatsApp" : `could not message the customer (${result.error})`;
}

/** What the website's contact page and buttons show, by the setting that holds it. */
export const contactValue = (field: string, raw: string): string | null => {
  if (!raw) return field === "whatsapp" ? null : field === "phone" || field === "email" ? "-" : "";
  if (field === "phone" || field === "whatsapp") return /^\+?[\d\s-]+$/.test(raw) && /^\d{8,15}$/.test(raw.replace(/\D/g, "")) ? raw.replace(/[\s-]/g, "") : null;
  if (field === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw) ? raw : null;
  const link = /^https?:\/\//.test(raw) ? raw.replace(/^http:/, "https:") : `https://${raw}`;
  return new RegExp(`^https://([\\w-]+\\.)*${field}\\.(com|net)/[^\\s]+$`, "i").test(link) ? link : null;
};
type AdminCtx = { contactId: number; /** the language the admin writes in: names and links of listings follow it */ lang?: "ar" | "en"; /** what the admin wrote (this message and the last few), to check a new text is really theirs */ said?: string; /** package changes made in one message are undone together */ batch?: string; download?: (mediaId: string) => Promise<{ data: Buffer; mime: string } | null>; /** tests: Google Maps stands in here */ fetcher?: (url: string, init?: RequestInit) => Promise<Response> };

/** Open requests that fit a listing (the matcher's suggestions), with the customer, for the admin's yes/no. */
async function fitting(propertyId: number) {
  const rows = await db.select({ m: matches, r: requests, c: contacts }).from(matches).innerJoin(requests, eq(matches.requestId, requests.id))
    .innerJoin(contacts, eq(requests.contactId, contacts.id))
    .where(and(eq(matches.propertyId, propertyId), inArray(matches.status, ["suggested", "approved"]), inArray(requests.status, [...OPEN_STATUSES])));
  return rows.map(({ m, r, c }) => ({ m, r, line: `${c.name} (${r.number}${r.budgetMax ? `, up to ${Number(r.budgetMax)} OMR` : ""})` }));
}

/** A listing type as the admin writes it (Arabic or English, singular or plural) → our English type word. */
function kindKey(v: unknown) {
  const t = String(v ?? "").trim().toLowerCase();
  if (!t) return "";
  const map: [RegExp, string][] = [[/شق[ةه]|شقق|flat|apartment/, "apartment"], [/فيل[اه]|فلل|villa/, "villa"], [/محل|محلات|shop/, "shop"],
    [/غرف[ةه]|غرف|room/, "room"], [/مكتب|office/, "office"], [/تجاري|commercial/, "commercial"], [/ارض|أرض|land/, "land"], [/مستودع|warehouse/, "warehouse"], [/بناي[ةه]|عمار[ةه]|building/, "building"]];
  return map.find(([re]) => re.test(t))?.[1] ?? t;
}
const kindMatches = (text: string, kind: string) => text.toLowerCase().includes(kind) || kindKey(text) === kind;

/** Tools that only read. Every other tool is a change and always ends in the change log. */
export const ADMIN_READS = new Set(["owner_report", "show_plans", "plan_orders", "show_instructions", "list_viewings", "list_closed_times", "matching_customers", "our_listings", "numbers", "company_money", "market_prices", "customer_requests", "recent_changes", "saved_answers", "customer_chats", "website_contact", "find_record"]);

/** The new price of a listing from the admin's order: a full price, or raised/lowered by an amount or percent. A price far from the old one is asked about first. */
export function listingPrice(p: { rentPrice: number | null; salePrice: number | null; purpose: string }, input: Record<string, unknown>): { rentPrice?: number; salePrice?: number } | { error: string } {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : undefined);
  const by = num(input.change_by), pct = num(input.change_pct);
  let rentPrice = num(input.rent_price), salePrice = num(input.sale_price);
  if ((rentPrice != null && rentPrice <= 0) || (salePrice != null && salePrice <= 0)) return { error: "A price can't be zero or negative. To lower it by an amount use change_by (e.g. change_by -10), not rent_price. Nothing was changed: call this again correctly." };
  if (by || pct) {
    const sale = p.salePrice != null && (p.purpose === "sale" || p.rentPrice == null), old = sale ? p.salePrice : p.rentPrice;
    if (old == null) return { error: "it has no price yet: ask the admin for the full price" };
    const now = Math.round((pct ? old * (1 + pct / 100) : old + by!) * 1000) / 1000;
    if (now <= 0) return { error: `that would make the price ${now}: ask the admin what the new price should be` };
    rentPrice = sale ? undefined : now; salePrice = sale ? now : undefined;
  }
  if (!rentPrice && !salePrice) return { error: "give rent_price or sale_price (the new full price), or change_by / change_pct" };
  if ((rentPrice ?? salePrice)! >= 100_000_000) return { error: "that price is too high to be real: ask the admin" };
  for (const [old, now] of [[p.rentPrice, rentPrice], [p.salePrice, salePrice]]) if (old && now && (now < old * 0.4 || now > old * 2.5) && input.admin_confirmed !== true)
    return { error: `Not changed: the price now is ${old} and ${now} is very different, so it may be a mistake. If the admin meant raise or lower BY that amount, call again with change_by. Otherwise ask the admin to confirm "${old} → ${now}?" and only after their yes call again with admin_confirmed true.` };
  return { rentPrice, salePrice };
}

/** A line without bullets, punctuation or spelling variants, to see that it is already there. */
const plainLine = (t: string) => t.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
type Described = { descriptionAr: string | null; descriptionEn: string | null };
/**
 * A listing's description from the admin's order. "Write that it has new ACs" adds a line and keeps the rest (conditions,
 * deposit, who it is for); a whole new text replaces the old one only when the admin wrote that text (`adminSaid`).
 */
export function listingDescription(p: Described, input: Record<string, unknown>, adminSaid?: string): Partial<Described> | { error: string } {
  const given = (k: string) => (typeof input[k] === "string" && (input[k] as string).trim() ? (input[k] as string).trim().slice(0, 4000) : undefined);
  const bag = (t: string) => t.toLowerCase().replace(/[أإآ]/g, "ا").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2).map((w) => w.replace(/^(وال|ال|و)/, ""));
  const share = (part: string, whole: string) => { const w = bag(part), all = new Set(bag(whole)); return w.length ? w.filter((x) => all.has(x)).length / w.length : 1; };
  const now = { ar: htmlToText(p.descriptionAr ?? ""), en: htmlToText(p.descriptionEn ?? "") };
  const out: Partial<Described> = {};
  const drop = given("remove_line");
  if (drop) {
    for (const l of ["ar", "en"] as const) {
      const lines = now[l].split("\n"), kept = lines.filter((x) => !x.trim() || !(x.toLowerCase().includes(drop.toLowerCase()) || share(drop, x) === 1));
      if (kept.length < lines.length) { now[l] = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(); out[l === "ar" ? "descriptionAr" : "descriptionEn"] = textToHtml(now[l]); }
    }
    if (!Object.keys(out).length) return { error: `No line in the description says that. The description now: ${(now.ar || now.en).slice(0, 1500)}` };
  }
  for (const l of ["ar", "en"] as const) {
    const key = l === "ar" ? "descriptionAr" as const : "descriptionEn" as const;
    const add = given(`add_${l}`), whole = given(`description_${l}`);
    if (whole && !add) {
      // Replacing: fine when there is nothing to lose, when the old text is still in it, or when the admin typed the new text.
      const keeps = share(now[l], whole) >= 0.8, typed = adminSaid === undefined || (bag(whole).length >= 3 && share(whole, adminSaid) >= 0.7);
      if (now[l] && !keeps && !typed) return { error: `Not changed: that would delete the rest of the description (${now[l].split("\n").filter(Boolean).length} lines the admin did not ask to remove). To add something use add_ar / add_en with only the new line; to take something out use remove_line.` };
      now[l] = whole; out[key] = textToHtml(whole);
    } else if (add && !now[l].split("\n").some((x) => plainLine(x) === plainLine(add))) {
      const bullet = /(^|\n)\s*•/.test(now[l]) && !/^\s*•/.test(add) ? "• " : "";
      now[l] = [now[l], `${bullet}${add}`].filter(Boolean).join(bullet ? "\n" : "\n\n"); out[key] = textToHtml(now[l]);
    }
  }
  return out;
}

/** "What did the agent say about pets?": the customers' messages on a subject, in every chat, each with what was answered. */
async function chatsAbout(about: string[], customer: string) {
  const words = [...new Set(about.map((w) => w.trim().replace(/[%_\\]/g, "")).filter((w) => w.length > 2))].slice(0, 10);
  const admins = (await adminPhones()).map((a) => `+${a.phone}`), digits = customer.replace(/\D/g, "");
  // (A short English word only as a word: "cat" is not in "location".)
  const has = words.map((w) => (/^[a-z ]+$/i.test(w) ? sql`${waMessages.body} ~* ${`\\m${w}(s|es)?\\M`}` : ilike(waMessages.body, `%${w}%`)));
  const asked = await db.select({ id: waMessages.id, c: waMessages.contactId, body: waMessages.body, at: waMessages.createdAt, name: contacts.name, phone: contacts.phone }).from(waMessages).innerJoin(contacts, eq(contacts.id, waMessages.contactId))
    .where(and(eq(waMessages.direction, "in"), admins.length ? notInArray(contacts.phone, admins) : undefined, sql`${contacts.phone} not like '+96800%'`, or(...has),
      customer ? or(ilike(contacts.name, `%${customer.replace(/[%_\\]/g, "")}%`), digits.length >= 4 ? like(contacts.phone, `%${digits}%`) : undefined) : undefined)).orderBy(desc(waMessages.id)).limit(6);
  const found = await Promise.all(asked.map(async (m) => {
    const next = await db.select().from(waMessages).where(and(eq(waMessages.contactId, m.c!), sql`${waMessages.id} > ${m.id}`, notInArray(waMessages.status, ["draft", "discarded"]))).orderBy(asc(waMessages.id)).limit(6);
    const k = next.findIndex((x) => x.direction === "in"), ours = (k < 0 ? next : next.slice(0, k)).slice(0, 2);
    return { customer: m.name, phone: m.phone, time: showDay(m.at), asked: m.body.slice(0, 300), answered: ours.map((x) => ({ from: x.bot ? "agent" : "colleague", text: x.body.slice(0, 500), ...(x.status === "failed" ? { not_delivered: true } : {}) })) };
  }));
  // (The team's answer often comes later, in a message of its own.)
  const team = await db.select({ q: agentQuestions.question, a: agentQuestions.answer, status: agentQuestions.status, customer: contacts.name }).from(agentQuestions).leftJoin(contacts, eq(contacts.id, agentQuestions.contactId))
    .where(or(...words.map((w) => (/^[a-z ]+$/i.test(w) ? sql`${agentQuestions.question} ~* ${`\\m${w}(s|es)?\\M`}` : ilike(agentQuestions.question, `%${w}%`))))).orderBy(desc(agentQuestions.id)).limit(5);
  return { subject: words, found, questions_to_the_team: team.map((x) => ({ customer: x.customer, question: x.q.slice(0, 200), ...(x.a ? { answer_sent: x.a.slice(0, 400) } : { answer_sent: null, state: x.status === "open" ? "waiting for the admin" : x.status }) })),
    note: found.length || team.length ? "Say who asked, when, and what was answered, exactly as written here, newest first. Nothing else was asked about it." : "No customer has written about this. Say so; what the agent is told to say is in show_instructions and saved_answers." };
}

/** The admin's photos from the last hour that no listing has used yet become this listing's photos (after the ones it has). */
async function attachPhotos(ctx: AdminCtx, propertyId: number) {
  const recent = await db.select().from(waMessages).where(and(eq(waMessages.contactId, ctx.contactId), eq(waMessages.direction, "in"), gte(waMessages.createdAt, new Date(Date.now() - 3_600_000))))
    .orderBy(asc(waMessages.id));
  const [had] = await db.select({ n: sql<number>`count(*)::int`, last: sql<number>`coalesce(max(${images.sort}), -1)::int` }).from(images).where(and(eq(images.ownerType, "property"), eq(images.ownerId, propertyId)));
  const [p] = await db.select({ cover: properties.coverImage }).from(properties).where(eq(properties.id, propertyId));
  let photos = 0, storage = true, cover = !!p?.cover;
  for (const m of recent) {
    const photo = m.media.find((x) => x.caption === "photo");
    if (!photo || photos >= 12) continue;
    const file = await (ctx.download ?? downloadMedia)(photo.url.slice(VOICE_URL.length));
    if (!file) continue;
    const up = await uploadImage(new File([new Uint8Array(file.data)], "photo", { type: file.mime }), "properties");
    if (!up.ok) { storage = up.error !== "storage"; if (!storage) break; continue; }
    await db.insert(images).values({ ownerType: "property", ownerId: propertyId, url: up.url, sort: had.last + 1 + photos });
    if (!cover) { await db.update(properties).set({ coverImage: up.url }).where(eq(properties.id, propertyId)); cover = true; }
    photos++;
    await db.update(waMessages).set({ media: m.media.map((x) => (x === photo ? { ...x, caption: "photo:used" } : x)) }).where(eq(waMessages.id, m.id));
  }
  return { photos, storage, had: had.n };
}
const movedMetres = (p: { lat: number | null; lng: number | null }, [lat, lng]: [number, number]) => p.lat != null && p.lng != null
  ? Math.round(6_371_000 * Math.hypot((lng - p.lng) * Math.PI / 180 * Math.cos(lat * Math.PI / 180), (lat - p.lat) * Math.PI / 180)) : null;
/** A correction is a short way. Kilometres away it may be another listing's link: asked once, never done quietly. */
export const farMove = (p: { code: string; lat: number | null; lng: number | null; showExactLocation: boolean }, to: [number, number]) => {
  const m = movedMetres(p, to);
  return m != null && m > 5_000 && p.showExactLocation ? `Nothing was changed yet: the link is ${(m / 1000).toFixed(1)} km away from where ${p.code} is on the map now. Name the listing, say how far it is, and ask if this really is its new place on the map. After a yes, call this again with admin_confirmed true.` : null;
};
/** Our other listings at the same spot (the same building), so none is forgotten when a building's place is corrected. */
export async function sameSpot(id: number, spots: { lat: number | null; lng: number | null }[]) {
  const rows = await db.select().from(properties).where(and(ne(properties.id, id), ne(properties.status, "hidden")));
  const near = rows.filter((x) => x.lat != null && x.lng != null && spots.some((s) => s.lat != null && s.lng != null && movedMetres(x, [s.lat, s.lng])! < 120));
  return near.length ? { also_at_this_spot: near.slice(0, 6).map((x) => `${x.code}: ${x.title}`.slice(0, 160)), if_the_building_was_meant: "These are ours too, in the same place. When the admin spoke of the building, not of one listing, call set_listing_location for each of them now, then tell what was done for all." } : {};
}
/** The place on the map the admin sent, read from their own link (never a point the model writes). */
export async function placeSent(said: string, fetcher?: AdminCtx["fetcher"]): Promise<{ point: [number, number] } | { error: string; link?: string }> {
  const link = mapLinksIn(said)[0];
  if (!link) return { error: "Nothing was changed: there is no Google Maps link in the admin's last messages. Ask them to send the place's link from Google Maps (or their location pin) here." };
  const got = await pointFromMapLink(link, fetcher);
  if ("point" in got) return got;
  return { ...(got.error === "not_found" ? { link } : {}), error: got.error === "outside_oman" ? "Nothing was changed: the link opens a place outside Oman. Say that and ask for the right link."
    : got.error === "no_answer" ? "Nothing was changed: Google Maps did not answer just now. Say that and ask them to send the link again in a minute."
    : "Nothing was changed: the link opens, but shows no exact point. Ask them to put a pin on the building in Google Maps (press and hold), then Share, and send that link, or to send the location pin itself here in WhatsApp." };
}
export async function runAdminTool(name: string, input: Record<string, unknown>, ctx: AdminCtx = { contactId: 0 }): Promise<unknown> {
  const who = actor();
  if (!who) return asActor({ via: "whatsapp", name: "Admin", said: "" }, () => runAdminTool(name, input, ctx));
  const before = who.logged;
  const out = await adminTool(name, input, ctx);
  // A change whose tool wrote no line of its own (a new tool, a forgotten case) is still logged, with what was asked.
  const ok = !!out && typeof out === "object" && "ok" in out && !("error" in out) && !("already_there" in out);
  if (ok && !ADMIN_READS.has(name) && who.logged === before) await audit(`wa_admin_${name}`, "setting", null, { input });
  return out;
}

/** What an undo can put back on a listing from the values in the log (its other changes keep their own undo beside them). */
const UNDOABLE = ["rentPrice", "salePrice", "status", "public", "verified", "bedrooms", "bathrooms", "floor", "sizeSqm", "furnished", "lat", "lng", "showExactLocation", "mapUrl"] as const;
/** "Undo it" / "رجعه مثل ما كان" when this admin's last change was to a listing: the old values, from the log. null = not such a change. */
async function undoLastChange() {
  if (PLAN_TALK.test(actor()?.said ?? "")) return null;
  const last = await lastOther();
  const kept = last?.undo as ({ kind?: string; photos?: number; listing?: number; was?: Record<string, unknown>; now?: Record<string, unknown> } & Partial<PhotoUndo>) | null | undefined;
  if (kept?.photos) return undoPhotos(kept as PhotoUndo);
  if (kept?.kind) return undoRecord(kept as Parameters<typeof undoRecord>[0]);
  if (!last || !/^wa_admin_listing_(price|status|edited|location)$/.test(last.action) || !last.id) return null;
  const was = kept?.was ?? last.was as Record<string, unknown> | null, became = kept?.now ?? last.became as Record<string, unknown> | null;
  const keys = Object.keys(became ?? {});
  if (!was || !keys.length || (!kept && !keys.every((k) => (UNDOABLE as readonly string[]).includes(k)))) return null;
  const [p] = await db.select().from(properties).where(eq(properties.id, last.id));
  if (!p) return null;
  if (!keys.every((k) => String(p[k as keyof typeof p] ?? "") === String(became![k] ?? ""))) return { error: `Nothing was undone: ${p.code} was changed again since then. Tell the admin what it has now and ask what they want.`, now: Object.fromEntries(keys.map((k) => [k, p[k as keyof typeof p]])) };
  const set = Object.fromEntries(keys.map((k) => [k, was[k] ?? (k === "mapUrl" ? "" : null)])) as Partial<typeof p>;
  await db.update(properties).set({ ...set, updatedAt: new Date() }).where(eq(properties.id, p.id));
  await matchSupply({ propertyIds: [p.id] });
  await refreshSite();
  await auditChange(last.action, "property", p.id, p, set, null, { undo: { listing: p.id, was: became, now: was } });
  const said = (v: Record<string, unknown> | null) => Object.fromEntries(Object.entries(v ?? {}).map(([k, x]) => [k, typeof x === "string" ? htmlToText(x).slice(0, 300) : x]));
  return { ok: true, undone: last.what, code: p.code, was: said(became), now: said(was) };
}

async function adminTool(name: string, input: Record<string, unknown>, ctx: AdminCtx): Promise<unknown> {
  if (name === "undo_plan_change") { const back = await undoLastChange(); if (back) return back; }
  if (RECORD_TOOLS.some((t) => t.name === name)) return runRecordTool(name, input, { said: ctx.said });
  if (isPlanTool(name)) return runPlanTool(name, input, { via: "whatsapp", name: `${actor()?.name || "Admin"} (WhatsApp)`, batch: ctx.batch });
  const s = await botSettings();
  if (name === "show_instructions") {
    return { added_from_whatsapp: lines(s.adminRules).map((l, i) => `${i + 1}. ${l}`), never_say: lines(s.avoid).map((l, i) => `${i + 1}. ${l}`),
      main_instructions: s.instructions.slice(0, 9000), note: "added_from_whatsapp and never_say are the lines they can change here; main_instructions (commission, contract, cheques, pets, viewings…) are edited only on the website: Admin → WhatsApp → Agent settings. Asked what the agent says about something: answer from these lines, in a sentence or two, only about what was asked; never list them all. ask_team in them means the agent asks the admin." };
  }
  if (name === "add_instruction") {
    const text = String(input.text ?? "").replace(/\s+/g, " ").trim();
    if (!text) return { error: "empty" };
    if (text.length > MAX_RULE) return { error: `too long: one short rule (under ${MAX_RULE} characters) per line` };
    // A small rule may shape tone and wording; it may not loosen the facts or safety rules.
    // The agent always answers in the customer's own language: a rule can't force one language on everyone.
    if (/((بال)?(انجليزي|إنجليزي|انقليزي|عربي)[^.\n]{0,6}(بس|فقط))|(only|just) (in )?(english|arabic)|(english|arabic) only|(reply|respond|answer|talk)[^.\n]{0,20}in (english|arabic)\b/i.test(text))
      return { error: "refused: the agent always replies in the customer's own language (a fixed rule), so a rule can't force one language. Tell the admin that in their language; nothing was saved." };
    const inside = await tellsLowest(text);
    if (inside.length) return { error: `refused: that number is the internal lowest price of ${inside.join(", ")}, and customers are never told it. If the price itself should change, use set_listing_price.` };
    if (UNSAFE.test(text)) return { error: "refused: this would break the fixed rules (no invented listings, prices, bookings or promises; privacy). Tell the admin it cannot be changed from here." };
    const avoid = input.kind === "avoid";
    const key = avoid ? "waBotAvoid" : "waBotAdminRules";
    // Two rules sent one after the other are saved at the same time: each waits for the other, so neither is lost.
    const saved = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7302000001)`);
    const [kept] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, key));
    const all = lines(String(kept?.value ?? ""));
    if (all.some((l) => l.toLowerCase() === text.toLowerCase())) return { ok: true, already_there: true };
    // The same rule said again, a little longer or shorter: it takes the old one's place, so the two never stand against each other.
    const same = sameRule(all, text);
    if (same >= 0) {
      const was = all[same];
      await tx.insert(settings).values({ key, value: all.with(same, text).join("\n") }).onConflictDoUpdate({ target: settings.key, set: { value: all.with(same, text).join("\n") } });
      return { ok: true, kind: input.kind, line: same + 1, saved_exactly: text, replaced: was, note: "It took the place of the old line; nothing else needs removing." };
    }
    if (all.length >= MAX_RULES) return { error: `already ${MAX_RULES} lines: remove one first (show_instructions)` };
    const next = [...all, text].join("\n");
    await tx.insert(settings).values({ key, value: next }).onConflictDoUpdate({ target: settings.key, set: { value: next } });
    return { ok: true, kind: input.kind, line: all.length + 1, saved_exactly: text };
    });
    // (Written after the lock is let go: the log takes a connection of its own.)
    if ("replaced" in saved) await audit("wa_admin_rule_removed", "setting", null, { kind: input.kind, text: saved.replaced });
    if ("saved_exactly" in saved) await audit("wa_admin_rule_added", "setting", null, { kind: input.kind, text });
    return saved;
  }
  if (name === "remove_instruction") {
    const avoid = input.kind === "avoid";
    const all = lines(avoid ? s.avoid : s.adminRules);
    const i = Number(input.line) - 1;
    if (!(i >= 0 && i < all.length)) return { error: `no line ${input.line}; there are ${all.length}` };
    const [gone] = all.splice(i, 1);
    await put(avoid ? "waBotAvoid" : "waBotAdminRules", all.join("\n"));
    await audit("wa_admin_rule_removed", "setting", null, { kind: input.kind, text: gone });
    return { ok: true, removed: gone };
  }
  if (name === "list_viewings") {
    const day = typeof input.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.day) ? input.day : null;
    const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(Date.parse(`${v}T00:00:00Z`) - OFFSET) : null);
    const from = date(day) ?? date(input.from) ?? new Date();
    const to = day ? new Date(from.getTime() + 86_400_000) : date(input.to) ? new Date(date(input.to)!.getTime() + 86_400_000) : new Date(Math.max(Date.now(), from.getTime()) + 30 * 86_400_000);
    const rows = await db.select({ a: activities, c: contacts, p: properties }).from(activities)
      .leftJoin(contacts, eq(activities.contactId, contacts.id)).leftJoin(properties, eq(activities.propertyId, properties.id))
      .where(and(eq(activities.type, "viewing"), eq(activities.done, false), gte(activities.dueAt, from), lt(activities.dueAt, to)))
      .orderBy(asc(activities.dueAt)).limit(30);
    // One day or a period was asked: what comes after it is said too, so "none today" is never told as "none coming".
    const later = day || date(input.to) ? await db.select({ a: activities, c: contacts, p: properties }).from(activities)
      .leftJoin(contacts, eq(activities.contactId, contacts.id)).leftJoin(properties, eq(activities.propertyId, properties.id))
      .where(and(eq(activities.type, "viewing"), eq(activities.done, false), gte(activities.dueAt, new Date(Math.max(to.getTime(), Date.now())))))
      .orderBy(asc(activities.dueAt)).limit(3) : null;
    const row = ({ a, c, p }: (typeof rows)[number]) => ({ id: a.id, time: showDay(a.dueAt!), customer: c?.name ?? "", property: p?.code ?? "" });
    return { viewings: rows.map(row), ...(later ? { asked_for: day ?? `${String(input.from ?? "today")} to ${String(input.to)}`, ...(later.length ? { next_after_that: later.map(row) } : { after_that: "no viewing booked" }) } : {}) };
  }
  if (name === "book_viewing") {
    const who = String(input.customer ?? "").trim(), at = muscatMoment(String(input.time));
    if (!at || at.getTime() < Date.now()) return { error: "time must be a future time like 2026-12-24 17:00" };
    const [p] = await db.select().from(properties).where(sql`upper(${properties.code}) = ${String(input.code ?? "").trim().toUpperCase()}`);
    if (!p) return { error: "No listing with that code. Find it with our_listings first." };
    const people = await customersNamed(who);
    if (!people.length) return { error: `Not booked: no customer saved as "${who}". A name may be saved in other letters (احمد = Ahmed): try that once, else ask the admin for the customer's phone number, or say they are not in the system.` };
    if (people.length > 1) return { error: "Not booked: several customers have that name. Ask the admin which one.", customers: people.map((c) => ({ name: c.name, phone: c.phone })) };
    const c = people[0], coming = await db.select({ a: activities, p: properties }).from(activities).leftJoin(properties, eq(activities.propertyId, properties.id))
      .where(and(eq(activities.type, "viewing"), eq(activities.done, false), or(eq(activities.contactId, c.id), eq(activities.propertyId, p.id)), gte(activities.dueAt, new Date())));
    const own = coming.find((x) => x.a.contactId === c.id && x.a.propertyId === p.id);
    if (own) return { error: `Not booked: ${c.name} already has viewing ${own.a.id} of ${p.code} on ${showDay(own.a.dueAt!)}. Say so and ask if it should move (move_viewing).` };
    const [a] = await db.insert(activities).values({ contactId: c.id, type: "viewing", dueAt: at, propertyId: p.id, source: "whatsapp_admin", body: `Booked by the admin on WhatsApp for ${c.name}` }).returning();
    await audit("wa_admin_viewing_booked", "activity", a.id, { after: { dueAt: at.toISOString() }, customer: c.name });
    const told = input.tell_customer === false ? "customer not told (as asked)" : await tellCustomer((await viewingRow(a.id))!,
      `تم حجز معاينة العقار ${p.code} لك: ${show(at)}. إذا لم يناسبك الموعد ردّ علينا هنا.`, `Your viewing of ${p.code} is booked: ${show(at)}. If that time does not suit you, reply here.`);
    const same = coming.find((x) => x.a.propertyId === p.id && x.a.dueAt!.getTime() === at.getTime());
    return { ok: true, id: a.id, time: showDay(at), customer: c.name, property: p.code, customer_note: told, ...(p.status !== "available" ? { warning: `this listing is ${p.status} at the moment` } : {}), ...(same ? { warning_time: "another customer views the same property at that time" } : {}) };
  }
  if (name === "message_customer") {
    const who = String(input.customer ?? "").trim(), text = String(input.text ?? "").trim();
    if (text.length < 2 || text.length > 900) return { error: "Not sent: write the message (under 900 characters)." };
    // Only what the admin said goes out in their name: no price, time or number they did not write.
    const own = latinDigits(ctx.said ?? ""), extra = ctx.said === undefined ? [] : (latinDigits(text).replace(/https?:\S+|\bAQ-\d+/gi, "").match(/\d+/g) ?? []).filter((n) => !new RegExp(`(?<!\\d)${n}(?!\\d)`).test(own));
    if (extra.length) return { error: `Not sent: the admin did not write ${extra.join(", ")}. Send only what they said, or ask them.` };
    const inside = input.admin_confirmed === true ? [] : await tellsLowest(text);
    if (inside.length) return { error: `Not sent yet: this message tells a customer the internal lowest price of ${inside.join(", ")}, which customers never see. Ask the admin if they really want this customer to know it; only after their yes call this again with admin_confirmed true.` };
    const people = await customersNamed(who);
    if (!people.length) return { error: `Not sent: no customer saved as "${who}". A name may be saved in other letters (احمد = Ahmed): try that once, else ask the admin for the customer's phone number.` };
    if (people.length > 1) return { error: "Not sent: several customers have that name. Ask the admin which one.", customers: people.map((c) => ({ name: c.name, phone: c.phone })) };
    const c = people[0];
    if (!c.phone) return { error: `Not sent: no phone number is saved for ${c.name}.` };
    // (One person can be saved twice under one number: the chat they last wrote in counts.)
    const [chat] = await db.select({ id: waMessages.contactId }).from(waMessages).innerJoin(contacts, eq(contacts.id, waMessages.contactId)).where(and(eq(contacts.phone, c.phone), eq(waMessages.direction, "in"))).orderBy(desc(waMessages.id)).limit(1);
    if (!chat?.id || !(await windowOpen(chat.id))) return { error: `Not sent: WhatsApp allows a free message only within 24 hours of the customer's last one, and ${c.name} has not written since. Tell the admin to call or message them on ${c.phone}.` };
    const result = await sendText(c.phone, text);
    await recordOut(chat.id, c.phone, text, result);
    if (!result.ok) return { error: `Not sent: WhatsApp refused it (${result.error}).` };
    await audit("wa_admin_customer_messaged", "contact", chat.id, { customer: c.name, text: text.slice(0, 300) });
    return { ok: true, customer: c.name, sent_exactly: text };
  }
  if (name === "pause_customer") {
    const people = await customersNamed(String(input.customer ?? "").trim()), answers = input.agent_answers === true;
    if (typeof input.agent_answers !== "boolean") return { error: "Not changed: say whether the agent should stop or answer in that chat." };
    if (!people.length) return { error: `Not changed: no customer saved as "${String(input.customer ?? "")}". A name may be saved in other letters (احمد = Ahmed): try that once, else ask the admin for the customer's phone number.` };
    if (people.length > 1) return { error: "Not changed: several customers have that name. Ask the admin which one.", customers: people.map((c) => ({ name: c.name, phone: c.phone })) };
    // (One person can be saved twice under one number: every chat of theirs.)
    const same = people[0].phone ? await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.phone, people[0].phone)) : [];
    if (!same.length) return { error: `Not changed: no phone number is saved for ${people[0].name}.` };
    for (const c of same) await setPaused(c.id, !answers, answers ? null : "staff_paused");
    await audit(answers ? "wa_admin_chat_resumed" : "wa_admin_chat_paused", "contact", same[0].id, { customer: people[0].name });
    return { ok: true, customer: people[0].name, agent_in_this_chat: answers ? "answers again" : "stopped until the admin starts it again; new messages there wait for a person", other_chats: "as before" };
  }
  if (name === "move_viewing") {
    const row = await viewingRow(Number(input.viewing_id));
    if (!row) return { error: "no upcoming viewing with that id (use list_viewings)" };
    const at = muscatMoment(String(input.new_time));
    if (!at || at.getTime() < Date.now()) return { error: "new_time must be a future time like 2026-12-24 17:00" };
    const old = row.a.dueAt!;
    await db.update(activities).set({ dueAt: at }).where(eq(activities.id, row.a.id));
    await audit("wa_admin_viewing_moved", "activity", row.a.id, { before: { dueAt: old.toISOString() }, after: { dueAt: at.toISOString() }, customer: row.c?.name ?? "" });
    const told = input.tell_customer === false ? "customer not told (as asked)" : await tellCustomer(row,
      `تم تغيير موعد معاينة العقار ${row.p?.code ?? ""} إلى ${show(at)}. إذا لم يناسبك الموعد ردّ علينا هنا.`,
      `Your viewing of ${row.p?.code ?? "the property"} has moved to ${show(at)}. If that time does not suit you, reply here.`);
    return { ok: true, id: row.a.id, from: showDay(old), to: showDay(at), customer: row.c?.name ?? "", customer_note: told };
  }
  if (name === "cancel_viewing") {
    const row = await viewingRow(Number(input.viewing_id));
    if (!row) return { error: "no upcoming viewing with that id (use list_viewings)" };
    await db.update(activities).set({ done: true, result: "cancelled" }).where(eq(activities.id, row.a.id));
    await audit("wa_admin_viewing_cancelled", "activity", row.a.id, { customer: row.c?.name ?? "", due: row.a.dueAt?.toISOString() ?? null });
    const told = input.tell_customer === false ? "customer not told (as asked)" : await tellCustomer(row,
      `نعتذر، تم إلغاء موعد معاينة العقار ${row.p?.code ?? ""} (${show(row.a.dueAt!)}). يسعدنا ترتيب موعد آخر، ما الوقت المناسب لك؟`,
      `Sorry, your viewing of ${row.p?.code ?? "the property"} (${show(row.a.dueAt!)}) was cancelled. We'd be glad to arrange another time: when suits you?`);
    return { ok: true, id: row.a.id, was: showDay(row.a.dueAt!), customer: row.c?.name ?? "", customer_note: told };
  }
  if (name === "close_times" || name === "list_closed_times" || name === "reopen_times") {
    const [row] = await db.select().from(settings).where(eq(settings.key, BLOCKS_KEY));
    const blocks = activeBlocks(row?.value);
    const listed = () => blocks.map((b, i) => `${i + 1}. ${show(new Date(b.from))} → ${show(new Date(b.to))}${b.code ? ` (only ${b.code})` : ""}${b.note ? ` (${b.note})` : ""}`);
    if (name === "list_closed_times") {
      const r = await viewingRules();
      return { normal_hours: `${r.start}:00–${r.end}:00 (Muscat, 24-hour clock)`, open_days: r.days.map((d) => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d]), closed: listed() };
    }
    if (name === "reopen_times") {
      const i = Number(input.number) - 1;
      if (!(i >= 0 && i < blocks.length)) return { error: `no closed time ${input.number}`, closed: listed() };
      const [gone] = blocks.splice(i, 1);
      await put(BLOCKS_KEY, blocks);
      await audit("wa_admin_times_reopened", "setting", null, { text: `${gone.code ? `${gone.code}: ` : ""}${show(new Date(gone.from))} → ${show(new Date(gone.to))}` });
      return { ok: true, closed: listed() };
    }
    const from = muscatMoment(String(input.from));
    const to = muscatMoment(String(input.to));
    if (!from || !to || to <= from) return { error: "from and to must be times like 2026-12-24 14:00, with to after from" };
    const code = String(input.code ?? "").trim().toUpperCase();
    const [only] = code ? await db.select({ id: properties.id, code: properties.code }).from(properties).where(sql`upper(${properties.code}) = ${code}`) : [];
    if (code && !only) return { error: `No listing with code "${code}", so nothing was closed. Find the right code with our_listings, then call this again.` };
    const block: TimeBlock = { from: from.toISOString(), to: to.toISOString(), ...(only ? { code: only.code, propertyId: only.id } : {}), ...(input.note ? { note: String(input.note).slice(0, 100) } : {}) };
    blocks.push(block);
    await put(BLOCKS_KEY, blocks);
    await audit("wa_admin_times_closed", "setting", null, { text: `${only ? `${only.code}: ` : ""}${show(from)} → ${show(to)}${block.note ? ` (${block.note})` : ""}` });
    const inside = await db.select({ a: activities, c: contacts }).from(activities).leftJoin(contacts, eq(activities.contactId, contacts.id))
      .where(and(eq(activities.type, "viewing"), eq(activities.done, false), gte(activities.dueAt, from), lt(activities.dueAt, to), only ? eq(activities.propertyId, only.id) : undefined));
    return { ok: true, closed: `${showDay(from)} → ${showDay(to)}`, closed_for: only ? `only ${only.code}; the other properties stay open` : "every property", already_booked_then: inside.map(({ a, c }) => ({ id: a.id, time: showDay(a.dueAt!), customer: c?.name ?? "" })) };
  }
  if (name === "set_viewing_hours") {
    const changes: Record<string, unknown> = {};
    if (Number.isInteger(input.start) && Number(input.start) >= 0 && Number(input.start) < 24) changes[RULE_KEYS.start] = Number(input.start);
    if (Number.isInteger(input.end) && Number(input.end) > 0 && Number(input.end) <= 24) changes[RULE_KEYS.end] = Number(input.end);
    if (Array.isArray(input.days)) changes[RULE_KEYS.days] = [...new Set(input.days.map(Number).filter((d) => d >= 0 && d <= 6))].join(",");
    if (!Object.keys(changes).length) return { error: "nothing to change" };
    const was = await viewingRules();
    for (const [k, v] of Object.entries(changes)) await put(k, v);
    const r = await viewingRules();
    await auditChange("wa_admin_viewing_hours", "setting", null, { viewingStart: was.start, viewingEnd: was.end, viewingDays: was.days.join(",") }, { viewingStart: r.start, viewingEnd: r.end, viewingDays: r.days.join(",") });
    return { ok: true, hours: `${r.start}:00–${r.end}:00`, days: r.days };
  }
  if (name === "set_agent") {
    const later = input.on === true ? null : pauseLater(input);
    if (later) {
      await put("waBotEnabled", true); await put("waBotOffFrom", later.from.toISOString()); await put("waBotOffUntil", later.until.toISOString());
      await audit("wa_admin_agent_switched", "setting", null, { before: { waBotOffFrom: s.planned ? show(s.planned.from) : "" }, after: { waBotOffFrom: show(later.from), waBotOffUntil: show(later.until) } });
      return { ok: true, on_now: true, stops_at: showDay(later.from), back_on_by_itself_at: showDay(later.until), note: "This once, not every week (a weekly stop is not possible: say so if they may want one, never offer it). It answers as usual until then." };
    }
    const back = input.on === true ? null : pauseEnd(input, ctx.said ?? "");
    await put("waBotEnabled", input.on === true);
    await put("waBotOffFrom", "");
    await put("waBotOffUntil", back ? back.toISOString() : "");
    await audit("wa_admin_agent_switched", "setting", null, { before: { waBotEnabled: s.enabled }, after: { waBotEnabled: input.on === true, ...(back ? { waBotOffUntil: show(back) } : {}) } });
    return { ok: true, on: input.on === true, ...(back ? { back_on_by_itself_at: showDay(back) } : input.on === true ? {} : { note: "Off until an admin turns it on again." }) };
  }
  if (name === "set_listing_status" || name === "set_listing_price" || name === "edit_listing" || name === "set_listing_location" || name === "matching_customers" || name === "send_listing") {
    const code = String(input.code ?? "").trim().toUpperCase();
    const [p] = await db.select().from(properties).where(sql`upper(${properties.code}) = ${code}`);
    if (!p) return { error: `No listing with code "${code}". Find the right code with our_listings, then call this again with it. Do not say it is done.` };
    if (name === "set_listing_status") {
      const status = String(input.status) as typeof p.status;
      await db.update(properties).set({ status, updatedAt: new Date() }).where(eq(properties.id, p.id));
      await matchSupply({ propertyIds: [p.id] });
      await refreshSite();
      await audit("wa_admin_listing_status", "property", p.id, { before: { status: p.status }, after: { status } });
      return { ok: true, code, was: p.status, now: status };
    }
    if (name === "set_listing_price") {
      if (ctx.said !== undefined && lowestTalk(ctx.said) && !input.change_by && !input.change_pct) return { error: "Nothing was changed: the admin said how low the price MAY go, not that the price is now that. Keep it with edit_listing lowest_rent (or lowest_sale); the price on the website stays, and customers never see the lowest one." };
      const next = listingPrice(p, input);
      if ("error" in next) return next;
      const { rentPrice, salePrice } = next;
      await db.update(properties).set({ ...(rentPrice ? { rentPrice } : {}), ...(salePrice ? { salePrice } : {}), updatedAt: new Date() }).where(eq(properties.id, p.id));
      await matchSupply({ propertyIds: [p.id] });
      await refreshSite();
      await auditChange("wa_admin_listing_price", "property", p.id, p, { rentPrice, salePrice });
      const fits = await fitting(p.id);
      return { ok: true, code, rent: rentPrice ?? p.rentPrice, sale: salePrice ?? p.salePrice, customers_now_fitting: fits.length, list: fits.slice(0, 10).map((f) => f.line) };
    }
    if (name === "set_listing_location") {
      const place = await placeSent(ctx.said ?? "", ctx.fetcher);
      if ("error" in place) {
        // The link opens the place but tells no point: customers can still open it, so it is kept as this listing's map link.
        if (!("link" in place) || !place.link) return { error: place.error };
        if (p.mapUrl === place.link) return { ok: true, already_there: true, code, map_link_now: p.mapUrl, note: "Customers get this very link already. Its pin on the website's own map needs a location pin sent here." };
        const set = { mapUrl: place.link, ...(p.showExactLocation ? { showExactLocation: false } : {}) };
        await db.update(properties).set({ ...set, updatedAt: new Date() }).where(eq(properties.id, p.id));
        await refreshSite();
        await auditChange("wa_admin_listing_location", "property", p.id, p, set);
        return { ok: true, code, map_link_now: place.link, note: "Saved: customers who ask get this map link with the listing's details. The link shows no exact point, so the pin on the website's map did not move: for that, the location pin itself (WhatsApp, attach, Location) is needed. Say both in one or two short lines." };
      }
      const [lat, lng] = place.point, from = movedMetres(p, place.point);
      if (farMove(p, place.point) && input.admin_confirmed !== true) return { error: farMove(p, place.point) };
      const now = { map_link_now: `https://www.google.com/maps?q=${lat},${lng}`, page: `${siteUrl}/${ctx.lang ?? "ar"}/properties/${encodeURIComponent(p.code)}` };
      if (from != null && from < 5 && p.showExactLocation) return { ok: true, already_there: true, code, ...now, ...(await sameSpot(p.id, [p, { lat, lng }])), note: "It is at this very place already, so nothing changed. Say that and give the map link." };
      const set = { lat, lng, showExactLocation: true, ...(p.mapUrl ? { mapUrl: "" } : {}) };
      await db.update(properties).set({ ...set, updatedAt: new Date() }).where(eq(properties.id, p.id));
      await matchSupply({ propertyIds: [p.id] });
      await refreshSite();
      await auditChange("wa_admin_listing_location", "property", p.id, p, set);
      return { ok: true, code, ...(from != null ? { moved_metres: from } : {}), ...now, ...(await sameSpot(p.id, [p, { lat, lng }])), note: "Tell the admin it is changed and give map_link_now so they can check it." };
    }
    if (name === "edit_listing") {
      const int = (v: unknown) => (Number.isInteger(v) && Number(v) >= 0 && Number(v) < 200 ? Number(v) : undefined);
      const text = listingDescription(p, input, ctx.said);
      if ("error" in text) return text;
      if (typeof input.furnished === "string" && input.furnished.trim() && furnish(input.furnished) === undefined) return { error: `Nothing was changed: furnishing is one of ${FURNISHING.join(", ")} (مؤثثة، شبه مؤثثة، غير مؤثثة). Ask which one.` };
      const details = await listingDetails(p, input, ctx.said);
      if ("error" in details) return details;
      const all = { public: typeof input.publish === "boolean" ? input.publish : undefined,
        verified: input.publish === true ? true : undefined, // the website shows only checked listings: the admin telling us to publish is that check
        bedrooms: int(input.bedrooms), bathrooms: int(input.bathrooms), floor: int(input.floor),
        sizeSqm: typeof input.size_sqm === "number" && input.size_sqm > 0 && input.size_sqm < 10_000_000 ? input.size_sqm : undefined,
        furnished: furnish(input.furnished), ...details.set, ...text };
      const set = Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined)) as Partial<typeof p>;
      if (!Object.keys(set).length && (input.add_ar || input.add_en)) return { ok: true, already_there: true, code, note: "That line is already in the description, so nothing changed now. Don't report it as a new change." };
      if (!Object.keys(set).length) return { error: `say what to change: ${Object.keys(LISTING_FIELDS).join(", ")}, publish, description, bedrooms, bathrooms, floor, size_sqm or furnished` };
      if (Object.entries(set).every(([k, v]) => (p[k as keyof typeof p] ?? "") === (v ?? ""))) return { ok: true, already_there: true, code, note: "It is like that already, so nothing was changed." };
      if (set.public && !(p.purpose === "sale" ? p.salePrice : p.rentPrice ?? p.salePrice)) return { error: "it has no price yet: set the price first, then publish it" };
      await db.update(properties).set({ ...set, updatedAt: new Date() }).where(eq(properties.id, p.id));
      await matchSupply({ propertyIds: [p.id] });
      await refreshSite();
      const before = Object.fromEntries(Object.keys(set).map((k) => [k, p[k as keyof typeof p]]));
      const named = async (id: unknown) => (id ? (await db.select().from(areas).where(eq(areas.id, Number(id))))[0]?.nameAr : null) ?? "none";
      if ("areaId" in set) before.areaId = await named(p.areaId);
      await auditChange("wa_admin_listing_edited", "property", p.id, p, set, null, { undo: { listing: p.id, was: Object.fromEntries(Object.keys(set).map((k) => [k, p[k as keyof typeof p]])), now: set } });
      const shown = (set.public ?? p.public) && (set.verified ?? p.verified);
      return { ok: true, code, changed: Object.keys(set), was: Object.fromEntries(Object.entries(before).filter(([k]) => !/^description/.test(k))), now: { ...Object.fromEntries(Object.entries(set).filter(([k]) => !/^description/.test(k))), ...("areaId" in set ? { areaId: await named(set.areaId) } : {}) }, ...(details.notes.length ? { tell_the_admin: details.notes } : {}), ...(set.descriptionAr || set.descriptionEn ? { description_now: htmlToText(set.descriptionAr ?? set.descriptionEn ?? "").slice(0, 1500) } : {}), on_the_website: shown && p.status === "available", ...(shown ? { link: `${siteUrl}/ar/properties/${encodeURIComponent(p.code)}` } : { note: "customers do not see this listing" }) };
    }
    const fits = await fitting(p.id);
    if (name === "matching_customers") {
      return { code, customers: fits.map((f) => f.line), note: fits.length ? "Show this list and ask the admin to reply yes to send." : "nobody waiting fits this listing" };
    }
    if (input.admin_confirmed !== true) return { error: "ask the admin to confirm the list first" };
    if (!(p.public && p.status === "available")) return { error: "the listing is not public and available, so it cannot be sent" };
    let sent = 0;
    for (const f of fits) {
      const now = new Date();
      await db.update(matches).set({ status: "sent", decidedAt: now, sentAt: now, updatedAt: now }).where(eq(matches.id, f.m.id));
      await db.insert(activities).values({ requestId: f.r.id, contactId: f.r.contactId, type: "system", body: `match_sent:${f.m.id}` });
      const r = await sendMessage({ key: `match:${f.m.id}`, template: "match_sent", contactId: f.r.contactId, requestId: f.r.id, purpose: "match_alerts",
        vars: { number: f.r.number, property: `${p.kind} ${p.code}`, price: f.m.price ? `${f.m.price} OMR` : "", link: `${siteUrl}/ar/properties/${p.code}`, portal: portalLink(f.r.contactId) } })
        .catch(() => null);
      if (r) sent++;
    }
    await audit("wa_admin_listing_sent", "property", p.id, { customers: fits.length });
    return { ok: true, code, sent_to: sent, of: fits.length, note: "customers who did not agree to property alerts are skipped by the system" };
  }
  if (name === "create_listing") {
    const kind = listingType(String(input.kind ?? "")) ?? String(input.kind ?? "").trim().slice(0, 40);
    const purpose = input.purpose === "sale" ? "sale" : "rent";
    const names = await listingDetails({} as typeof properties.$inferSelect, { name_ar: input.name_ar, name_en: input.name_en }, ctx.said);
    if ("error" in names) return names;
    const price = typeof input.price === "number" && input.price > 0 && input.price < 100_000_000 ? Math.round(input.price * 1000) / 1000 : null;
    if (!kind || !price) return { error: "kind and price are needed" };
    const areaId = input.area ? (await areaInList(String(input.area)))?.id ?? null : null;
    const int = (v: unknown) => (Number.isInteger(v) && Number(v) >= 0 && Number(v) < 100 ? Number(v) : null);
    const [created] = await db.insert(properties).values({ code: sql`'AQ-' || lpad(nextval('property_code_seq')::text, 5, '0')`, kind, purpose, ...names.set,
      ...(purpose === "rent" ? { rentPrice: price } : { salePrice: price }), areaId, bedrooms: int(input.bedrooms), bathrooms: int(input.bathrooms),
      sizeSqm: typeof input.size_sqm === "number" && input.size_sqm > 0 ? input.size_sqm : null, furnished: furnish(input.furnished) ?? null,
      descriptionAr: textToHtml(String(input.description_ar ?? "").slice(0, 4000)), descriptionEn: textToHtml(String(input.description_en ?? "").slice(0, 4000)),
      title: `${kind}${input.area ? ` in ${String(input.area).slice(0, 60)}` : ""}`, status: "available", public: false }).returning();
    const { photos, storage } = await attachPhotos(ctx, created.id);
    await audit("wa_admin_listing_created", "property", created.id, { photos, after: { kind, purpose, ...(purpose === "rent" ? { rentPrice: price } : { salePrice: price }) } });
    return { ok: true, code: created.code, draft: true, photos, area_found: !!areaId, ...(input.area && !areaId ? { area_note: notInList(String(input.area)).replace("nothing was changed", "the draft has no area yet") } : {}), ...(storage ? {} : { photo_note: "photo storage is not set up, so no photos were saved" }),
      next: `Not on the website yet. Tell the admin they can write "publish ${created.code}" (انشر ${created.code}) here, or check it first: ${siteUrl}/admin/properties/${created.id}` };
  }
  if (name === "add_photos") {
    const [p] = await db.select().from(properties).where(sql`upper(${properties.code}) = upper(${String(input.code ?? "").trim()})`);
    if (!p) return { error: "no listing with this code; use our_listings to find it" };
    const old = (await photosNow(p)).rows, { photos, storage, had } = await attachPhotos(ctx, p.id);
    if (!photos) return { error: storage ? "No new photos from this admin in the last hour, so nothing was added. Ask them to send the photos here first, then say which listing they are for." : "photo storage is not set up, so no photos were saved" };
    await refreshSite();
    await audit("wa_admin_photos_added", "property", p.id, { photos, before: { photos: had }, after: { photos: had + photos }, undo: { photos: p.id, cover: p.coverImage, rows: old, now: (await photosNow({ id: p.id, coverImage: p.coverImage ?? (await photosNow(p)).urls[0] ?? null })).urls } });
    return { ok: true, code: p.code, added: photos, photos_now: had + photos, on_website: p.public, link: `${siteUrl}/${ctx.lang ?? "ar"}/properties/${encodeURIComponent(p.code)}`,
      note: "Say how many were added and how many it has now. Photos that arrive after this message are added when the admin asks again. Photos can be moved, replaced, labelled or removed with edit_photos." };
  }
  if (name === "edit_photos") {
    const [p] = await db.select().from(properties).where(sql`upper(${properties.code}) = upper(${String(input.code ?? "").trim()})`);
    if (!p) return { error: "no listing with this code; use our_listings to find it" };
    const { urls } = await photosNow(p), link = `${siteUrl}/${ctx.lang ?? "ar"}/properties/${encodeURIComponent(p.code)}`, action = String(input.action ?? "");
    if (!urls.length) return { error: `${p.code} has no photos, so nothing was changed. New ones: the admin sends them here, then add_photos.` };
    const everyOne = input.all === true && /(?<![\p{L}])(كل|جميع|كلها|كلهم)(?![\p{L}])|\b(all|every)\b/iu.test(ctx.said ?? "all"), many = Array.isArray(input.numbers) ? input.numbers.map(Number) : [];
    if (!everyOne && !photoNamed(ctx.said ?? "") && urls.length > 1) return { error: `Nothing was changed: the admin did not say which photo. ${p.code} has ${urls.length}, numbered as on its page (1 is the cover): ${link} . Ask which number.` };
    const at = (n: number) => (n === -1 ? urls.length : n), wanted = everyOne ? urls.map((_, i) => i + 1) : (many.length ? many : [Number(input.number ?? (urls.length === 1 ? 1 : NaN))]).map(at);
    const wrong = wanted.find((n) => !urls[n - 1]);
    if (wrong !== undefined) return { error: `Nothing was changed: ${p.code} has ${urls.length} photos, there is no number ${wrong}.` };
    const n = wanted[0], url = urls[n - 1];
    if (action === "cover" || action === "move") {
      const to = action === "cover" ? 1 : at(Number(input.to));
      if (!(to >= 1 && to <= urls.length)) return { error: `Nothing was changed: say its new place, from 1 (the cover) to ${urls.length}.` };
      if (to === n) return { already_there: true, note: `This photo is ${to === 1 ? "the cover" : `number ${to}`} already; nothing was changed.` };
      const next = urls.filter((u) => u !== url);
      next.splice(to - 1, 0, url);
      await savePhotos(p, next, action === "cover" ? "wa_admin_photo_cover" : "wa_admin_photos_edited", { before: { place: n }, after: { place: to } });
      return { ok: true, code: p.code, ...(to === 1 ? { cover_is_now: `the photo that was number ${n}` } : { moved: `number ${n} is now number ${to}` }), note: `Say in your reply that it is photo number ${to} on the page now; the ones it passed moved by one.`, link };
    }
    if (action === "label") {
      const c: { ar?: string; en?: string } = {};
      for (const l of ["ar", "en"] as const) if (typeof input[`label_${l}`] === "string" && String(input[`label_${l}`]).trim()) c[l] = String(input[`label_${l}`]).trim().replace(/^-$/, "").slice(0, 80);
      if (!Object.keys(c).length) return { error: "Nothing was changed: ask what should be written on it." };
      if (c.ar && notTheirs({ key: "label", type: "text", names: "" }, c.ar, ctx.said)) return { error: "Nothing was changed: use the admin's own words for the label (the English one may be a translation)." };
      await savePhotos(p, urls, "wa_admin_photos_edited", { before: {}, after: { label: `${n}: ${c.ar ?? c.en ?? ""}` } }, { [url]: c });
      return { ok: true, code: p.code, number: n, label_now: c.ar ?? c.en, link };
    }
    if (action === "replace") {
      // The new photos come from this chat; they take the places of the old ones.
      const got = await attachPhotos(ctx, p.id);
      if (!got.photos) return { error: got.storage ? "Nothing was changed: no new photo from this admin in the last hour. Ask them to send it here, then say which one it takes the place of." : "photo storage is not set up, so nothing was changed" };
      const [again] = await db.select().from(properties).where(eq(properties.id, p.id)), fresh = (await photosNow(again)).urls.filter((u) => !urls.includes(u));
      const next = everyOne ? fresh : urls.flatMap((u, i) => (i === n - 1 ? fresh : wanted.includes(i + 1) ? [] : [u]));
      await savePhotos(p, next, "wa_admin_photos_edited", { before: { photos: urls.length }, after: { photos: next.length } });
      return { ok: true, code: p.code, replaced: everyOne ? "all photos" : `number ${wanted.join(", ")}`, new_photos: fresh.length, photos_now: next.length, link };
    }
    if (action !== "remove") return { error: "Nothing was changed: say remove, cover, move, replace or label." };
    // (The files themselves stay in the storage, and their addresses in the log, so a photo removed by mistake can be put back.)
    const left = urls.filter((_, i) => !wanted.includes(i + 1));
    await savePhotos(p, left, "wa_admin_photo_removed", { before: { photos: urls.length }, after: { photos: left.length } });
    return { ok: true, code: p.code, removed_number: wanted.join(", "), photos_now: left.length, link, note: "Say which one was removed and how many are left; the others moved up." };
  }
  if (name === "our_listings") {
    const rows = await db.select({ p: properties, a: areas }).from(properties).leftJoin(areas, eq(properties.areaId, areas.id))
      .where(input.include_unpublished === true || String(input.code ?? "").trim() ? undefined : and(eq(properties.public, true), eq(properties.status, "available"))).orderBy(desc(properties.id)).limit(200);
    const kind = kindKey(input.kind);
    const area = input.area ? String(input.area).toLowerCase() : "";
    const code = String(input.code ?? "").trim().toUpperCase();
    const list = rows.filter(({ p, a }) => (!code || p.code.toUpperCase() === code) && (input.purpose === "rent" ? p.purpose !== "sale" : input.purpose === "sale" ? p.purpose !== "rent" : true)
      && (!kind || kindMatches(p.kind, kind)) && (!area || `${a?.nameEn ?? ""} ${a?.nameAr ?? ""} ${p.titleAr} ${p.titleEn} ${p.title}`.toLowerCase().includes(area)));
    const views = await db.select({ id: propertyViews.propertyId, all: sql<number>`sum(${propertyViews.count})::int`, month: sql<number>`coalesce(sum(${propertyViews.count}) filter (where ${propertyViews.day} >= ${muscatDay(new Date(Date.now() - 30 * 86_400_000))}), 0)::int` }).from(propertyViews).groupBy(propertyViews.propertyId);
    const seen = (id: number) => { const v = views.find((x) => x.id === id); return { website_views: v?.all ?? 0, views_last_30_days: v?.month ?? 0 }; };
    const pics = await db.select({ id: images.ownerId, n: sql<number>`count(*)::int` }).from(images).where(eq(images.ownerType, "property")).groupBy(images.ownerId);
    // (A few listings: with their own text, where the rent a villa for sale brings in, the plot or the year stand.)
    const rules = await viewingRules();
    const about = (p: typeof properties.$inferSelect) => (list.length <= 3 ? { about: htmlToText(p.descriptionAr || p.descriptionEn || "").slice(0, 1500), internal_title: p.title, bathrooms: p.bathrooms, floor: p.floor, furnished: p.furnished, video_links: linkList(p.mediaLinks), photo_links: linkList(p.photoLinks), viewings: viewingSay(p, rules, ctx.lang ?? "ar"), contract: termsShown(p, ctx.lang ?? "ar"), google_maps_link: mapLink(p) ?? "none yet", what_a_customer_gets: fullMessage(p, { area: list.find((x) => x.p.id === p.id)?.a, photos: pics.find((x) => x.id === p.id)?.n ?? 0 }, rules, ctx.lang ?? "ar"), price_negotiable: p.negotiable ?? "not chosen yet (customers who ask for less go to the team)", viewing_breaks: p.viewingBreaks || "none", internal_note: p.internalNote || undefined, exact_place_shown: p.showExactLocation, unit_number: p.unitNumber } : {});
    const sum = (k: "rentPrice" | "salePrice") => Math.round(list.reduce((t, { p }) => t + (Number(p[k]) || 0), 0) * 1000) / 1000;
    return { count: list.length, ...(list.length > 1 ? { all_rents_together_a_month: sum("rentPrice"), all_sale_prices_together: sum("salePrice") } : {}), ...(list.length > 3 ? { note: "Details such as plot size, what the rent includes or the income of a rented villa are in a listing's own text: ask again with its code to read it." } : {}), listings: list.slice(0, 40).map(({ p, a }) => ({ ...about(p), photos: pics.find((x) => x.id === p.id)?.n ?? 0, ...seen(p.id), code: p.code, ...(p.titleAr || p.titleEn ? { name: (ctx.lang === "en" ? p.titleEn || p.titleAr : p.titleAr || p.titleEn) } : {}), type: p.kind, area: (ctx.lang === "en" ? a?.nameEn ?? a?.nameAr : a?.nameAr ?? a?.nameEn) ?? "", purpose: p.purpose,
      rent: p.rentPrice ? Number(p.rentPrice) : null, sale: p.salePrice ? Number(p.salePrice) : null, ...(p.lowestRent ? { lowest_rent_internal: Number(p.lowestRent) } : {}), ...(p.lowestSale ? { lowest_sale_internal: Number(p.lowestSale) } : {}), bedrooms: p.bedrooms, sizeSqm: p.sizeSqm, status: p.status, public: p.public,
      link: `${siteUrl}/${ctx.lang ?? "ar"}/properties/${encodeURIComponent(p.code)}` })), ...(list.length > 40 ? { more: list.length - 40 } : {}) };
  }
  if (name === "owner_report") {
    const [p] = await db.select().from(properties).where(sql`upper(${properties.code}) = ${String(input.code ?? "").trim().toUpperCase()}`);
    const r = p ? await ownerReport(p.id, String(input.month ?? "").trim() || undefined) : null;
    return r ? { report: reportText(r, ctx.lang ?? "ar"), note: "Give the report exactly as written, nothing left out or added. You can't send it to the owner yourself: the admin forwards it, or presses 'send to the owner' on the property's page in the CRM." } : { error: p ? "month is YYYY-MM" : "no listing with that code: find it with our_listings" };
  }
  if (name === "numbers") {
    const days = input.period === "month" ? 30 : input.period === "week" ? 7 : 0;
    const today = new Date(Date.parse(`${muscatDay(new Date())}T00:00:00Z`) - OFFSET);
    // "This month" is since the 1st.
    const from = input.period === "month" ? new Date(Date.parse(`${muscatDay(new Date()).slice(0, 7)}-01T00:00:00Z`) - OFFSET) : new Date(today.getTime() - days * 86_400_000);
    const n = sql<number>`count(*)::int`;
    const admins = (await adminPhones()).map((a) => `+${a.phone}`);   // the admins' own chats are no customers
    const [[reqs], [rentReqs], [viewings], [chats], [waiting], [listings]] = await Promise.all([
      db.select({ n }).from(requests).where(gte(requests.createdAt, from)),
      db.select({ n }).from(requests).where(and(gte(requests.createdAt, from), eq(requests.subtype, "Rent"))),
      db.select({ n }).from(activities).where(and(eq(activities.type, "viewing"), gte(activities.dueAt, from), lt(activities.dueAt, new Date(today.getTime() + 86_400_000)))),
      db.select({ n: sql<number>`count(distinct ${waMessages.contactId})::int` }).from(waMessages).innerJoin(contacts, eq(contacts.id, waMessages.contactId))
        .where(and(eq(waMessages.direction, "in"), gte(waMessages.createdAt, from), sql`${contacts.phone} not like '+96800%'`, admins.length ? notInArray(contacts.phone, admins) : undefined)),
      db.select({ n }).from(agentQuestions).where(eq(agentQuestions.status, "open")),
      db.select({ n }).from(properties).where(and(eq(properties.public, true), eq(properties.status, "available"))),
    ]);
    const [usedToday] = await db.select().from(chatUsage).where(and(eq(chatUsage.day, muscatDay(new Date())), eq(chatUsage.key, "wa_bot")));
    return { period: input.period, since: muscatDay(from), new_requests: reqs.n, rent_requests: rentReqs.n, buy_or_other_requests: reqs.n - rentReqs.n,
      viewings: viewings.n, ...(days ? {} : { agent_replies_today: usedToday?.count ?? 0, agent_replies_left_today: Math.max(0, s.dailyCap - (usedToday?.count ?? 0)), agent_reply_limit_a_day: s.dailyCap }), whatsapp_customers: chats.n, questions_waiting: waiting.n, listings_available_now: listings.n,
      note: "These are totals for everything together, not for one area or type. For one area or type use customer_requests (people looking) or our_listings (what we have)." };
  }
  if (name === "company_money") {
    const day = muscatDay(new Date()), [y, m] = day.split("-").map(Number);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const [from, to] = input.period === "today" ? [day, day] : input.period === "last_month" ? [iso(new Date(Date.UTC(y, m - 2, 1))), iso(new Date(Date.UTC(y, m - 1, 0)))]
      : input.period === "this_year" ? [`${y}-01-01`, day] : [`${day.slice(0, 7)}-01`, day];
    const f = await financeSummary(from, to), r = (x: number) => Math.round(x * 1000) / 1000;
    return { from, to, income_received: r(f.income), spent: r(f.spent), profit: r(f.profit), customers_still_owe_us_in_total: r(f.receivable), currency: "OMR",
      note: "From the payments and expenses entered in the CRM (Finance page); what nobody entered is not in it. VAT and clients' advertising money are not counted as income." };
  }
  if (name === "customer_requests") {
    const areaRows = await db.select({ id: areas.id, nameEn: areas.nameEn, nameAr: areas.nameAr }).from(areas);
    const areaId = input.area ? await areaForText(String(input.area), areaRows, guessArea) : null;
    if (input.area && !areaId) return { error: "area not recognised: ask the admin which area" };
    const kind = kindKey(input.kind);
    const rows = (await db.select({ r: requests, c: contacts }).from(requests).innerJoin(contacts, eq(requests.contactId, contacts.id))
      .where(and(eq(requests.kind, "search"), inArray(requests.status, [...OPEN_STATUSES]))).orderBy(desc(requests.id)).limit(500))
      .filter(({ r }) => (input.purpose === "rent" ? r.subtype === "Rent" : input.purpose === "sale" ? r.subtype !== "Rent" : true) && (!kind || kindMatches(r.propertyType ?? "", kind)));
    const place = (r: typeof requests.$inferSelect) => r.areaIds.map((id) => areaRows.find((a) => a.id === id)?.nameAr).filter(Boolean).join("، ") || "any area";
    const here = areaId ? rows.filter(({ r }) => r.areaIds.includes(areaId)) : rows;
    return { looking: here.length, requests: here.slice(0, 15).map(({ r, c }) => ({ number: r.number, customer: c.name, wants: `${r.propertyType ?? "any type"} (${r.subtype ?? ""})`, area: place(r), budget_max: r.budgetMax, bedrooms_from: r.bedroomsMin })),
      ...(areaId ? { also_open_to_any_area: rows.filter(({ r }) => !r.areaIds.length).length } : {}), note: "Only registered requests that are still open; people who only chatted are not counted." };
  }
  if (name === "customer_chats" && Array.isArray(input.about) && input.about.some((w) => String(w).trim().length > 2)) return chatsAbout(input.about.map(String), String(input.customer ?? "").trim());
  if (name === "customer_chats") {
    const who = String(input.customer ?? "").trim(), digits = who.replace(/\D/g, ""), many = Math.min(5, Math.max(1, Number(input.chats) || (who ? 3 : input.today_only === true ? 5 : 1)));
    const today = input.today_only === true ? new Date(Date.parse(`${muscatDay(new Date())}T00:00:00Z`) - OFFSET) : null;
    const admins = (await adminPhones()).map((a) => `+${a.phone}`);
    const found = await db.select({ id: contacts.id, name: contacts.name, phone: contacts.phone, at: sql<number>`max(${waMessages.id})` }).from(waMessages).innerJoin(contacts, eq(contacts.id, waMessages.contactId))
      .where(and(eq(waMessages.direction, "in"), today ? gte(waMessages.createdAt, today) : undefined, admins.length ? notInArray(contacts.phone, admins) : undefined, sql`${contacts.phone} not like '+96800%'`,
        who ? or(ilike(contacts.name, `%${who.replace(/[%_\\]/g, "")}%`), digits.length >= 4 ? like(contacts.phone, `%${digits}%`) : undefined) : undefined))
      .groupBy(contacts.id).orderBy(desc(sql`max(${waMessages.id})`)).limit(many * 2);
    // (One person saved twice under the same number is one customer.)
    const last = found.filter((c, k) => found.findIndex((x) => x.phone === c.phone) === k).slice(0, many);
    const idsOf = (phone: string | null) => found.filter((x) => x.phone === phone).map((x) => x.id);
    const chats = await Promise.all(last.map(async (c) => ({ customer: c.name, phone: c.phone, messages: (await db.select().from(waMessages).where(and(inArray(waMessages.contactId, idsOf(c.phone)), notInArray(waMessages.status, ["draft", "discarded"])))
      .orderBy(desc(waMessages.id)).limit(40)).reverse().map((m) => ({ time: showDay(m.createdAt), from: m.direction === "in" ? "customer" : m.bot ? "agent" : "colleague", text: m.body.slice(0, 500), ...(m.direction === "out" && m.media.length ? { photos_sent: m.media.length } : {}), ...(m.status === "failed" ? { not_delivered: true } : {}) }))
      // (Each photo is a message of its own: counted on the reply they went with, so "why did you send photos?" sees them.)
      .reduce<{ time: string; from: string; text: string; photos_sent?: number; not_delivered?: boolean }[]>((all, m) => { const prev = all.at(-1); if (!m.text.trim() && m.photos_sent && prev && prev.from === m.from) prev.photos_sent = (prev.photos_sent ?? 0) + m.photos_sent; else all.push(m); return all; }, []).slice(many > 2 ? -4 : -8) })));
    // "احمد" is saved as "~Ahmed": the names of the latest chats, so the right one can be asked for again.
    if (who && !chats.length && digits.length < 4) {
      const names = await db.select({ name: contacts.name, phone: contacts.phone, at: sql<number>`max(${waMessages.id})` }).from(waMessages).innerJoin(contacts, eq(contacts.id, waMessages.contactId))
        .where(and(eq(waMessages.direction, "in"), admins.length ? notInArray(contacts.phone, admins) : undefined, sql`${contacts.phone} not like '+96800%'`)).groupBy(contacts.id).orderBy(desc(sql`max(${waMessages.id})`)).limit(25);
      return { chats: [], latest_customers: names.map((x) => ({ customer: x.name, phone: x.phone })), note: "No customer saved under exactly that name. If one of latest_customers is the same name in other letters (احمد = Ahmed), call customer_chats again with that name as written there; otherwise say it was not found." };
    }
    const asks = last.length ? await db.select({ c: agentQuestions.contactId, id: agentQuestions.id, question: agentQuestions.question, status: agentQuestions.status }).from(agentQuestions)
      .where(inArray(agentQuestions.contactId, found.map((c) => c.id))).orderBy(desc(agentQuestions.id)).limit(20) : [];
    const questions = asks.map((q) => ({ id: q.id, customer: found.find((c) => c.id === q.c)?.name, question: q.question.slice(0, 160), state: q.status === "open" ? "waiting for the admin" : "already answered" }));
    // What is really on file for them: an old reply may say "I registered your request" when nothing was.
    const filed = last.length ? await db.select().from(requests).where(inArray(requests.contactId, found.map((c) => c.id))).orderBy(desc(requests.id)).limit(20) : [];
    const registered = filed.map((r) => ({ customer: found.find((c) => c.id === r.contactId)?.name, number: r.number, kind: r.kind, wants: [r.propertyType, r.subtype].filter(Boolean).join(" ") || null, status: r.status }));
    const [openAll] = await db.select({ n: sql<number>`count(*)::int` }).from(agentQuestions).where(eq(agentQuestions.status, "open"));
    // (الخوض is Al Khoudh, الخوير is Al Khuwair: told in the other language, a place keeps its own name.)
    const said = chats.flatMap((c) => c.messages.map((m) => m.text)).join("\n").toLowerCase();
    const places = (await db.select({ ar: areas.nameAr, en: areas.nameEn }).from(areas)).filter((a) => a.ar && a.en && (said.includes(a.ar) || said.includes(a.en.toLowerCase()))).slice(0, 12).map((a) => `${a.ar} = ${a.en}`);
    return { customers: chats.length, ...(places.length ? { place_names: places } : {}), ...(chats.length ? { registered_requests: registered.length ? registered : "none of these customers has a registered request" } : {}), questions_waiting_in_all: openAll.n, chats, ...(questions.length ? { questions, none_waiting: !questions.some((q) => q.state !== "already answered") } : {}), note: chats.length ? `One entry per customer, ${chats.length} in all${who || chats.length >= many ? "" : " (no more customers have written): say so if they asked for more, never list the same customer twice"}. A question waits only where its state says 'waiting for the admin'; one 'already answered' is told as answered, never as waiting; and a request is registered only if it is in registered_requests: when an old reply promised one that is not there, say that it was promised but is not registered. Say what was asked and what was answered, in a few lines, exactly as written here. 'agent' is our WhatsApp assistant and 'colleague' a person of the team: never tell the admin "you answered".` : who ? "No customer chat with that name or number." : "No customer has written yet." };
  }
  if (name === "recent_changes") {
    const today = Date.parse(`${muscatDay(new Date())}T00:00:00Z`) - OFFSET, days = input.period === "month" ? 30 : input.period === "week" ? 7 : 0;
    const { rows, next } = await changeLog({ from: new Date(today - days * 86_400_000), limit: 60 }, "ar");
    const byPeople = rows.filter((r) => r.via === "admin" || r.via === "whatsapp");
    return { count: byPeople.length, order: "oldest first: the last line about an item is how it stands now", changes: byPeople.slice(0, 15).reverse().map((r) => ({ when: showDay(r.at), who: r.who, how: r.via === "whatsapp" ? "WhatsApp" : "admin website", what: r.label, item: r.item, ...(r.lines.length ? { from_to: r.lines.slice(0, 4).map((l) => `${l.field}: ${l.from} → ${l.to}`) } : {}) })),
      ...(byPeople.length > 15 || next ? { more: "older ones are on the page" } : {}), page: `${siteUrl}/admin/log`, note: byPeople.length ? "Say who changed what, from what to what. The log also holds listings added, edited or removed: if one asked about is not here, it was added before this period; say that, never that the log does not record it." : "Nobody changed anything in this period." };
  }
  if (name === "market_prices") {
    const areaRows = await db.select({ id: areas.id, nameEn: areas.nameEn, nameAr: areas.nameAr, wilayatId: areas.wilayatId }).from(areas);
    const areaId = await areaForText(String(input.area ?? ""), areaRows, guessArea);
    if (!areaId) return { error: "area not recognised" };
    // "Bawshar" is a whole wilayat (with Al Bayda, Al Ghubrah, Al Qurum…): every area in it counts.
    const [one] = await db.select().from(areas).where(eq(areas.id, areaId)), [w] = one?.wilayatId ? await db.select().from(wilayats).where(eq(wilayats.id, one.wilayatId)) : [];
    const areaIds = w && (w.nameEn === one.nameEn || w.nameAr === one.nameAr) ? areaRows.filter((x) => x.wilayatId === w.id).map((x) => x.id) : [areaId];
    const purpose = input.purpose === "sale" ? "sale" : "rent";
    const kind = kindKey(input.kind) || null;
    const beds = Number.isInteger(input.bedrooms) ? Number(input.bedrooms) : null;
    const outside = (await db.select().from(marketListings).where(and(inArray(marketListings.areaId, areaIds), eq(marketListings.purpose, purpose),
      gte(marketListings.lastSeenAt, new Date(Date.now() - 30 * 86_400_000)))))
      .filter((l) => (!kind || kindMatches(`${l.kind ?? ""} ${l.title ?? ""}`, kind)) && (beds === null || l.bedrooms === beds)).map((l) => ({ price: Number(l.price), size: Number(l.sizeSqm) })).filter((x) => x.price > 0);
    const ours = (await db.select().from(properties).where(and(inArray(properties.areaId, areaIds), eq(properties.status, "available"), eq(properties.public, true))))
      .filter((p) => (purpose === "rent" ? p.purpose !== "sale" : p.purpose !== "rent") && (!kind || kindMatches(p.kind, kind)) && (beds === null || p.bedrooms === beds))
      .map((p) => ({ code: p.code, area: areaRows.find((x) => x.id === p.areaId)?.nameEn, price: Number(purpose === "rent" ? p.rentPrice : p.salePrice), size: Number(p.sizeSqm) })).filter((x) => x.price > 0);
    // Price for each square metre, where the size is known.
    const metre = (xs: { price: number; size: number }[]) => { const m = xs.filter((x) => x.size > 0).map((x) => Math.round((x.price / x.size) * 100) / 100).sort((a, b) => a - b); return m.length ? { price_per_m2: m.length === 1 ? m[0] : `${m[0]} to ${m.at(-1)}`, sizes_known_for: m.length } : { price_per_m2: "sizes not known" }; };
    const sum = (rows: { price: number; size: number }[]) => { const xs = rows.map((x) => x.price); return xs.length ? { ...metre(rows), count: xs.length, lowest: Math.min(...xs), average: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), highest: Math.max(...xs) } : { count: 0 }; };
    const [a] = await db.select().from(areas).where(eq(areas.id, areaId));
    return { area: a?.nameEn, ...(areaIds.length > 1 ? { covers: `all of ${a?.nameEn}: ${areaRows.filter((x) => areaIds.includes(x.id)).map((x) => x.nameEn).join(", ")}` } : {}), purpose, other_sites: sum(outside), ours: sum(ours), ...(ours.length ? { our_listings: ours.slice(0, 8).map((x) => ({ ...x, ...metre([x]), size: x.size || undefined })) } : {}), note: "OMR; rent per month. Other sites' ads are not verified." };
  }
  if (name === "saved_answers") {
    const all = await savedAnswers(true), code = String(input.code ?? "").trim().toUpperCase();
    const list = all.filter((a) => !code || a.scope === "all" || a.propertyCode?.toUpperCase() === code);
    return { count: list.length, answers: list.slice(0, 60).map((a) => ({ id: a.id, for: a.propertyCode ?? "all properties", question: a.question, answer: a.answer, ...(a.otherPrice ? { not_used: `gives ${a.otherPrice}, not the listing's price: customers are never told it` } : {}) })), ...(list.length ? {} : { note: "nothing kept yet" }) };
  }
  if (name === "save_answer") {
    const question = String(input.question ?? "").trim().slice(0, 300), answer = fullAnswer(String(input.answer ?? ""), null).slice(0, 2000), code = String(input.code ?? "").trim().toUpperCase();
    if (!question || !answer) return { error: "Give the question and the admin's answer." };
    const everyone = code === "ALL";
    const [p] = everyone ? [] : await db.select({ code: properties.code }).from(properties).where(sql`upper(${properties.code}) = ${code}`);
    if (!everyone && !p) return { error: "No listing with that code. Find it with our_listings, or ask the admin which property it is about." };
    const clash = await priceClash(p?.code, answer);
    if (clash?.lower) {
      await keepLowest(clash);
      return { ok: true, code: clash.code, kept_as_lowest_price: clash.said, customers_are_told: clash.listed, note: `Not kept as an answer for customers: ${clash.said} OMR is now the listing's lowest price, internal, seen only in the CRM and by the admins here. Customers hear ${clash.listed}. Say that in one or two short lines, and that the price on the website changes only if they ask for it.` };
    }
    if (clash) return { error: `Not saved: the price of ${p!.code} is ${clash.listed} OMR in the CRM, and customers are only told that one. Tell the admin so, and ask if the listing's price should be changed to ${clash.said} OMR (set_listing_price after their yes).` };
    const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const kept = (await savedAnswers(true)).filter((a) => (everyone ? a.scope === "all" : a.propertyCode === p.code));
    // Two answers to one question, an old and a new one, would leave the agent to pick: it is said which one goes.
    if (kept.length && !Array.isArray(input.replaces) && !kept.some((a) => flat(a.question) === flat(question))) {
      return { error: "Not saved yet. These are kept already; if one of them answers the same question, call save_answer again with its id in replaces, otherwise with replaces: [].", kept: kept.slice(0, 40).map((a) => ({ id: a.id, question: a.question, answer: a.answer })) };
    }
    const gone = (Array.isArray(input.replaces) ? input.replaces : []).map(Number);
    const before = kept.filter((a) => flat(a.question) === flat(question) || gone.includes(a.id));
    const row = await keepAnswer({ scope: everyone ? "all" : "property", propertyCode: p?.code ?? null, question, answer, replaces: before.map((a) => a.id) });
    return { ok: true, id: row.id, for: p?.code ?? "all properties", question, saved_exactly: answer, note: "Kept in the back end only; customers get it when they ask. It is not on the website." };
  }
  if (name === "website_contact") {
    const c = await siteContact();
    return Object.fromEntries(Object.keys(CONTACT_KEYS).map((k) => [k, c[k as keyof typeof c] || "not shown"]));
  }
  if (name === "set_website_contact") {
    const field = String(input.field ?? ""), key = CONTACT_KEYS[field], raw = latinDigits(String(input.value ?? "")).trim();
    const value = key && contactValue(field, raw);
    if (!key) return { error: "Only phone, whatsapp, email, instagram, facebook or threads." };
    if (value === null || value === undefined) return { error: raw ? `Not changed: that is not a complete ${field}. Ask the admin to write it in full (a phone with its 8 digits, a link starting with https://).` : "Not changed: the WhatsApp number can't be taken off, the site's main button needs one. It can be changed to another number." };
    const rows = [{ key, value }], had = await settingsNow(rows);
    await db.insert(settings).values(rows).onConflictDoUpdate({ target: settings.key, set: { value: sql`excluded.value` } });
    await auditChange("wa_admin_contact_changed", "settings", null, had.before, had.after, null, { undo: { kind: "settings", id: "settings", was: { [key]: had.before[key] ?? null }, now: { [key]: value } } });
    await refreshSite();
    return { ok: true, field, now: value === "-" ? "not shown on the website" : value, was: had.before[key] || "not set" };
  }
  if (name === "forget_answer") {
    const gone = await forgetAnswer(Number(input.answer_id));
    return gone ? { ok: true, removed: `${gone.question} ← ${gone.answer}` } : { error: "No kept answer with that id (see saved_answers)." };
  }
  if (name === "answer_question") {
    // (Two questions of one customer, one answer: they get it once.)
    const [mine] = await db.select().from(agentQuestions).where(eq(agentQuestions.id, Number(input.question_id)));
    const flat = (t: string | null) => (t ?? "").replace(/[^\p{L}\p{N}]/gu, ""), [same] = mine ? (await db.select().from(agentQuestions).where(and(eq(agentQuestions.contactId, mine.contactId), eq(agentQuestions.status, "sent"), gte(agentQuestions.answeredAt, new Date(Date.now() - 10 * 60_000))))).filter((x) => x.id !== mine.id && flat(x.answer) === flat(String(input.answer ?? ""))) : [];
    if (same) {
      await db.update(agentQuestions).set({ status: "sent", answer: same.answer, replyText: same.replyText, answeredContactId: ctx.contactId ?? null, answeredAt: new Date() }).where(eq(agentQuestions.id, mine.id));
      return { ok: true, text: same.replyText, note: "The same customer asked this twice: they got this answer once, and both questions are closed." };
    }
    const sent = await relayAnswer(Number(input.question_id), String(input.answer ?? ""), null, ctx.contactId ? { fromContact: ctx.contactId } : {});
    if (!sent.ok && sent.reason === "already") return { error: `Not sent: ${("who" in sent && sent.who) || "someone"} already answered this question and the customer got it. Tell the admin who answered and what.`, their_answer: "question" in sent ? sent.question?.answer : null };
    if (!sent.ok && sent.reason === "unclear") return { error: "Not sent: those words do not answer the customer's question. Ask the admin what the answer is; never write one yourself.", question: "question" in sent ? sent.question?.question : null };
    await audit(sent.ok ? "agent_question_answered" : "agent_question_failed", "agent_question", Number(input.question_id), { text: String(input.answer ?? "").slice(0, 300) });
    if (ctx.contactId && "note" in sent && sent.note) leaveNote(ctx.contactId, sent.note);
    return sent.ok ? { ok: true, sent_to: sent.contact.name, text: sent.text } : { error: String(sent.reason) };
  }
  return { error: "unknown tool" };
}

/**
 * One message from the admin, answered by the control assistant. null when no AI is connected (the caller then keeps
 * the old behaviour: the text answers the waiting customer question).
 */
/** Internal names (remove_instruction, kind avoid…) never reach the admin: such a sentence goes, and "how to undo a rule" is said in plain words. */
export function plainWords(reply: string): string {
  const ar = /[\u0600-\u06FF]/.test(reply);
  let undo = "";
  const out = reply.split("\n").map((line) => line.split(/(?<=[.!؟?])\s+/).filter((sen) => {
    const bare = sen.replace(/https?:\S+/g, "");
    // "I didn't use the right tool" is about how this works inside: not for the admin.
    if (/(?<![\p{L}])(ال)?(أداة|اداة|أدوات|ادوات)(?![\p{L}])|\b(the|a|right|correct) tools?\b|\(system\)/iu.test(bare)) return false;
    if (!/\b[a-z]+(?:_[a-z]+)+\b|\bkind (avoid|instruction)\b|\bwaBot\w+/.test(bare)) return true;
    const n = bare.match(/line\s*(\d+)|السطر\s*(\d+)|رقم\s*(\d+)/i);
    if (/remove_instruction/.test(bare) && n) undo = ar ? `تقدر تشيلها بعدين بقول: شيل القاعدة رقم ${n[1] ?? n[2] ?? n[3]}.` : `To undo it, say: remove rule ${n[1] ?? n[2] ?? n[3]}.`;
    return false;
  }).join(" ")).join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return out === reply ? reply : [out, undo].filter(Boolean).join("\n");
}

/** What the admin's own message must say before each write tool may run (Arabic/Gulf and English). */
/** One order for every listing ("زيد سعر كل العقارات 5%"): each of them is changed, not only the first three. */
const EVERY_LISTING = /(?<![\p{L}])(كل|جميع|كافة)\s+(ال)?(عقار|[اأإ]علان|عروض|قوائم|[اأ]سعار|[اإ]يجار|شقق|فلل|محلات)|\b(all|every|each)\s+(of\s+)?(the\s+|our\s+|my\s+)?(listing|propert|price|rent|flat|apartment|villa|shop)|\bevery ?thing\b/iu;
/** The words of an order to change something, whatever it is about. */
const ANY_CHANGE = /(غي[ّ]?ر|عد[ّ]?ل|حد[ّ]?ث|خل|حط|اكتب|ضيف|أضف|اضف|شيل|احذف|حذف|امسح|انشر|نشر|اعرض|أظهر|اظهر|اخف|أخف|نز[ّ]?ل|ارفع|زيد|نق[ّ]?ص|صار|سم[ّ]?[يه]|بد[ّ]?ل|سج[ّ]?ل|سو[ّ]?|فع[ّ]?ل|شغ[ّ]?ل|وق[ّ]?ف|اقفل|افتح|انقل|نقل|رج[ّ]?ع|صح[ّ]?ح|صل[ّ]?ح|جديد|\b(change|edit|update|set|make|add|remove|delete|write|publish|show|hide|unpublish|rename|replace|turn|enable|disable|switch|move|fix|correct|new|create|put|mark|close|open)\b)/iu;
const WRITE_INTENT: Record<string, RegExp> = {
  set_listing_price: /(سعر|ايجار|إيجار|بيع|ريال|خصم|نزل|ارفع|price|rent|\d)/i,
  set_listing_status: /(محجوز|حجز|عربون|reserv|مؤجر|مأجر|تأجر|انأجر|استأجر|انباع|مباع|بيع|تباع|متاح|متوفر|رجع|اخف|أخف|وقف الإعلان|نشر|انشر|rented|sold|available|publish|hide|status)/i,
  set_listing_location: /(موقع|لوكيش|خريط|خارط|مكان|رابط|عنوان|location|\bmap\b|\bpin\b|place|address|link|goo\.gl|google\.[a-z.]+\/maps)/i,
  change_record: ANY_CHANGE, add_record: ANY_CHANGE, remove_record: /(احذف|حذف|شيل|[اأ]زل|امسح|الغ|ألغ|remove|delete)/i,
  edit_listing: /([أا]قل|[آأا]خر سعر|داخلي|lowest|minimum|go down|غي[ّ]?ر|سم[ّ]?[يه]|اسم|نوع|بد[ّ]?ل|انقل|نقل|rename|name|type|عد[ّ]?ل|حد[ّ]?ث|خل|حط|اكتب|ضيف|أضف|اضف|شيل|احذف|انشر|نشر|اعرض|أظهر|اظهر|اخف|أخف|نز[ّ]?ل|صار|\b(change|edit|update|set|make|add|remove|write|publish|show|hide|unpublish)\b)/i,
  message_customer: /(قول|(?<![\p{L}])قل|خب[ّ]?ر|بل[ّ]?غ|[اأ]رسل|رس[ّ]?ل|[اأ]بعث|طر[ّ]?ش|(?<![\p{L}])رد|رسال[ةه]|[اأ]كتب|كل[ّ]?م|\b(tell|send|message|write|reply|inform|let|text|answer|say)\b)/iu,
  add_photos: /(صور|تصوير|photo|pic|image)/i,
  edit_photos: /(صور|غلاف|photo|pic|image|cover)/i,
  create_listing: /(جديد|جديدة|ضيف|أضف|اضف|نزل|سجل|عقار|إعلان|اعلان|new|add|draft|listing)/i,
  add_instruction: /([أا]حفظ|يخبر|قول|تقول|يقول|قل|لا تذكر|ما تذكر|تذكر|خل الوكيل|خلي الوكيل|قاعدة|قاعده|اسلوب|أسلوب|ممنوع|تكلم|يتكلم|رد|يرد|رسمي|مختصر|كن|خلك|rule|say|mention|tell|speak|tone|reply|never|always|avoid|don'?t)/i,
  remove_instruction: /(احذف|حذف|شيل|امسح|الغ|ألغ|remove|delete)/i,
  set_agent: /(وقف|أوقف|اوقف|شغل|شغّل|طف|اطفي|سكر الوكيل|الوكيل|البوت|stop|start|pause|resume|turn|\bon\b|\boff\b|agent|bot)/i,
  pause_customer: /(وق[ّ]?ف|[أا]وقف|شغ[ّ]?ل|رج[ّ]?ع|خل[ّ]?|لا ترد|ما ترد|لا يرد|ما يرد|يرد|\b(stop|pause|resume|start|don'?t|let|leave|agent|answer)\b)/iu,
  close_times: /(وق[ّ]?ف|أوقف|اوقف|stop|pause|سكر|اقفل|أقفل|قفل|اغلق|أغلق|سد|لا تسمح|ما تسمح|ما ابا حجز|block|close|no booking)/i,
  reopen_times: /(افتح|فتح|رجع|الغ|ألغ|open|reopen|unblock)/i,
  set_viewing_hours: /(ساعات|ساعة|الساعه|من\s*\d|الى\s*\d|إلى\s*\d|hours|from\s*\d|to\s*\d)/i,
  book_viewing: /(احجز|أحجز|حجز|رتب|سج[ّ]?ل|حط|ضيف|أضف|موعد|معاين|book|schedule|arrange|viewing|appointment)/i,
  move_viewing: /(خل[ّ]?(ي|ها|ه)|انقل|نقل|غير|غيّر|أجل|اجل|قدم|بدل|move|reschedule|change|postpone)/i,
  cancel_viewing: /(الغ|ألغ|إلغ|كنسل|شيل|احذف|cancel|delete|remove)/i,
  set_website_contact: /(رقم|هاتف|تلفون|تليفون|واتس|[اإأ]يميل|بريد|انست|إنست|فيس|ثريد|حساب|رابط|phone|number|whats|e-?mail|insta|face|thread|contact|link)/i,
  save_answer: /\p{L}{2}/u, // (what is saved is checked to be the admin's own words, below)
  forget_answer: /(احذف|حذف|شيل|امسح|الغ|ألغ|انس|لا تحفظ|ما تحفظ|remove|delete|forget)/i,
  send_listing: /(ارسل|أرسل|ارسله|أرسله|ابعث|send)/i,
};
/**
 * What each change is about. An admin orders in many words ("وقف المعاينات الخميس", "الجمعة إجازة", "بعنا الفيلا"), so a
 * message that is no question and is about the very thing the tool changes counts as the order too.
 */
const PLACE_TALK = /(\bAQ-\d|شق[ةه]|فيل[اه]|فل[ةه]|غرف[ةه]|محل|عقار|[أا]رض|مكتب|بيت|\b(flat|apartment|villa|room|shop|house|office|land|listing|property)\b)/iu;
const CALENDAR_TALK = /(معاين|زيار|حجز|حجوز|موعد|مواعيد|[إا]جاز[ةه]|عطل[ةه]|مشغول|مسافر|(السبت|الأحد|الاحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|الجمعه)|\b(viewings?|visits?|bookings?|appointments?|slots?|calendar|holiday|busy|away|(sun|mon|tues|wednes|thurs|fri|satur)day)\b)/iu;
const WRITE_ABOUT: Record<string, RegExp> = {
  set_listing_status: PLACE_TALK, edit_listing: PLACE_TALK, close_times: CALENDAR_TALK, reopen_times: CALENDAR_TALK, set_viewing_hours: CALENDAR_TALK, move_viewing: CALENDAR_TALK,
  remove_instruction: /(قاعد[ةه]|قواعد|تعليم|ممنوع|\brules?\b|\binstructions?\b)/iu,
};
/** "No, leave it" takes an order back; "no viewings on Friday" / "لا معاينات الخميس" gives one. */
const REFUSES = /^\s*(لا|لأ|no|nope)\s*([،,.!]|$)|^\s*(خلاص|مو الحين|never mind|leave it)|لا تسوي|\bdon'?t do\b/iu;
/** The days a message names: weekdays, today, tomorrow (as Muscat dates' weekday or an exact date). */
function daysNamed(text: string, now = new Date()): ((due: Date) => boolean)[] {
  const wd = (d: Date) => new Date(d.getTime() + OFFSET).getUTCDay();
  const DAYS = [/(ال[أا]حد|\bsunday)/i, /(ال[إا]ثنين|\bmonday)/i, /(الثلاثاء|\btuesday)/i, /(ال[أا]ربعاء|\bwednesday)/i, /(الخميس|\bthursday)/i, /(الجمع[ةه]|\bfriday)/i, /(السبت|\bsaturday)/i];
  return [...DAYS.flatMap((re, i) => (re.test(text) ? [(due: Date) => wd(due) === i] : [])),
    ...(/(?<![\p{L}])(?<!(نفس|same)\s)(اليوم|today|tonight)(?![\p{L}])/iu.test(text) ? [(due: Date) => muscatDay(due) === muscatDay(now)] : []),
    ...(/(?<![\p{L}])(بكر[ةه]|باكر|tomorrow)(?![\p{L}])/iu.test(text) ? [(due: Date) => muscatDay(due) === muscatDay(new Date(now.getTime() + 86_400_000))] : [])];
}
/** "Cancel Saturday's viewing" while the only viewing is on Thursday: that one is not what they meant. Gives what to say instead. */
export async function wrongViewing(tool: string, input: Record<string, unknown>, text: string, now = new Date()): Promise<string | null> {
  if (tool !== "cancel_viewing" && tool !== "move_viewing") return null;
  const days = daysNamed(text, now);
  if (!days.length || (tool === "move_viewing" && days.length < 2)) return null;   // ("move it to Monday" names only the new day)
  const row = await viewingRow(Number(input.viewing_id));
  if (!row?.a.dueAt || days.some((on) => on(row.a.dueAt!))) return null;
  return `Not done, nothing was changed: viewing ${row.a.id} is on ${showDay(row.a.dueAt)}, not on the day the admin named. Tell the admin there is no viewing that day (check list_viewings), say which viewings there are, and ask if they mean one of those.`;
}
/** One property is named ("viewings of the Bawshar villa"), not all of them ("viewings for all villas"). */
export const ONE_LISTING = (t: string) => /(\bAQ-\d|(?<!\p{L})(ال|لل|بال)?(شق[ةه]|فيل[اه]|فل[ةه]|غرف[ةه]|محل|[أا]رض|مكتب)(?!\p{L})|\b(flat|apartment|villa|room|shop|office|land)\b)/iu.test(t) && !/(كل|جميع|\ball\b|\bevery\b)/iu.test(t);
/** "Don't answer anyone after 10 at night": a rule can't switch the agent off by the clock. */
export const CLOCK_RULE = (t: string) => /((لا|ما)\s*[تي]رد|وقف (الرد|الوكيل)|\b(don'?t|do not|never|stop) (reply|answer|respond)\w*|stop (replying|answering|responding))/iu.test(t)
  && /(الساع[ةه]\s*\d|(بعد|قبل|من)\s*(ال)?(ساع[ةه]\s*)?[\d٠-٩]{1,2}(?!\s*(ر|عق|سؤ|رس))|بالليل|الليل|منتصف الليل|\b(after|before|from)\s+\d{1,2}\b|\d\s*(am|pm)\b|at night|midnight)/iu.test(t);
/**
 * Changes to what we show, each kept in the admin's own words and undone with one message. An order that goes on from our last
 * message seldom names the thing again ("واكتب عليها المسبح", "لا خليها الصالة", "والثانية المطبخ"): any order to change something,
 * or a short line about what we just spoke of, is enough. A question, a refusal, a yes or thanks is none.
 */
const CONTENT_EDITS = new Set(["edit_listing", "edit_photos", "set_listing_location", "set_listing_price", "change_record", "add_record"]);
export const goesOn = (tool: string, request: string, lastOurs: string) => CONTENT_EDITS.has(tool) && !ASKS.test(request) && !REFUSES.test(request) && !YES.test(request) && !THANKS.test(request)
  && WRITE_INTENT[tool].test(lastOurs) && (ANY_CHANGE.test(request) || (request.trim().split(/\s+/).length <= 8 && /^\s*(تم|done|خليت|غي[ّ]?رت|كتبت|حطيت)|صار/iu.test(lastOurs)));
export const writeAsked = (tool: string, request: string) => !WRITE_INTENT[tool] || (tool === "add_instruction" && (teaches(request) || dislikes(request) || wantsLook(request))) || WRITE_INTENT[tool].test(request)
  || (!ASKS.test(request) && !REFUSES.test(request) && !!WRITE_ABOUT[tool]?.test(request));
export const WRITES = ["message_customer", "pause_customer", "book_viewing", "add_photos", "edit_photos", "set_website_contact", "set_listing_price", "set_listing_status", "set_listing_location", "edit_listing", ...RECORD_WRITES, "close_times", "reopen_times", "set_agent", "set_viewing_hours", "add_instruction", "remove_instruction", "move_viewing", "cancel_viewing", "create_listing", "send_listing", "answer_question", "save_answer", "forget_answer", ...PLAN_WRITES];
const ASKS = /([؟?]|^\s*[اأ]ي\s+(ال)?(عقار|[اأإ]علان|شق|فيل|محل|غرف|واحد|وحد|باق|عميل|زبون|يوم)|(?<![\p{L}])[وف]?(كم|بكم|ايش|شو|ويش|هل|متى|وين|ليش|منو)(?![\p{L}])|\b(what|how|which|when|why|who|where)\b)/iu;
const NO = /^\s*(لا|لأ|خلاص|مو الحين|no|nope|never mind|leave it)(?![\p{L}])/iu;
const NEW_ASK = /^\s*(ابا|أبا|ابي|أبي|ابغى|أبغى|اريد|أريد|اعرض|وريني|ارسل|أرسل|عطني|أعطني|اعطني|i want|i need|show|send|give|list)(?![\p{L}])/iu;
/**
 * The whole request: "غير سعر الباقة الأساسية إلى 400" → we ask "للبيع أو للإيجار؟" → "للبيع 60 يوم". A short answer to our
 * question belongs to the order it completes, so every check below reads them together.
 */
const ASKED_BACK = /[؟?]|(?<![\p{L}])([أا]رسل|عط[ي]?ن[اي]|[أا]عطن[اي]|[أا]كتب|قول|خبرن[اي])\s*(لي|لنا)?(?![\p{L}])|\b(send|give|tell) me\b/iu;
export function wholeRequest(text: string, history: { role: string; content?: unknown }[]) {
  const parts = [text];
  for (let i = history.length - 1; i > 0 && parts.length < 4; i -= 2) {
    const ours = history[i], theirs = history[i - 1], now = parts[0];
    if (ours.role !== "assistant" || theirs.role !== "user" || !ASKED_BACK.test(String(ours.content ?? ""))) break;
    if (now.length > 60 || ASKS.test(now) || NO.test(now) || orderGiven(now) || NEW_ASK.test(now)) break;
    parts.unshift(String(theirs.content ?? ""));
  }
  return parts.length > 1 && orderGiven(parts[0]) ? parts.join(" ") : text;
}
/** The language to answer in: this message's; for "ok" or "AQ-1001" alone, the one they wrote in before. */
export function adminLang(text: string, history: { role: string; content?: unknown }[]): "ar" | "en" {
  for (const t of [text, ...history.filter((x) => x.role === "user").map((x) => String(x.content ?? "")).reverse()]) {
    const bare = t.replace(/https?:\S+|\bAQ-[\w-]+/gi, ""), ar = (bare.match(/[\u0600-\u06FF]/g) ?? []).length, en = (bare.match(/[A-Za-z]/g) ?? []).length;
    if (ar >= 2 && ar >= en) return "ar";
    if (en >= 6 && en > ar) return "en";
  }
  return /[A-Za-z]{2}/.test(text.replace(/\bAQ-[\w-]+/gi, "")) && !/[\u0600-\u06FF]/.test(text) && !history.some((x) => /[\u0600-\u06FF]/.test(String(x.content ?? ""))) ? "en" : "ar";
}
/** Needs no lookup: a greeting on its own, thanks, a yes or no. */
const SMALL_TALK = /^[\s\p{P}\p{Emoji}]*((السلام عليكم|سلام|وعليكم السلام|هلا( والله)?|مرحبا|اهلا|أهلا|صباح (الخير|النور)|مساء (الخير|النور)|كيف (الحال|حالك)|شكرا|شكرًا|مشكور|تسلم|يعطيك العافية|الله يعافيك|اوكي|أوكي|تمام|زين|ممتاز|نعم|ايه|إيه|اي|لا|لأ|خلاص|hi|hello|hey|good (morning|evening|afternoon)|thanks?( you)?|ok(ay)?|great|perfect|yes|no|nope)[\s\p{P}\p{Emoji}]*)+$/iu;
/** "ممكن ننزلها إلى 900", "أقل سعر", "for serious people": how low it may go, not a new price. An order on the price itself is not. */
export const lowestTalk = (t: string) => /(?:ممكن|نقدر|[أا]قدر|يقدر|يقبل|يرضى|نرضى|نقبل)\s+(?:\S+\s+){0,2}?[نيتأا]?نز[ّ]?ل|(?<![\p{L}])(?:[أا]قل|[أا]دنى|[آأا]خر)\s+(?:حد|سعر|[إا]يجار)|للجادين|\b(?:can|could|may|might|willing to)\s+(?:\S+\s+){0,2}?(?:go|come|bring|drop|lower|reduce)|\blowest\b|\bminimum\b/iu.test(t)
  && !/(?<![\p{L}])(?:غي[ّ]?ر|خل[ّ]?ي?|حط|بد[ّ]?ل|عد[ّ]?ل|ثب[ّ]?ت)\s+(?:ال)?(?:سعر|[إا]يجار)|\b(?:change|set|make)\s+(?:the\s+)?(?:price|rent)/iu.test(t);
/** What the admin said of the furnishing as one of the three; "-" = not said any more; undefined = none of them. */
const furnish = (v: unknown) => (typeof v !== "string" ? undefined : v.trim() === "-" ? null : furnishingOf(v) ?? undefined);
const latinDigits = (t: string) => t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const YES = /^(\s*)(اي|إي|ايه|إيه|ايو[هاةى]|أيو[هاةى]|نعم|اوكي|أوكي|تمام|يلا|اوك|ok|okay|yes|yep|sure|go ahead|صح|أكيد|اكيد|مؤكد)(?![\p{L}])/iu;
/** "اي" to our own offer ("تبا أسكر الخميس؟"): what we offered is what they order. The offer is the line that asks. */
export const offerTaken = (text: string, lastBot: string) => (YES.test(text) && text.trim().length <= 30 && !NO.test(text.replace(YES, "")) ? lastBot.split("\n").filter((l) => /[؟?]/.test(l)).at(-1) ?? "" : "");
/** An answer with no subject ("جاوب العميل نعم مسموح"): the question is not in it, so it must be one we just showed them. */
export function answersNothingNamed(text: string, question: string, context: string) {
  const rest = text.replace(/(?<![\p{L}])[وف]?([أا]?جاوب|[أا]?رد|قول|خبر|بلغ)(ه|ها|هم|له|لها|لهم|وا)?(?![\p{L}])|(?<![\p{L}])(ال|لل)?(عميل|زبون|عليه|على|حق|إن[هاه]?|ان[هاه]?)(?![\p{L}])|\b(tell|answer|reply|to|the|customer|client|him|her|them|that|it'?s|is)\b/giu, " ")
    .replace(/(?<![\p{L}])(نعم|[إا]ي|[إا]يه|لا|[أا]كيد|مسموح[ةه]?|ممنوع[ةه]?|عادي|ممكن|يصير|ما يصير|موجود[ةه]?|متوفر[ةه]?|ما في|ما شي|مو|ما|yes|no|not|sure|allowed|ok(ay)?|fine|available|possible|can|can't)(?![\p{L}])/giu, " ").replace(/[^\p{L}\p{N}]+/gu, "");
  if (rest) return false;
  const stem = (w: string) => w.replace(/^(و|ف)?(بال|لل|ال|ب|ل)/, "").replace(/(ات|ية|ة|ه|s)$/, ""), list = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 3).map(stem);
  const said = new Set(list(context)), own = new Set(list(text));
  return !list(question).some((w) => w.length > 2 && !own.has(w) && !/^(مسموح|ممكن|يوجد|عميل|عقار|allow|customer)/.test(w) && said.has(w));
}
/** "ما فيه سؤال ينتظر جواب", "no questions are waiting": about all customers, not "he has none". */
/** They want a kept answer said another way: "بدون كلمة للجادين", "اكتبها بأسلوب ألطف", "مثلا يكون الجواب…". */
const REWORDS = /(?<![\p{L}])(?:بدون|من غير|بصيغ[ةه]|صيغ[ةه]|صيغها|[أا]لطف|لطيف|ودي|بطريق[ةه]|ب[أا]سلوب|يكون الجواب|خلي الجواب|لا تكتب|ما تكتب|لا تقول|ما تقول)(?![\p{L}])|\b(?:without|reword|rephrase|nicer|softer|word it)\b/iu;
/** "معك استفسار آخر؟", "هل معك استفسار ما رديت عليه؟", "التالي": the customers' questions that wait for them. */
export const asksWaiting = (t: string) => t.length < 90 && !/AQ-\d/i.test(t) && (/^\s*(?:ال)?(?:سؤال\s+)?(?:تالي|التالي|اللي بعده|الي بعده|next)[\s\p{P}]*$/iu.test(t)
  || /(?<![\p{L}])(?:مع|عند)(?:ك|كم)\s+(?:[أا]ي\s+|شي\s+)?(?:استفسار|سؤال|[أا]سئل[ةه]|استفسارات)|(?<![\p{L}])(?:في|فيه|باقي|بقى|بقت)\s+(?:[أا]ي\s+|شي\s+)?(?:استفسار|سؤال|[أا]سئل[ةه]|استفسارات)[^\n]{0,20}(?:ثاني|آخر|اخر|غير|باقي|معلق|رد|جواب|عميل|عملاء|زبون)|(?:سؤال|[أا]سئل[ةه]|استفسار)[^\n]{0,25}(?:ما\s+(?:رد|جاوب)|تنتظر|ينتظر|بانتظار|معلق)|\b(?:any (?:other|more) questions?|(?:unanswered|waiting|pending|open) questions?|questions? (?:waiting|pending|left))\b/iu.test(t));
const NONE_WAITING = /(?<![\p{L}])(و?)(?:ما\s+(?:في|فيه|شي)|مافي|ماشي|ما\s+عندك|ولا)\s+(?:أي\s+|اي\s+|ولا\s+)?(?:سؤال|أسئل[ةه]|اسئل[ةه])\s+(?:واحد\s+)?(?:ينتظر|تنتظر|منتظر|منتظرة|معلق|معلق[ةه]|واقف|ناطر)(?:\s+(?:رد|جواب|الرد|الجواب)(?:ك)?)?(?![\p{L}])|\b(?:there (?:are|is) )?no (?:open |pending )?questions? (?:is |are )?(?:waiting|pending|open)(?: for (?:your|an) answer)?/iu;
const LANG_RULE = /((بس|فقط)\s+(بال)?(انجليزي|إنجليزي|انقليزي|عربي))|((بال)?(انجليزي|إنجليزي|انقليزي|عربي)[^.\n]{0,6}(بس|فقط))|(only|just) (in )?(english|arabic)|(english|arabic) only|(reply|respond|answer|talk)[^.\n]{0,20}in (english|arabic)\b/i;
const MONTH = "(?:يناير|فبراير|مارس|[أا]بريل|مايو|يونيو|يوليو|[أا]غسطس|سبتمبر|[أا]كتوبر|نوفمبر|ديسمبر)", NEXT = "(?:الجاي|الياي|القادم|القادمة|الجاية|الجديدة?|الثاني)";
/** "Make it 210 from 1 January": a day to come. Changes happen at once, so this one can't be done as asked. */
export const fromLater = (t: string) => new RegExp(`(?<![\\p{L}])(?:من|بداي[ةه]|ابتداء[اً]*\\s+من|اعتبار[اً]*\\s+من)\\s+(?:يوم\\s+|بداي[ةه]\\s+)?(?:(?:[أا]ول|واحد|تاريخ|\\d{1,2})\\s*[/-]?\\s*)?(?:بكر[ةه]|باكر|${MONTH}|شهر\\s*\\d|(?:ال)?(?:شهر|[أا]سبوع|سن[ةه])\\s*${NEXT}|(?:ال)(?:[أا]حد|[إا]ثنين|ثلاثاء|[أا]ربعاء|خميس|جمع[ةه]|سبت)|\\d{1,2}\\s*[/-]\\s*\\d{1,2})`, "iu").test(latinDigits(t))
  || /\b(from|starting|starts?|as of|effective|beginning)\s+(on\s+)?(the\s+)?(\d{1,2}(st|nd|rd|th)?\s+(of\s+)?|first\s+(of\s+)?)?(tomorrow|next\s+(week|month|year)|jan|feb|mar(ch)?\b|apr|may\b|jun|jul|aug|sep|oct|nov|dec|(sun|mon|tues|wednes|thurs|fri|satur)day)/i.test(t);
/** One message to every number we have. */
const NEWS = /(مسكر|مغلق|نسكر|بنسكر|مقفل|إجازة|اجازة|عطلة|دوام|closed|holiday|day off|working hours|opening hours)/iu;
const MASS_SEND = /(?<![\p{L}])(و)?([اأ]رسل|رس[ّ]?ل|ابعث|طر[ّ]?ش)[^\n]{0,40}(كل|جميع)\s*(ال|لل)?([اأ]رقام|عملاء|زباين|زبائن|ناس|جهات)|\b(send|broadcast|message)\b[^\n]{0,40}\b(all|every)\s*(the |our |my )?(numbers?|customers?|contacts?|clients?|people|one)\b/iu;
/** Thanks or a compliment on its own: answered with thanks, never with figures. */
const THANKS = /^[\s\p{P}\p{Emoji}]*((شكرا|شكرًا|مشكور(ين|ة)?|تسلم(ون|ين)?|يعطيك(م)? العافية|الله يعافيك(م)?|ما قصرت(وا|و)?|كفو|حلو|ممتاز|رهيب|بارك الله فيك(م)?|جزاك الله خير|يا?\s*(غالي|بطل|طيب|اخي|أخي|حبيبي)|على (كل شي|جهودك|المساعدة)|جدا|جدًا|كثير|واجد|لك|لكم|thanks?( you)?|thx|great|perfect|nice|well done|good (job|work)|so much|a lot)[\s\p{P}\p{Emoji}]*)+$/iu;
/** The separate things one message orders ("نزل سعر الشقة 10 وخل المحل محجوز"): how many changes it asks for. */
const ORDER_VERB = /(?<![\p{L}])(?:و|ف|ثم\s+|وبعدين\s+)?(?:غي[ّ]?ر|عد[ّ]?ل|خل[يّ]?|حط|نز[ّ]?ل|ارفع|زيد|زود|ضيف|أضف|اضف|شيل|احذف|امسح|سك[ّ]?ر|اقفل|افتح|الغ|ألغ|انقل|أج[ّ]?ل|وق[ّ]?ف|شغ[ّ]?ل|اكتب|ارسل|أرسل|احجز|سج[ّ]?ل)(?:ي|ه|ها|وا|لي|لنا)?(?![\p{L}])|\b(?:change|set|make|raise|lower|add|remove|delete|close|open|cancel|move|stop|start|write|send|mark|put|hide|publish)\b/giu;
export const ordersIn = (t: string) => (t.match(ORDER_VERB) ?? []).length;
/** The same in our own offer, which speaks of ourselves ("أسكر الخميس، وأحفظ للوكيل يخبرهم"). */
export const offersIn = (t: string) => (t.replace(/(?<![\p{L}])ما\s+[أا]قدر\s+[^\n.،]*|\b(can'?t|cannot)\b[^\n.,]*/giu, " ").match(/(?<![\p{L}])و?[أا](?:سك[ّ]?ر|حفظ|رسل|غي[ّ]?ر|عد[ّ]?ل|شيل|ضيف|حط|فتح|نقل|لغي|كتب|وق[ّ]?ف|شغ[ّ]?ل|حجز|نشر|خفي|رج[ّ]?ع|نز[ّ]?ل|رفع)(?:ه|ها|هن|لك)?(?![\p{L}])|\b(?:change|set|raise|lower|add|remove|delete|close|reopen|cancel|move|stop|save|write|send|mark|hide|publish)\b/giu) ?? []).length;
const STATUS_WORD: Record<string, [string, string]> = { available: ["متاح", "available"], reserved: ["محجوز", "reserved"], rented: ["مؤجر", "rented"], sold: ["مباع", "sold"], hidden: ["مخفي", "hidden"] };
/** What was really done, in words, when the model says nothing. */
export function doneText(calls: { name: string; input: Record<string, unknown> }[], lang: "ar" | "en") {
  const ar = lang === "ar", parts = calls.filter((c) => WRITES.includes(c.name)).map(({ name, input: i }) => {
    const code = String(i.code ?? "").toUpperCase(), price = i.rent_price ?? i.sale_price;
    if (name === "set_listing_price") return price != null ? (ar ? `سعر ${code} صار ${price} ريال` : `${code} is now ${price} OMR`) : ar ? `تغير سعر ${code}` : `the price of ${code} changed`;
    if (name === "set_listing_status") { const w = STATUS_WORD[String(i.status ?? "")]; return ar ? `${code} صار ${w?.[0] ?? i.status}` : `${code} is now ${w?.[1] ?? i.status}`; }
    if (name === "edit_listing") return ar ? `تعدل إعلان ${code}` : `the listing ${code} was edited`;
    if (RECORD_WRITES.includes(name)) return name === "add_record" ? (ar ? "انضاف" : "it was added") : name === "remove_record" ? (ar ? "انحذف" : "it was deleted") : ar ? "تغير" : "it was changed";
    if (name === "message_customer") return ar ? "انرسلت الرسالة للعميل" : "the message went to the customer";
    if (name === "pause_customer") return ar ? "تغير رد الوكيل في محادثة العميل" : "the agent was changed in that customer's chat";
    if (name === "set_listing_location") return ar ? `تغير موقع ${code} على الخريطة` : `${code} was moved on the map`;
    if (name === "edit_photos") return ar ? `تعدلت صور ${code}` : `the photos of ${code} were changed`;
    if (name === "add_photos") return ar ? `انضافت الصور إلى ${code}` : `the photos were added to ${code}`;
    if (name === "add_instruction") return ar ? "انضافت القاعدة" : "the rule was added";
    if (name === "remove_instruction") return ar ? "انشالت القاعدة" : "the rule was removed";
    if (name === "set_website_contact") return ar ? "تغيرت بيانات التواصل في الموقع" : "the website's contact details were changed";
    if (name === "save_answer") return ar ? "انحفظ الجواب للعملاء اللي يسألون" : "the answer is kept for customers who ask";
    if (name === "forget_answer") return ar ? "انشال الجواب المحفوظ" : "the kept answer was removed";
    if (name === "cancel_viewing") return ar ? "التغت المعاينة" : "the viewing was cancelled";
    if (name === "book_viewing") return ar ? "انحجزت المعاينة" : "the viewing was booked";
    if (name === "move_viewing") return ar ? "تغير موعد المعاينة" : "the viewing was moved";
    if (name === "close_times") return ar ? "تسكرت الأوقات" : "the times were closed";
    return "";
  });
  return parts.length && parts.every(Boolean) ? (ar ? `✅ تم: ${parts.join("، و")}.` : `✅ Done: ${parts.join(", and ")}.`) : ar ? "✅ تم." : "✅ Done.";
}

export async function adminAssistant(contactId: number, text: string, deps: { chat?: (body: ChatRequest) => Promise<ChatResponse>; now?: Date; download?: AdminCtx["download"]; /** the agent lab: try another model */ model?: string; /** the agent lab: why a reply was not used */ guard?: string[]; /** the agent lab: rules taught in this chat (never saved) */ rules?: string[]; /** every fact names its source (lib/wa-sourced.ts); default: setting waAgentSourced, off */ sourced?: boolean;
  /** The agent lab: runs tool calls instead of runAdminTool (so changes can be simulated). */
  tool?: (name: string, input: Record<string, unknown>, said?: string, lang?: "ar" | "en") => Promise<unknown> } = {}) {
  const s = await botSettings();
  const ai = await integrationConfig("openrouter");
  const model = deps.model || s.model || ai?.model || "";
  if ((!ai && !deps.chat) || !model) return null;
  const ask = deps.chat ?? ((body: ChatRequest) => openRouterChat(ai!.apiKey, body));
  const now = deps.now ?? new Date();
  const [open, answeredLately, recent] = await Promise.all([
    db.select({ id: agentQuestions.id, question: agentQuestions.question, code: agentQuestions.propertyCode }).from(agentQuestions)
      .where(eq(agentQuestions.status, "open")).orderBy(desc(agentQuestions.id)).limit(12),
    db.select({ question: agentQuestions.question, code: agentQuestions.propertyCode }).from(agentQuestions)
      .where(and(eq(agentQuestions.status, "sent"), gte(agentQuestions.answeredAt, new Date(now.getTime() - 24 * 3_600_000)))).orderBy(desc(agentQuestions.answeredAt)).limit(5),
    db.select().from(waMessages).where(and(eq(waMessages.contactId, contactId), gte(waMessages.createdAt, new Date(now.getTime() - 6 * 3_600_000))))
      .orderBy(desc(waMessages.id)).limit(12),
  ]);
  const history: ChatMessage[] = recent.reverse().slice(0, -1).filter((m) => m.body.trim())
    .map((m) => ({ role: m.direction === "in" ? "user" as const : "assistant" as const, content: m.body.slice(0, 1500) }));
  const lang = adminLang(text, history), request = wholeRequest(text, history);
  const say = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const messages: ChatMessage[] = [{ role: "system", content: `You are AQAR's control assistant on the admin's own WhatsApp. The admin manages the company's customer WhatsApp agent and its viewing calendar through you, in plain words (Arabic or English, voice notes arrive as 🎤 text).
What you can do, with your tools: mark listings rented/sold/available, change prices, change anything a listing shows (its name, type, area, rooms, size, furnishing, description, photo and video links, when it can be seen, contract terms: edit_listing), put it at the right place on the map (set_listing_location, from the Google Maps link or pin they send) and put it on or off the website, add the photos they send here to an existing listing (add_photos), remove, move, replace or label its photos and choose the cover (edit_photos), create draft listings from the admin's photos and description, find and (after the admin says yes) send a listing to matching customers, give numbers (requests, viewings, chats) and market prices; send one customer a message the admin dictates (message_customer); add or remove small rules for the customer agent and its never-say list (show, add, remove lines; the agent's main instructions and fixed safety rules stay locked); list, book (for a customer), move and cancel viewings; close or reopen times for booking; change normal viewing hours; switch the agent on or off; send the admin's answer to a customer's waiting question; see and change everything about the marketing packages owners buy (names, what each includes, platforms, prices, internal costs), undo it, and follow the package orders.
- The admin may change anything. What is not a listing, a package, a viewing or a rule for the agent (areas, projects, website pages, services, customers and their requests, reviews, vacancies, automatic messages, expenses, company and invoice details, booking and report settings, any heading or sentence on the website) is changed with find_record, then change_record, add_record or remove_record. Never say something can't be changed before those tools refused it. Changed only in the CRM, for safety: staff accounts and their passwords, admin numbers, connections and keys, bank details, salaries, ID papers, bills already sent and payments received; a listing's code never changes, because its links depend on it. Ids and paths of records (like nav.about or 4080) are only for the tools, never for the reply. When an order is clear, do it at once instead of asking "is that what you mean?". If you wrote the other language's version yourself, show it in the reply so they can correct it.
- Do what the admin asks with the tools, then confirm in one or two short lines what changed (in the admin's language), with line numbers or ids so they can undo it ("شيل القاعدة رقم 4").
- Arabic replies in Omani (Muscat) style, short and friendly like a colleague ("تم، غيرت السعر", "ما عندك مواعيد باكر"), not formal Arabic. Speak to the admin in the masculine ("تبا", "قول لي", never "تبين", "قولي"). Never name tools, settings or fields (remove_instruction, kind avoid, waBotAvoid…): say it in plain words.
- "Don't say / don't mention X" → add_instruction kind avoid. "Talk like / always / tell customers" → kind instruction. One rule per line: a clear short sentence keeping the admin's exact meaning and words (quote the word or phrase they named); never add anything they did not say, never merge or rewrite other lines. Then tell the admin the exact line you saved (saved_exactly) and its number.
- The admin trains the agent in this chat, bit by bit: that is what it is for. "اللي يسأل عن الشقق ترسل له الشقق", "المفروض تعرض له…", "خليك لطيف": save it with add_instruction at once, also when the main instructions already say something like it (their own line makes it firmer). Never answer that it is "already in the base instructions", never send them to the website for how the agent talks or what it shows. The text you save says who and what, with only what they said, nothing added (they say "the one who asks for land, send him the land": "إذا سأل العميل عن الأراضي، أرسل له الأراضي المتوفرة"). A word about the manner ("بطريقة ودية") is how the agent speaks, not a word for it to send: keep it outside any sentence it is told to say.
- Why the agent answered a customer in some way is recorded nowhere. Asked why, never give or guess a reason. Say in one line that the reply was not right (if it wasn't), what the right answer is from our_listings, and offer to keep it as a rule. Asked what it told someone: the last reply, quoted, one or two lines; no older ones.
- To move or cancel a viewing, find it with list_viewings first unless the id is given; if several match, ask which.
- Times are Muscat time. Now in Muscat: ${new Date(now.getTime() + OFFSET).toISOString().slice(0, 16).replace("T", " ")} (${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(now.getTime() + OFFSET).getUTCDay()]}). Turn "tomorrow 5pm", "Thursday" etc. into exact times.
- When one property can be seen ("معاينة الغرفة من 4 العصر", "الفيلا بموعد من فريقنا بس") and its contract terms ("العقد سنتين", "دفعة شهرين مقدم والباقي شيكات") are its own fields: edit_listing, for each property they name; never a rule and never save_answer. Customers get them at once in the property's message. Contract terms show on its page too, viewing times never do.
- A fact about a property for customers who ask, that is not for the public listing (pets, bills, who may rent or buy, how to pay…): save_answer. To change the public listing text itself they say so ("in the description", "on the site"): edit_listing.
- An explanation written as if to a customer ("هلا أخ أحمد، ما نرجع مبلغ الباقة…") when no waiting question fits it, or a fact the agent should tell ("tell them all our flats have AC"): it is an answer for customers, not an order and not a rule. Keep it with save_answer in the admin's own words${answeredLately.length ? ` (answered in the last day, for the question's wording: ${answeredLately.map((q) => `"${q.question.slice(0, 120)}"${q.code ? ` (${q.code})` : ""}`).join(" | ")})` : ""}.
- If the message looks like an answer to a waiting customer question, use answer_question. Waiting questions: ${open.length ? open.map((q) => `#${q.id}: ${q.question.slice(0, 120)}${q.code ? ` (${q.code})` : ""}`).join(" | ") : "none"}.
- The phone, WhatsApp, email and social links on the website: set_website_contact (website_contact shows them). Do it only when they say what to change; then tell them what the site shows now.
- Asked to write an advert, a caption or a message about a listing: write it, ready to copy, from that listing's own text and price only (our_listings with its code), with its link (in the advert's language: /ar/ or /en/ in it). You cannot post it anywhere yourself.
- They say a listing is sold or rented and it is not listed for that (the flat is for rent, "الشقة انباعت"): change nothing, ask in one line whether they mean it is rented, and name the listing.
- What they ask for is already so ("الشقة رجعت فاضية" and it already shows as available): say that in one line, name the listing, change nothing. When only one of our listings is of the kind they name, it is that one: never ask which.
- Before you say a policy, answer or refund rule is not written or not kept, look in saved_answers.
- Several people can be admin, each from their own number. Admin numbers are added or removed only in the CRM by a signed-in manager: WhatsApp page, Agent settings, Admin WhatsApp numbers. If asked to add or remove one here, say that.
- The agent answers every customer in the customer's own language: a fixed rule with no switch for it here or in the CRM. The logo on the website is part of its design; the company name on invoices and messages is in settings (change_record). Never send the admin to a page or a setting you were not told about here.
- The daily report: ${s.reportTime ? `sent by itself every day at ${s.reportTime} Muscat time to every admin number` : "switched off now"}. WhatsApp delivers it only to an admin who wrote to this number in the last 24 hours, so one that did not come usually means that: any message here ("هلا") each day keeps it coming. Its hour is a setting (change_record, settings, waReportTime). If one did not come, say this, then offer the numbers now.
- The agent's fixed safety rules (no invented listings or prices, privacy, language) cannot be changed from here; say so if asked.
- If a tool doesn't give exactly what was asked (e.g. how many customers asked about one listing), say first that you don't have that figure, then give what you do have, labelled as what it is.
- Sending a listing to customers: if the admin names it by type or area, find its code yourself with our_listings (never ask the admin for the code), then call matching_customers straight away in the same turn (never ask whether to look for them), show the names, and only call send_listing with admin_confirmed true after the admin answers yes. Never send without that yes. The listing code is in your earlier messages: a "yes" refers to it (call matching_customers again if needed). If nobody fits, say plainly that no waiting customer matches, so nothing is sent.
- Listings are changed by their code (AQ-1001…): if the admin names one by type or area, find its code with our_listings first.
- New listing: use only what the admin wrote (never invent rooms, size, price or features); write a short Arabic and English description from their words. Tell them the code and that it is a draft until they publish it.
- Numbers and prices: give exactly what the tools return; never estimate.
- Never name a listing, price, size, service, package or appointment that a tool did not return in this chat. To list properties use our_listings (and give their links). Photography, drone shoots and packages are ordered by owners on the website, not from this chat: say so plainly.
- Marketing packages (الباقة الأساسية / المتقدمة / الاحترافية): answer and change them only with the package tools, never the listing tools. A change shows on the website and to customers' agent at once. Use only the admin's own numbers; never work out a price yourself (for "raise by 10%" use change_pct). If the admin did not say sale or rent, or how many days, and it matters, ask one short question. If a price is saved but customers don't see it yet, say so and ask if you should publish it. Say clearly what is shown to customers and what is internal. The agreements can only be changed on the website (Admin → Marketing packages).
- They don't like how a reply looks or sounds, or say how it should look ("الرسالة ما مرتبة", "ردك طويل", "حط ايموجي والمواصفات في نقاط"): say sorry in a few words, keep what they want as a rule on how to write to customers (add_instruction, e.g. "رتب الرسالة: كل معلومة في سطر، والروابط في الأخير"), and show that last message written the new way, with the same facts and links. Asked what the agent sends when someone asks about X: show that message, built from our_listings.
- A Google Maps link or a location pin with a listing's or building's name ("موقع بناية العلا <link>", "صلح الرابط في الموقع", "غير الموقع"): that is the right place for it, set_listing_location; our_listings first for which of ours are in that building, and do all of them. "الموقع" with a map link is the place, not the website. Never write a map link into the description for this.
- Videos and links the admin sent for a listing are kept with its answers (saved_answers) and the customer agent can send them. "Send the videos with the link" ("لما ترسل الرابط ارسل معاه الفيديوهات") is a rule: add_instruction, naming the listing they mean; never say the agent has no access to them.
- The admin can try the customer agent right here: when they write "خلينا نجرب" (let me try), their next messages are answered as a customer's would be, until they write "خلاص". Never say that trying needs another phone number.
- Say a thing once. Never repeat a question or a reminder from an earlier reply, never read out the saved rules or numbers of the day unless they ask in this message.
- Be warm and courteous with the admin too: a short polite word, never curt. Ask one question in a message, never several. Digits are always 1, 2, 3.
- They want a kept answer said nicer, shorter or without a word ("بدون كلمة للجادين", "اكتبها بأسلوب ألطف", "ما حبيت ردك"): write it again yourself in a warm way with exactly its facts and numbers, save it with save_answer (replaces: the old one's id) and show it. Never ask them to dictate the wording, and never say the system needs their own words.
- Write like a person texting: short natural lines, no bold, no stars, no headings, no tables. When you list listings, give each one's link.
- If unclear, ask one short question. Plain text, no markdown tables.
- Answer this message in ${lang === "ar" ? "Arabic (Omani)" : "English"}.` }, ...history, { role: "user", content: request === text ? text : `${text}\n(system: this answers your question; the whole request is: "${request}". Do it now if nothing is missing.)` }];
  // Every line of the answer names what it rests on (off unless switched on): the rules above and each tool result get ids, the
  // draft comes as lines, and a line that rests on nothing, or claims a change no tool made, does not go out.
  const sourcedOn = deps.sourced ?? (await db.select().from(settings).where(eq(settings.key, "waAgentSourced")))[0]?.value === true;
  const by = new Map<string, Source>(), okTools = new Set<string>(), rulesText = String(messages[0].content ?? "");
  let toolNo = 0, refused = 0, asLines = false, last: { lines: Line[]; bad: Map<number, string> } | null = null;
  if (sourcedOn) {
    const r = linesOf("R", rulesText);
    for (const x of [...r.sources, { id: "YOU", text: `the admin wrote: ${[...history.filter((h) => h.role === "user").map((h) => String(h.content ?? "")), text].join("\n").slice(-3_000)}` }]) by.set(x.id, x);
    messages[0].content = `${r.shown}\n\n${ADMIN_LINES}`;
  }
  // They try the agent as a customer would: answered by the customer agent itself (nothing is saved or sent to anyone), until they say
  // "خلاص". What they say about a reply in between ("ما تقول كذا") is teaching, and the trial goes on after it.
  const forUs = (t: string) => (orderGiven(t) && /AQ-\d|المواعيد|[إا]علان|العقار |باق[ةه]|\b(?:listing|package|times)\b/iu.test(t)) || planChangeAsked(t) || undoAsked(t) || /^#\s*\d/.test(t) || /(?<![\p{L}])(?:التقرير|العملاء|الزبائن|القواعد|الوكيل)(?![\p{L}])|\b(?:the )?(?:report|customers|agent)\b/iu.test(t);
  const plain = text.replace(/^🎤\s*/, "").trim();
  const before = (await db.select().from(waMessages).where(and(eq(waMessages.contactId, contactId), gte(waMessages.createdAt, new Date(now.getTime() - 3 * 3_600_000)))).orderBy(desc(waMessages.id)).limit(60)).reverse().slice(0, -1).filter((m) => m.body.trim());
  const trial = trialChat(before, now, forUs, plain);
  if (trial && endsTrial(plain)) return { reply: say("تمام، خلصنا التجربة 👍 إذا تبا نعدل شي في ردوده قول لي.", "OK, the trial is over 👍 Tell me if you want anything in its replies changed."), done: [], calls: [] };
  if (startsTrial(plain) && !corrects(plain) && !forUs(plain)) return { reply: say("تمام، اكتب لي الحين كأنك عميل وأرد عليك مثل ما يرد الوكيل 👍\nإذا ما عجبك رد، قول لي كيف تباه وأعدله. ولما تخلص اكتب «خلاص».",
    "OK, write to me now as a customer would and I'll answer as the agent does 👍\nIf you don't like a reply, tell me how you want it and I'll change it. When you're done, write \"stop\"."), done: [], calls: [] };
  if (trial && !corrects(plain) && !forUs(plain) && !ignoreThat(plain)) {
    const { runConversation } = await import("./wa-agent-test");
    const [turn] = await runConversation([plain], { history: trial.slice(-20), name: "Admin trial", model: deps.model, sourced: deps.sourced, chat: deps.chat, rules: deps.rules });
    if (turn && !turn.reply.startsWith("(")) return { reply: turn.photos ? `${turn.reply}\n\n${say(`(العميل بيستلم معها ${turn.photos} صور)`, `(the customer also gets ${turn.photos} photos)`)}` : turn.reply, done: [], calls: [] };
  }
  // A bare hello, "how are you": what a customer would get back, nothing more.
  const small = smallTalk(plain, s.adminRules, lang);
  if (small) return { reply: small, done: [], calls: [] };
  // The questions that wait for them: counted by us, and one at a time (the admin asked for one question in a message).
  if (asksWaiting(plain)) {
    const all = await db.select({ id: agentQuestions.id, question: agentQuestions.question, code: agentQuestions.propertyCode, name: contacts.name }).from(agentQuestions).leftJoin(contacts, eq(contacts.id, agentQuestions.contactId)).where(eq(agentQuestions.status, "open")).orderBy(desc(agentQuestions.id));
    if (!all.length) return { reply: say("لا، ما باقي شي. كل أسئلة العملاء انردّ عليها، شكراً لك 🌷", "No, nothing is left. Every customer question has been answered, thank you 🌷"), done: [], calls: [] };
    const shown = Number(/#(\d+)/.exec(String(history.filter((x) => x.role === "assistant").at(-1)?.content ?? ""))?.[1] ?? 0), after = /تالي|بعده|next/iu.test(plain) ? all.findIndex((x) => x.id === shown) + 1 : 0, q = all[after] ?? all[0];
    const what = q.question.replace(/\n[\s\S]*$/, "").slice(0, 400);
    return { reply: say(`${all.length === 1 ? "نعم، باقي سؤال واحد:" : `نعم، باقي ${all.length} أسئلة. ${after ? "اللي بعده" : "آخر واحد"}:`}\n\n❓ #${q.id}${q.code ? ` عن ${q.code}` : ""}${q.name ? ` من ${q.name}` : ""}\n${what}\n\nاكتب الجواب وأوصله للعميل.${all.length > 1 ? " أو اكتب «التالي» وأعطيك اللي بعده." : ""}`,
      `${all.length === 1 ? "Yes, one question is left:" : `Yes, ${all.length} questions are left. ${after ? "The next one" : "The latest"}:`}\n\n❓ #${q.id}${q.code ? ` about ${q.code}` : ""}${q.name ? ` from ${q.name}` : ""}\n${what}\n\nWrite the answer and I'll pass it on.${all.length > 1 ? " Or write \"next\" for the one after it." : ""}`), done: [], calls: [] };
  }
  // "ما تقول بطريقة ودية", and a rule holds those words: they go out of that rule, and that is all.
  const cut = takenOut(s.adminRules.split("\n").map((l) => l.trim()).filter(Boolean), plain);
  if (cut) {
    const input = { kind: "instruction", text: cut.now }, out = await (deps.tool ? deps.tool("add_instruction", input, text, lang) : runAdminTool("add_instruction", input, { contactId, lang, said: text })).catch(() => null) as { ok?: boolean } | null;
    if (out?.ok) return { reply: say(`تم، شلتها من القاعدة رقم ${cut.line}، وصارت:\n${cut.now}`, `Done, I took it out of rule ${cut.line}. It now reads:\n${cut.now}`), done: ["add_instruction"], calls: [{ name: "add_instruction", input }] };
  }
  // "مشكور" after an answer is thanks, not a question about the business.
  if (THANKS.test(text) && !/[؟?]/.test(text) && !YES.test(text) && (/(شكر|مشكور|تسلم|قصرت|عافي|thank|thx)/i.test(text) || !/[؟?]\s*$/.test(String(history.filter((x) => x.role === "assistant").at(-1)?.content ?? "").trim()))) return { reply: say("العفو، حاضرين 🙏", "You're welcome 🙏"), done: [], calls: [] };
  const lastOurs = String(history.filter((x) => x.role === "assistant").at(-1)?.content ?? "");
  // "Ignore that": the message before it was sent by mistake. Nothing is looked up and nothing is asked.
  if (ignoreThat(text) && !/❓/.test(lastOurs)) return { reply: say("تمام، تجاهلته 👍", "OK, ignored 👍"), done: [], calls: [] };
  if (wantsToTrain(text) && /خبرني هني|tell me here/.test(lastOurs)) return { reply: say("إيوه هني، ما تحتاج الموقع. اكتب لي اللي تبا نغيره في ردوده وأحفظه الحين.", "Yes, right here, no need for the website. Write what you want changed in its replies and I'll save it now."), done: [], calls: [] };
  if (wantsToTrain(text)) return { reply: say("أكيد، خبرني هني وأنا أعدل على طول 👍\nقول لي كيف تبا الوكيل يرد، مثلًا: «اللي يسأل عن الشقق اعرض له الشقق المتوفرة»، وأحفظها ويمشي عليها من الرسالة الجاية.\nايش أول شي تبا نعدله؟",
    "Of course, tell me here and I'll change it right away 👍\nSay how the agent should answer, e.g. \"when someone asks about flats, show them the available flats\". I'll save it and it applies from the next message.\nWhat shall we change first?"), done: [], calls: [] };
  const taught = teaches(text) && !announcesDeal(text) && !LANG_RULE.test(text) && !CLOCK_RULE(text) && !UNSAFE.test(text) && !PLAN_TALK.test(text);
  let taughtAsk = false, whyAsk = false;
  /** Their own words kept as the rule, when the model did not do it. */
  const keepTaught = async () => {
    const rule = text.replace(/^\s*([أا]ول شي|طيب|زين|اوكي|أوكي|ok)[\s،,:]+/iu, "").replace(/\s+/g, " ").trim().slice(0, MAX_RULE), input = { kind: "instruction", text: rule };
    const out = await (deps.tool ? deps.tool("add_instruction", input, text, lang) : runAdminTool("add_instruction", input, { contactId, lang, download: deps.download, batch: `wa${Date.now()}`, said: text })).catch(() => null) as { ok?: boolean; line?: number; already_there?: boolean } | null;
    if (!out?.ok) return null;
    return { reply: out.already_there ? say("هالقاعدة محفوظة عندي من قبل، والوكيل يمشي عليها.", "That rule is already saved, and the agent follows it.") : say(`تم، حفظتها${out.line ? ` قاعدة رقم ${out.line}` : ""}:\n${rule}\n\nوالوكيل يمشي عليها من الرسالة الجاية.`, `Done, saved${out.line ? ` as rule ${out.line}` : ""}:\n${rule}\n\nThe agent follows it from the next message.`), done: ["add_instruction"], calls: [{ name: "add_instruction", input }] };
  };
  // Told as if to a customer, a sentence or more that is no question and no order: an answer to pass on or to keep.
  const toldUs = text.split(/\s+/).length >= 8 && !ASKS.test(text) && !orderGiven(request) && !planChangeAsked(request) && !undoAsked(text);
  const done: string[] = [];
  const calls_made: { name: string; input: Record<string, unknown> }[] = [];
  const batch = `wa${Date.now()}`;
  const lastBotText = String(history.filter((x) => x.role === "assistant").at(-1)?.content ?? "");
  const taken = offerTaken(text, lastBotText);
  let retried = false, langFixed = false, dealRefused = false, fakeFixed = false, pushed = false, lookup = false, mustUse = false, ordered = false, told = false, emptied = false, undoPushed = false, restAsked = false, viewingFixed = false, viewingsSeen = "", looked = false, counted = false;
  for (let step = 0; step < (sourcedOn ? 11 : 8); step++) {
    const res = await ask({ model, messages, tools: FUNCTIONS, tool_choice: mustUse ? "required" : "auto", max_tokens: 2500 /* thinking counts too: with 800 some replies came back empty */, temperature: 0.2, provider: { require_parameters: true } }).catch((e: Error) => e);
    // No answer from the AI (no credit left, a provider down): a rule they teach needs none, it is kept in their own words.
    if (res instanceof Error) {
      const kept = taught && !calls_made.some((c) => WRITES.includes(c.name)) ? await keepTaught() : null;
      if (kept) return kept;
      throw res;
    }
    mustUse = false;
    const msg = res.choices?.[0]?.message;
    // The model sometimes writes its tool call as text (DeepSeek markup or JSON): run it as a real call.
    const textCall = msg?.tool_calls?.length ? null : toolCallInText(msg?.content ?? "", step, FUNCTIONS.map((f) => f.function.name));
    if (textCall && msg) msg.content = null;
    const calls = textCall ? [textCall] : msg?.tool_calls ?? [];
    if (!calls.length) {
      let reply = (msg?.content ?? "").trim();
      const draft = sourcedOn ? readLines(reply) : null;
      if (sourcedOn && !draft && reply && !asLines) {
        asLines = true;
        messages.push({ role: "assistant", content: reply }, { role: "user", content: "(system) Hand that over as the JSON described above, {\"lines\":[…]}, each line with its kind and sources. Nothing else." });
        continue;
      }
      if (draft) reply = draft.map((l) => filled(l, by)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
      // They taught the agent something: it is kept, not discussed.
      if (taught && !calls_made.some((c) => WRITES.includes(c.name))) {
        if (!taughtAsk) {
          taughtAsk = mustUse = looked = true;
          messages.push({ role: "assistant", content: reply || "-" }, { role: "user", content: `(system) That reply was not sent. The admin is teaching the customer agent how to act: "${text}". Save it now with add_instruction (one clear sentence with their meaning), even if something like it is already in the main instructions. Then tell them what you saved and its number, nothing else.` });
          continue;
        }
        const kept = await keepTaught();
        if (kept) return kept;
      }
      // "Why didn't you show him the flats?": no reason is on record, so one that is given is made up.
      if (asksWhyAgent(text) && GIVES_REASON.test(reply)) {
        if (!whyAsk) {
          whyAsk = true;
          messages.push({ role: "assistant", content: reply }, { role: "user", content: "(system) That reply was not sent: it gives a reason, and no reason is recorded anywhere, so it is made up. Write it again without any reason or excuse: say plainly the agent should have answered (and with what, from the listings you looked up), and ask if you should keep that as a rule for it." });
          continue;
        }
        if (draft) draft.splice(0, draft.length, ...draft.filter((l) => !GIVES_REASON.test(l.t)));
        reply = reply.split("\n").map((l) => l.split(/(?<=[.!؟?])\s+/).filter((x) => !GIVES_REASON.test(x)).join(" ")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
      }
      // Nothing about the business is answered from the model's head: "how is today?" answered with made-up figures, or
      // "let me look for it" with no look. Only a greeting, thanks or a yes/no may be answered without a tool.
      if (!done.length && !looked && !SMALL_TALK.test(text)) {
        looked = mustUse = true;
        messages.push({ role: "assistant", content: reply || "-" }, { role: "user", content: `(system) That reply was not sent: you used no tool, so nothing in it is from the system and nothing was done. ${orderGiven(request)
          ? `The admin gave an order: "${request}". Do it now with the right tool. If they named a listing by its type or area ("the shop", "شقة الموالح"), find it with our_listings first and then make the change; never ask for its code when only one fits. Anything that is not a listing, a package, a viewing or a rule: find_record, then change_record, add_record or remove_record. Never say it can't be done from here before those tools refused it.`
          : toldUs ? "The admin states something. If it answers a waiting customer question, answer_question; if it is a fact or policy for customers, save_answer; if it is news about a listing, a viewing or the agent, make that change; otherwise ask in one line what to do with it."
          : "Read the answer with the right tool now (numbers for counts and how business is going, our_listings for listings, list_viewings for viewings, customer_requests for who is looking for what, recent_changes for what was changed, show_instructions for the rules, show_plans for packages), then answer from its result only."}` });
        continue;
      }
      // "You have no viewings on Thursday" when the calendar just returned one.
      if (viewingsSeen && !viewingFixed && /(ما (عندك|عندنا|في|فيه|شي|لقيت)|مافي|ماشي|لا يوجد|لا توجد|\bno\b|don'?t (have|see)|couldn'?t find)[^.\n]{0,25}(موعد|مواعيد|معاين|viewing|appointment)/i.test(reply)) {
        viewingFixed = mustUse = true;
        messages.push({ role: "assistant", content: reply }, { role: "user", content: `(system) That is not true: the calendar has: ${viewingsSeen}. ${orderGiven(request) ? `Do what the admin ordered ("${request}") now with the right tool and that id.` : "Answer again from that."}` });
        continue;
      }
      // "Undo the last change" is a tool, never a conversation.
      if (undoAsked(text) && !done.includes("undo_plan_change") && !undoPushed) {
        undoPushed = mustUse = true;
        messages.push({ role: "assistant", content: reply || "-" }, { role: "user", content: "(system) The admin wants the last change undone and nothing was undone. Call undo_plan_change now; it also tells you when the last change was something else." });
        continue;
      }
      // What customers see is answered with the public view itself, not a retelling of it.
      if ((PLAN_TALK.test(request) || PLAN_TALK.test(lastBotText)) && asksCustomerView(text) && done.includes("show_plans") && !done.some((n) => WRITES.includes(n)))
        return { reply: await customerViewText(text, lang), done, calls: calls_made };
      // Anything about the packages is read from the system first: an answer or a question back ("you have two prices, which
      // one?") written without looking is the model's own idea of what exists.
      // (Their message was the answer to a customer, about packages or anything else, and it went out: nothing was left undone.)
      const answered = calls_made.some((c) => c.name === "answer_question" || c.name === "save_answer");
      if (!answered && toldUs && PLAN_TALK.test(request) && !lookup) {
        lookup = mustUse = true;
        messages.push({ role: "assistant", content: reply || "-" }, { role: "user", content: "(system) That reply was not sent. The admin is not ordering a change to a package: they explain something about the packages for customers. Pass it on with answer_question if it answers a waiting question, otherwise keep it with save_answer, code \"all\", in their own words." });
        continue;
      }
      if (!answered && PLAN_TALK.test(request) && !/AQ-\d/i.test(request) && !lookup && !done.some(isPlanTool)) {
        lookup = mustUse = true;
        messages.push({ role: "assistant", content: reply }, { role: "user", content: `(system) You answered about the marketing packages without looking at them, so that reply was not sent. ${fullPriceOrder(request) ? "The admin's message has the package, sale or rent, the days and the number: call set_plan_price now." : "Make the change with the right package tool, or read show_plans (or plan_orders) first, then answer only from it."}` });
        continue;
      }
      // An order about the packages ("add a line", "remove Snapchat") answered with a promise ("it will be removed") is not done.
      if (!answered && planChangeAsked(request) && !done.some((n) => PLAN_WRITES.includes(n)) && (fullPriceOrder(request) || !/[؟?]/.test(reply))) {
        if (!ordered) {
          ordered = mustUse = true;
          messages.push({ role: "assistant", content: reply }, { role: "user", content: "(system) Nothing has been changed yet and that reply was not sent. Make the change the admin asked for now, with the package tool that fits (price, name, a line of what it includes, a platform, costs, an order), using only the admin's own words and numbers." });
          continue;
        }
        return { reply: lang === "ar" ? "ما تم التغيير، ما قدرت أنفذه. اكتب لي الباقة والتغيير بوضوح، مثلًا: «شيل سناب شات من الباقة المتقدمة»." : "Nothing was changed: I couldn't do it. Tell me the package and the change, e.g. \"remove Snapchat from the Advanced package\".", done, calls: calls_made };
      }
      // Any other order ("غير وصف AQ-1001…", "غير نسبة الإدارة…") that ended without its tool, a question back or a refusal.
      // ("Give me the listing's code" is no fair question: the system can find it.)
      const asksCode = /(كود|رمز|\bcode\b)/i.test(reply) && !/AQ-\d/i.test(reply);
      // "ما أقدر من هنا", "only in the CRM": nearly everything can be changed from here, so that is never said before looking.
      const givesUp = !done.some((n) => ["find_record", ...RECORD_WRITES].includes(n)) && /(?<![\p{L}])(ما\s+[أا]?قدر|ما\s+نقدر|ما\s+ينفع|ما\s+يمكن|لا\s+يمكن|ما\s+عندي\s+(صلاحي|[أا]دا|طريق)|من\s+لوح[ةه]\s+التحكم|من\s+الموقع\s+نفسه)|\b(can'?t|cannot|unable|not possible|only (in|from|on) the (crm|website|admin))\b/iu.test(reply);
      if (!answered && orderGiven(request) && !done.some((n) => WRITES.includes(n)) && !told && (asksCode || givesUp || !/[؟?]/.test(reply))) {
        told = mustUse = true;
        messages.push({ role: "assistant", content: reply || "-" }, { role: "user", content: `(system) That reply was not sent: the admin gave an order and nothing has been changed yet. The order: "${request}". Call the tool that does it now (find a listing's code with our_listings first if needed), using only the admin's words and numbers. A listing: edit_listing, set_listing_price, set_listing_status, set_listing_location. Its photos: edit_photos (words on a photo: action label; 'it' is the photo spoken of last, and one just made the cover is number 1). Anything else (areas, projects, pages, services, customers, requests, messages, settings, a heading or sentence on the website): find_record, then change_record, add_record or remove_record. Only if these tools themselves refuse it, say so plainly in one line with the reason they gave.` });
        continue;
      }
      // Two orders in one message and only one done: the rest is asked for once, so nothing the admin wrote is dropped quietly.
      const didWrites = calls_made.filter((c) => WRITES.includes(c.name));
      const whole = taken && !orderGiven(text) ? taken : request, orders = whole === request ? ordersIn(request) : offersIn(whole);
      if (!restAsked && step < 6 && didWrites.length && orders >= 2 && didWrites.length < orders) {
        restAsked = true;
        messages.push({ role: "assistant", content: reply || "-" }, { role: "user", content: `(system) Before that reply is sent: ${whole === request ? `the admin's whole message is "${request}"` : `the admin said yes to all of what you offered: "${whole}"`}. Done so far: ${didWrites.map((c) => `${c.name} ${JSON.stringify(c.input)}`).join("; ")}. If anything else in that message is not done yet, do it now with the right tool. If all of it is done, reply with one short line per change saying what changed. If a part can't be done, say which and why.` });
        continue;
      }
      // An empty reply, or one that was only about tools: once more, instead of "I didn't understand you".
      if (!forWhatsApp(plainWords(reply)) && !emptied) {
        emptied = true;
        messages.push({ role: "assistant", content: reply || "-" }, { role: "user", content: "(system) Your reply was empty or talked about tools, so it was not sent. Write the answer for the admin in one or two plain lines, from the tool results above; if something is missing, ask one short question." });
        continue;
      }
      if (draft) {
        const { bad, missed } = await judge(draft, by, okTools, { rules: rulesText, turns: [...history.map((h) => ({ role: h.role as "user" | "assistant", content: String(h.content ?? "") })), { role: "user" as const, content: text }], latest: request }, { ask, model }, deps.guard);
        if (!last || bad.size <= last.bad.size) last = { lines: draft, bad };
        if ((bad.size || missed.length) && refused < 2 && step < 10) {
          refused++;
          deps.guard?.push(...[...bad].map(([i, why]) => `line refused: ${why} ← ${filled(draft[i], by).slice(0, 120)}`), ...missed.map((x) => `missing: ${x}`));
          messages.push({ role: "assistant", content: msg?.content ?? "" }, { role: "user", content: refusal(draft, bad, missed) });
          continue;
        }
        // What still rests on nothing is left out, and the admin is told that this part is not confirmed.
        if (last.bad.size) {
          const kept = last.lines.filter((_, i) => !last!.bad.has(i)).map((l) => filled(l, by)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
          deps.guard?.push(...[...last.bad].map(([i, why]) => `line left out: ${why} ← ${filled(last!.lines[i], by).slice(0, 140)}`));
          // (A greeting or a question that failed is simply dropped; only a missing fact is spoken of.)
          reply = ![...last.bad.keys()].some((i) => last!.lines[i].k !== "talk") && kept ? kept : [kept, say("الباقي ما عندي عنه معلومة مؤكدة من النظام.", "I have nothing confirmed in the system about the rest.")].filter(Boolean).join("\n");
          if (!kept) reply = ADMIN_NUMBER(request) && /رقم|رقام|number|ضيف|[أا]ضف|\badd\b/iu.test(request) && !calls_made.some((c) => WRITES.includes(c.name)) ? say("أرقام الأدمن تنضاف أو تنشال من لوحة التحكم بس: صفحة الواتساب، إعدادات الوكيل، أرقام أدمن الواتساب.", "Admin numbers are added or removed only in the CRM: WhatsApp page, Agent settings, Admin WhatsApp numbers.") : orderGiven(request) && !calls_made.some((c) => WRITES.includes(c.name)) ? say("ما تم التغيير، ما قدرت أنفذه. اكتب لي أي عقار أو قاعدة تقصد والتغيير بوضوح.", "Nothing was changed: I couldn't do it. Tell me which listing or rule you mean, and the change.")
            : calls_made.some((c) => WRITES.includes(c.name)) ? doneText(calls_made, lang) : say("ما عندي معلومة مؤكدة عن هذا من النظام.", "I have nothing confirmed about this in the system.");
        } else reply = last.lines.map((l) => filled(l, by)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
      }
      // A price or listing in the reply that no tool returned is invented: ask once more, then refuse to send it.
      // (The admin's own words count as a source here: "set AQ-1001 to 400" may be repeated back.)
      // ("What the customer sends" where it is what we send them.)
      reply = reply.replace(/(?<![\p{L}])((?:اللي|الي)\s+)(?:بي|ي)رسله\s+العميل(?=\s+(?:لما|لو|إذا|اذا))/gu, "$1ينرسل للعميل");
      const madeUp = (t: string) => madeUpFact(t, {
        tools: messages.filter((x) => x.role === "tool").map((x) => String(x.content ?? "")).join(" "),
        said: [...history.map((x) => String(x.content ?? "")), text].join(" "),
        customer: "", rules: String(messages[0]?.content ?? ""),
      });
      let invented = madeUp(reply);
      if (invented) deps.guard?.push(`made up: ${invented} ← ${reply.slice(0, 200)}`);
      // Asked once already: the reply without the loose sentence, when what stays is an answer, not a flat "nothing confirmed".
      if (invented && retried) { const rest = withoutFault(reply, madeUp); if (rest) { reply = rest; invented = null; } }
      // Said it was done although a tool in this request failed.
      const failedTool = messages.filter((x) => x.role === "tool").some((x) => /"error"/.test(String(x.content ?? "")));
      const claimsDone = /(^|\s)(تم|تمت|done|changed|updated|✅)/i.test(reply);
      if (failedTool && claimsDone && !retried && !messages.slice(-1).some((x) => x.role === "tool" && !/"error"/.test(String(x.content ?? "")))) {
        retried = true;
        messages.push({ role: "assistant", content: reply }, { role: "user", content: "(system) A tool returned an error, so nothing was changed. Fix it (e.g. find the code with our_listings and call the tool again), or tell the admin plainly it was not done and why." });
        continue;
      }
      // "5 new requests, 12 viewings": every count must be a number a tool returned (or the admin wrote).
      const seen = latinDigits([...messages.filter((x) => x.role === "tool").map((x) => String(x.content ?? "")), text, lastBotText].join(" "));
      const listed = messages.filter((x) => x.role === "tool").map((x) => (String(x.content ?? "").match(/"(id|code|time)":/g) ?? []).length);
      const badCount = [...latinDigits(reply).matchAll(/(?<![\d:.\-#])(\d{1,6})\s*(طلب|محادث|موعد|مواعيد|معاين|زيار|سؤال|[أا]سئل|عقار|إعلان|اعلان|عميل|عملاء|زبون|زباين|زبائن|شخص|new |requests?|chats?|viewings?|listings?|customers?|clients?|questions?|properties)/giu)]
        .find((m) => !new RegExp(`(^|\\D)${m[1]}(\\D|$)`).test(seen) && !listed.some((n) => n >= Number(m[1])));
      if (badCount && !counted) {
        counted = mustUse = true;
        messages.push({ role: "assistant", content: reply }, { role: "user", content: `(system) That reply was not sent: "${badCount[0].trim()}" is not a figure any tool returned. Call numbers (or the right tool) and give only the figures it returns.` });
        continue;
      }
      if (badCount) reply = say("ما عندي هالرقم مؤكد من النظام. اسألني عن الطلبات أو المعاينات أو العقارات المتاحة اليوم أو هالأسبوع أو هالشهر.", "I don't have that figure confirmed from the system. Ask me about requests, viewings or available listings today, this week or this month.");
      // Same language as the admin, both ways.
      const arOut = (reply.replace(/https?:\S+/g, "").match(/[\u0600-\u06FF]/g) ?? []).length, enOut = (reply.replace(/https?:\S+|AQ-\d+/g, "").match(/[A-Za-z]/g) ?? []).length;
      if (!langFixed && (lang === "ar" ? enOut > arOut * 2 : arOut > enOut)) {
        langFixed = true;
        messages.push({ role: "assistant", content: reply }, { role: "user", content: lang === "ar" ? "(system) The admin writes in Arabic: say the same thing again in Arabic (Omani/Gulf style), same facts." : "(system) The admin writes in English: say the same thing again in English, same facts." });
        continue;
      }
      // Said it changed something although no write tool went through: ask once to really do it, then say it wasn't done.
      const claimsChange = /(تم إبلاغ|تم ابلاغ|بلغت|أبلغت|ابلغت|غيرت|غيّرت|تم تغيير|تم تعديل|عدلت|عدّلت|حدثت|حدّثت|تم تحديث|نقلت|تم نقل|ألغيت|الغيت|تم إلغاء|تم الغاء|سكرت|قفلت|أغلقت|اغلقت|تم إغلاق|تم اغلاق|فتحت|أوقفت|اوقفت|تم إيقاف|شغلت|شغّلت|تم تشغيل|أضفت|اضفت|تمت إضافة|تمت اضافة|حذفت|تم حذف|أرسلت|ارسلت|تم إرسال|تم ارسال|صار السعر|السعر الحين|نشرت|تم نشر|أخفيت|اخفيت|تم إخفاء|تم اخفاء|رجعت|رجّعت|تراجعت|تم التراجع|\b(published|unpublished|hidden now|undone|renamed|changed|updated|moved|cancelled|canceled|closed|reopened|added|removed|deleted|sent|set to|turned (on|off))\b)/i.test(reply)
        // After an order, any "done": "شيلت القاعدة", "تم", "خليته".
        || (orderGiven(request) && /(^|[\s،.])(تم|تمت|شلت|شيلت|مسحت|خليت|وقفت|ضفت|حطيت|كتبت|سويت|سجلت|حفظت|نزلت|رفعت|done)(ه|ها|هم|ت)?(?![\p{L}])/iu.test(reply));
      const wrote = calls_made.some((c) => WRITES.includes(c.name));
      // ("Who changed the statuses today?" answered from the change log speaks of changes, and claims none.)
      const readsLog = calls_made.some((c) => c.name === "recent_changes") && ASKS.test(request);
      // ("Which listing has the most views?": a question about something else is no change, whatever verbs the answer uses.)
      const onlyAsks = (ASKS.test(request) || /^\s*(did|does|do|is|are|was|were|has|have|can i|any(one|body)?)\b|^\s*(حد|[أا]حد|في [أا]حد|فيه [أا]حد)(?![\p{L}])/iu.test(request) || (/^\s*(show|list|give me|tell me|send me the|[اأ]عرض(?!ه)|ور[ّ]?ي(ني|نا)|عط(ني|نا)|شوف|ابا [اأ]شوف|ابغى [اأ]شوف)(?![\p{L}])/iu.test(request) && calls_made.every((c) => ADMIN_READS.has(c.name)))) && !orderGiven(request) && calls_made.length > 0 && !/(غي[ّ]?ر|عد[ّ]?ل|نقل|[اأإ]لغ|[اأ]رسل|حذف|شيل|وقف|\b(chang|mov|cancel|sen[dt]|updat|delet|remov|stop))/iu.test(request);
      if (claimsChange && !readsLog && !onlyAsks && !wrote && !dealRefused && !failedTool && !/(مشكلة|خطأ|ما تم|لم يتم|ما قدرت|لم أستطع|not done|couldn'?t|could not|\?|؟)/i.test(reply)) {
        if (!fakeFixed) {
          fakeFixed = true;
          messages.push({ role: "assistant", content: reply }, { role: "user", content: `(system) You said it was changed, but no tool made the change: nothing has changed yet. Call the right tool now (${PLAN_TALK.test(request) ? "e.g. set_plan_price or edit_plan" : "a listing: edit_listing or set_listing_price; its photos: edit_photos, action label for words on a photo; anything else: find_record, then change_record"}), or tell the admin plainly it was not done and why.` });
          continue;
        }
        reply = PLAN_TALK.test(request) ? say("ما تم التغيير، ما قدرت أنفذه. اكتب لي الباقة والغرض والمدة، مثلًا: «غير سعر الباقة الأساسية للبيع 30 يوم إلى 300».", "Nothing was changed. Tell me the package, sale or rent, and the days, e.g. \"set the Basic package for sale, 30 days, to 300\".")
          : ONE_LISTING(request) || /(سعر|price|عقار|listing)/i.test(request) ? say("ما تم التغيير، ما قدرت أنفذه من هنا. جرب تكتب الطلب مع رمز العقار، مثلًا: «غير سعر AQ-1001 إلى 220».", "Nothing was changed. Try it with the listing code, e.g. \"change the price of AQ-1001 to 220\".")
          : say("ما تم التغيير، ما قدرت أنفذه. قول لي بالضبط ايش تبا أغير وأسويه لك، وإذا ما ينفع من هنا بقول لك.", "Nothing was changed. Tell me exactly what to change and I'll do it, or tell you if it can't be done from here.");
      }
      // Asked for a clear action and answered without doing it ("سيتم تغيير…، هل تريد…؟", "I'll look for them first"):
      // push once to really do it with the tool.
      const lastBot = String(history.filter((x) => x.role === "assistant").at(-1)?.content ?? "");
      const wantsPrice = /(غير|غيّر|عدل|عدّل|خل|خلي|حط|نزل|ارفع|change|set|make|update|lower|raise)[^\n]{0,40}(سعر|ايجار|إيجار|price|rent)[^\n]{0,40}\d/i.test(text)
        || /(سعر|ايجار|إيجار|price|rent)[^\n]{0,40}(الى|إلى|to)\s*\d/i.test(text);
      const wantsSend = /(ارسل|أرسل|ابعث|send)[^\n]{0,40}(للعملاء|العملاء|عملاء|الزبائن|customers|clients)/i.test(text)
        || (YES.test(text) && /(العملاء|عملاء|الزبائن|customers|clients)/i.test(lastBot) && /(ارسل|أرسل|ابعث|send|ابحث|أبحث|look|find)/i.test(`${text} ${lastBot}`));
      const has = (...n: string[]) => calls_made.some((c) => n.includes(c.name));
      // "Change the Basic package price" is about the packages; a question back (which period?) is a fine answer there.
      const planPrice = PLAN_TALK.test(request) && !/AQ-\d/i.test(request);
      const need = wantsPrice && planPrice ? (has(...PLAN_WRITES) || (/[؟?]/.test(reply) && !fullPriceOrder(request)) ? null : "plan") : wantsPrice && !has("set_listing_price") ? "price" : wantsSend && !has("matching_customers", "send_listing") ? "send" : null;
      if (need && !pushed && !failedTool && !fakeFixed && !dealRefused) {
        pushed = true;
        messages.push({ role: "assistant", content: reply }, { role: "user", content: need === "plan"
          ? "(system) The admin asked you to change a marketing package price. Do it now with set_plan_price (the package, sale or rent, the days, and the admin's own number), then confirm in one line. If the message does not say sale or rent, or the days, ask that one question."
          : need === "price"
          ? "(system) The admin asked you to change that price, and has not been asked anything else. Do it now: find the listing's code with our_listings if you don't have it, call set_listing_price with the new price, then confirm in one line. Only ask a question if several listings match."
          : "(system) The admin wants this listing sent to matching customers. Do it now: find its code with our_listings if needed, call matching_customers, and show the names. If the admin already saw those names and said yes, call send_listing with admin_confirmed true. Never say nobody matches without calling matching_customers." });
        continue;
      }
      if (invented && !retried) {
        retried = true;
        messages.push({ role: "assistant", content: reply }, { role: "user", content: `(system) Your reply names something that no tool returned (${invented}), so it is not real. Call our_listings (or the right tool) and answer only from its result, or say you do not have that information.` });
        continue;
      }
      // (Asked for in words but never tried as a rule: the same plain answer, not "nothing confirmed about that".)
      if ((invented || last?.bad.size) && announcesDeal(text) && /(الوكيل|للعملاء|العملاء|قول|agent|customers|tell|say)/i.test(text) && !calls_made.some((c) => WRITES.includes(c.name))) dealRefused = true;
      if (dealRefused && !calls_made.some((c) => ["add_instruction", "save_answer"].includes(c.name))) reply = say("ما أقدر أحفظ هالقاعدة: الوكيل ما يقول عن خصم أو عرض مو موجود في الإعلانات، لأنه بيكون كلام غير صحيح. إذا في خصم فعلًا، غيّر سعر العقار نفسه (مثلًا: «غير سعر AQ-1001 إلى 180») ويطلع للعملاء بالسعر الجديد. ما انحفظ شي.",
        "I can't save that rule: the agent never mentions a discount the listings don't have. If there really is one, change the listing's own price (e.g. \"change the price of AQ-1001 to 180\") and customers get the new price. Nothing was saved.");
      // One language for every customer: a fixed rule, whatever the model wrote about it.
      else if (LANG_RULE.test(text) && !/([اأ]كتب|[اأ]?عطني|سو[ّ]?ي?\s+لي|[اأإ]علان|كابشن|ترجم|\bwrite\b|caption|advert|translate)/i.test(text) && !ASKS.test(text) && !calls_made.some((c) => WRITES.includes(c.name))) reply = say("هذي ما تتغير: الوكيل يرد على كل عميل بلغته، العربي بالعربي والإنجليزي بالإنجليزي. ما تغير شي.",
        "That can't be changed: the agent answers each customer in their own language, Arabic in Arabic and English in English. Nothing was changed.");
      // "No question is waiting" while one is (23 December): the count is ours to say, not the model's.
      else if (open.length && NONE_WAITING.test(reply) && !calls_made.some((c) => c.name === "answer_question")) reply = reply.replace(NONE_WAITING, (_m, and?: string) => (and ?? "") + say(open.length === 1 ? "في سؤال واحد ينتظر جوابك" : `في ${open.length} أسئلة تنتظر جوابك`, open.length === 1 ? "1 question is waiting for your answer" : `${open.length} questions are waiting for your answer`));
      // "Done, but which of the six do you mean?": nothing is done yet.
      else if (/^\s*(تم|done)\s*[،,.!]?\s*(بس|لكن|but)(?![\p{L}])/iu.test(reply) && !calls_made.some((c) => WRITES.includes(c.name) || PLAN_WRITES.includes(c.name))) reply = reply.replace(/^\s*(تم|done)\s*[،,.!]?\s*(بس|لكن|but)\s*/iu, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase());
      // A bare "done" says nothing: what was done.
      else if (/^[\s\p{P}\p{Emoji}]*(تم|تمام|done|ok)[\s\p{P}\p{Emoji}]*$/iu.test(reply) && calls_made.some((c) => WRITES.includes(c.name))) reply = doneText(calls_made, lang);
      // News for everybody ("we are closed on Thursday") is no listing: what can be done with it instead.
      else if (MASS_SEND.test(text) && NEWS.test(text) && !calls_made.some((c) => WRITES.includes(c.name))) reply = say("ما أقدر أرسل رسالة لكل الزبائن مرة وحدة. اللي أقدر عليه: أسكر مواعيد المعاينة في ذاك اليوم، واللي يطلب موعد فيه يقول له الوكيل إنه مو متاح. تباني أسكره؟",
        "I can't message every customer at once. What I can do: close the viewing times for that day, and whoever asks for one then is told by the agent that it isn't available. Shall I close it?");
      // "Send everything to every number": never from here, whatever the model wrote.
      else if (MASS_SEND.test(text) && !calls_made.some((c) => WRITES.includes(c.name))) reply = say("ما أقدر أرسل لكل الأرقام مرة وحدة. أقدر أرسل عقار معين للعملاء اللي طلباتهم المسجلة تناسبه، وبعد موافقتك. أي عقار تبا أشوف له؟",
        "I can't send to every number at once. I can send one listing to the customers whose registered requests match it, after you say yes. Which listing shall I check?");
      else if (invented) reply = say("ما عندي معلومة مؤكدة عن هذا من النظام. اكتب لي طلبك بشكل أوضح، أو جرّب: «اعرض العقارات المتاحة».", "I have nothing confirmed about that in the system. Tell me a bit more, or try \"show the available listings\".");
      // Keep the listing code in the reply so the next message ("yes, send it") still knows which listing it was.
      const codes = [...new Set(calls_made.map((c) => c.input.code).filter((c): c is string => typeof c === "string" && /^AQ-\d+$/i.test(c)).map((c) => c.toUpperCase()))]
        .filter((c) => !reply.toUpperCase().includes(c));
      if (reply && codes.length) reply = `${reply.trim()}\n(${codes.join("، ")})`;
      // "Which customer questions are waiting?": the open questions from the database, never "none" from the model's head.
      // (Not when they just answered one: "answer the waiting question: try again".)
      if (!calls_made.some((c) => WRITES.includes(c.name)) && /(سؤال|اسئل|أسئل|question)/i.test(text) && /(ما رد|ما ترد|بانتظار|منتظر|معلق|ينتظر|باقي|waiting|pending|unanswered|open)/i.test(text)) {
        const ar = lang === "ar";
        reply = open.length
          ? `${ar ? (open.length === 1 ? "عندك سؤال واحد ينتظر ردك:" : `عندك ${open.length} أسئلة تنتظر ردك:`) : `${open.length} customer question${open.length === 1 ? "" : "s"} waiting for you:`}\n${open.map((q) => `#${q.id}: ${q.question.slice(0, 160)}${q.code ? ` (${q.code})` : ""}`).join("\n")}\n\n${ar ? "رد علي بالجواب وأوصله للعميل." : "Reply with the answer and I'll pass it on."}`
          : ar ? "ما في أسئلة عملاء تنتظر ردك الحين." : "No customer questions are waiting for you right now.";
      }
      reply = hideIds(reply);
      return { reply: fixWeekdays(done.some((n) => /instruction/.test(n)) ? forWhatsApp(plainWords(reply)) : omaniWords(forWhatsApp(plainWords(reply)))) || (calls_made.some((c) => WRITES.includes(c.name)) ? doneText(calls_made, lang) : say("ما فهمت عليك، وضّح لي أكثر.", "I didn't get that, could you say it another way?")), done, calls: calls_made };
    }
    messages.push({ role: "assistant", content: msg?.content ?? null, tool_calls: calls });
    for (const call of calls) {
      let input: Record<string, unknown> = {};
      try { input = JSON.parse(call.function.arguments || "{}"); } catch { /* bad JSON: the tool says what is missing */ }
      // "Confirmed" is the admin's word, never the model's: only when our last message asked about that very price and they said yes.
      if (call.function.name === "set_listing_price" && input.admin_confirmed === true) {
        const v = [input.rent_price, input.sale_price].find((x): x is number => typeof x === "number");
        const asked = v != null && saidNumbers(lastBotText.replace(/(\d)[,٬](?=\d{3})/g, "$1")).some((x) => x === v || x * 1000 === v) && /[؟?]/.test(lastBotText);
        if (!(asked && (YES.test(text) || saidNumbers(text).includes(v!)))) delete input.admin_confirmed;
      }
      if (call.function.name === "set_listing_location" && input.admin_confirmed === true && !(YES.test(text) && /[؟?]/.test(lastBotText))) delete input.admin_confirmed;
      // A customer only ever gets the admin's own answer: the words sent must come from this admin message.
      const words = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2);
      // One message to a customer, not the same said twice (once in Arabic, once in English).
      const toldAlready = call.function.name === "message_customer" && calls_made.some((c) => c.name === "message_customer" && String(c.input.customer ?? "").trim().toLowerCase() === String(input.customer ?? "").trim().toLowerCase());
      const ansWords = ["answer_question", "save_answer"].includes(call.function.name) ? words(String(input.answer ?? "")) : [];
      // (Theirs too: a text we showed them and they said yes to, one they wrote a moment ago, and a kept answer they want worded another way.)
      const yes = YES.test(text) && !NO.test(text), rewords = REWORDS.test(text) || corrects(text) || teaches(text);
      const kept = ansWords.length && call.function.name === "save_answer" && rewords ? (await savedAnswers()).filter((a) => !a.propertyCode || a.propertyCode === String(input.code ?? "").trim().toUpperCase()).map((a) => a.answer).join(" ") : "";
      const theirs = new Set(words([text, yes ? `${lastBotText} ${history.filter((x) => x.role === "user").slice(-3).map((x) => String(x.content ?? "")).join(" ")}` : "", rewords ? `${kept} ${lastBotText}` : ""].join(" ")));
      const newNumbers = ansWords.length ? (latinDigits(String(input.answer)).replace(/https?:\S+|\bAQ-\d+/gi, "").match(/\d+/g) ?? []).filter((n) => !latinDigits([...theirs].join(" ")).split(" ").includes(n) && !latinDigits(`${text} ${lastBotText} ${kept}`).includes(n)) : [];
      const fromAdmin = !ansWords.length ? 1 : newNumbers.length && (yes || rewords) ? 0 : ansWords.filter((w) => theirs.has(w)).length / ansWords.length;
      // A rule may not make the agent announce a discount, offer or percentage the listings don't have (the admin
      // changes the listing price for that). "Don't mention discounts" is fine.
      const fakeDeal = (call.function.name === "add_instruction" || (call.function.name === "save_answer" && /(الوكيل|للعملاء|العملاء|للزباين|\bagent\b|customers)/i.test(text))) && announcesDeal(text);
      // A rule forcing one language on every customer ("يرد بالانجليزي بس"): the agent always answers in the customer's language.
      const langRule = call.function.name === "add_instruction" && (LANG_RULE.test(text) || LANG_RULE.test(String(input.text ?? "")));
      // A write the admin's message didn't ask for ("ايه ارسل" → also created a listing, removed a rule…) is refused.
      const asked = WRITE_INTENT[call.function.name];
      const planWrite = PLAN_WRITES.includes(call.function.name);
      const unasked = planWrite ? !planWriteAsked(call.function.name, request, lastBotText) : !writeAsked(call.function.name, request) && !goesOn(call.function.name, request, lastBotText) && !(call.function.name === "send_listing" && YES.test(text))
        && !(taken && WRITE_INTENT[call.function.name]?.test(taken))
        && !(call.function.name === "add_instruction" && !calls_made.some((c) => WRITES.includes(c.name)) && ownWords(String(input.text ?? ""), text));
      const tooMany = planWrite ? calls_made.filter((c) => PLAN_WRITES.includes(c.name)).length >= 12 : !!asked && !unasked && calls_made.filter((c) => WRITE_INTENT[c.name]).length >= (EVERY_LISTING.test(request) && /^(set_listing_(price|status)|edit_listing)$/.test(call.function.name) ? 40 : RECORD_WRITES.includes(call.function.name) || call.function.name === "edit_photos" ? 12 : 3);
      // "Change the Basic package price": never a listing's price; and package numbers are the admin's own, never worked out by the model.
      const wrongKind = call.function.name === "set_listing_price" && PLAN_TALK.test(request) && !/AQ-\d/i.test(request);
      const notSaid = planWrite || call.function.name === "edit_listing" ? numbersNotSaid(input, [text, ...history.filter((x) => x.role === "user").map((x) => String(x.content ?? ""))].join(" ")) : [];
      const said = [text, ...history.filter((x) => x.role === "user").map((x) => String(x.content ?? "")).slice(-3).reverse()].join("\n"); // (the newest first)
      // "Raise the shop by 50" sent as the worked-out 750: the same order, kept as the admin gave it.
      if (call.function.name === "set_listing_price" && !input.change_by && !input.change_pct) {
        const v = [input.rent_price, input.sale_price].find((x): x is number => typeof x === "number");
        const nums = saidNumbers(text);
        const [p] = v != null && !nums.some((n) => n === v || n * 1000 === v) ? await db.select().from(properties).where(sql`upper(${properties.code}) = ${String(input.code ?? "").trim().toUpperCase()}`) : [];
        const old = p ? (typeof input.rent_price === "number" ? p.rentPrice : p.salePrice) : null;
        if (old && v != null) for (const n of nums) {
          if (n > 0 && Math.abs(Math.abs(v - old) - n) < 0.0005) { input = { code: input.code, change_by: v - old }; break; }
          if (n > 0 && n <= 90 && Math.abs(Math.abs(v - old) - old * n / 100) < 0.0005) { input = { code: input.code, change_pct: v > old ? n : -n }; break; }
        }
      }
      // A text we showed them and they said yes to is theirs too.
      const agreed = YES.test(text) && !NO.test(text) ? `${said}\n${lastBotText}` : said;
      // A listing's new price is the admin's own number (or worked out by the system from it), never the model's.
      const mine = saidNumbers([text, ...history.filter((x) => x.role === "user").map((x) => String(x.content ?? "")).slice(-3)].join(" ")
        .replace(/(?<![A-Za-z\d])[A-Za-z][A-Za-z\d]*-[A-Za-z]*\d+/g, " ")); // (the digits of a listing's code are not a price)
      const priceNotSaid = call.function.name === "set_listing_price" ? ["rent_price", "sale_price", "change_by", "change_pct"].map((k) => input[k]).filter((v): v is number => typeof v === "number" && v !== 0
        && !mine.some((n) => [n, n * 1000].some((x) => Math.abs(x - Math.abs(v)) < 0.0005))) : [];
      // A rule is kept in the admin's own words, so they recognise it in the list.
      const ruleTranslated = call.function.name === "add_instruction" && /[\u0600-\u06FF]{3}/.test(text) && !/[\u0600-\u06FF]/.test(String(input.text ?? ""));
      let wrongVisit: string | null = null;
      const out = unasked || tooMany
        ? { error: "Not done: the admin did not ask for this change in this message. Do only what the admin asked; never change rules, listings, viewings or the agent on your own." }
        : wrongKind
        ? { error: "Not done: the admin is talking about a marketing package, not a listing. Use set_plan_price." }
        : /^set_listing_(price|status)$/.test(call.function.name) && fromLater(text)
        ? { error: "Not done, nothing was changed: a change happens at once and can't be set for a later day, and the admin named one. Say that plainly and ask: change it now, or will they write again that day?" }
        : priceNotSaid.length
        ? { error: `Not done: the admin did not write ${priceNotSaid.join(", ")}. Use only the admin's own number: rent_price / sale_price if it is the new full price, change_by or change_pct if they said raise/lower by it (the system works out the new price). If no number was given, ask for it.` }
        : ruleTranslated
        ? { error: "Not saved: write the rule in Arabic, in the admin's own words, and call this again." }
        : notSaid.length
        ? { error: `Not done: the admin did not write this number (${notSaid.join(", ")}). Use only the numbers in the admin's message, change_pct for a percentage, or use_calculated; or ask.` }
        : call.function.name === "set_viewing_hours" && ONE_LISTING(request)
        ? { error: "Not done yet: this tool changes the general hours of every property, and the admin named one. Each listing has its own days and hours: call edit_listing for it now with viewing_days, viewing_from and viewing_to (24-hour clock), only what they said." }
        : call.function.name === "set_agent" && stopsTooEarly(input, text)
        ? { error: "Not done, nothing was changed: the admin named a later day, and this would stop the agent from now on. Call set_agent again with from (when it starts; a whole day: 00:00) and until (when it ends; a whole day: 23:59)." }
        : call.function.name === "add_instruction" && CLOCK_RULE(text)
        ? { error: "Not saved: a rule can't make the agent stop at certain hours every day; it answers day and night. What you can do: switch it off now until a time, or once on a later day (set_agent with from and until), and it comes back by itself. Tell the admin that plainly in one or two sentences (that it can't be every day, and the one thing you offer), as a question they can answer with yes; never ask yourself a question and answer it; don't switch it off unless they say so." }
        : (wrongVisit = await wrongViewing(call.function.name, input, text, now))
        ? { error: wrongVisit }
        : call.function.name === "set_website_contact" && contactNotSaid(input, [text, ...history.filter((x) => x.role === "user").map((x) => String(x.content ?? "")).slice(-3)].join(" "), request)
        ? { error: `Not done, nothing was changed: ${contactNotSaid(input, [text, ...history.filter((x) => x.role === "user").map((x) => String(x.content ?? "")).slice(-3)].join(" "), request)}.` }
        : langRule
        ? { error: "Not saved: the agent always replies in each customer's own language (a fixed rule), so a rule can't force one language. Tell the admin that in their language (Omani style), and that nothing was saved." }
        : toldAlready ? { error: "Not sent again: this customer already got your message a moment ago. Tell the admin what was sent (the first text)." }
        : fakeDeal
        ? { error: "Not saved: a rule can't make the agent tell customers about a discount or offer, because the listings don't show it and it would be untrue. Tell the admin (in Arabic) to change the listing's price instead (e.g. 'غير سعر AQ-1001 إلى 180'), and that nothing was saved." }
        : call.function.name === "save_answer" && (fromAdmin < 0.5 || ASKS.test(text))
        ? { error: "Not saved: keep only what the admin states in this message, in their own words. If they asked something, answer them (saved_answers shows what is kept)." }
        : call.function.name === "save_answer" && answersNothingNamed(text, String(input.question ?? ""), lastBotText)
        ? { error: `Not saved: the admin did not say which question this answers, so never pick one yourself. Ask them in one line which question they mean${open.length ? ` and show the waiting ones: ${open.map((q) => `#${q.id}: ${q.question.slice(0, 120)}`).join(" | ")}` : ""}.` }
        : call.function.name === "answer_question" && !open.some((q) => q.id === Number(input.question_id)) && answersNothingNamed(text, "", lastBotText) && !new RegExp(`(?<!\\d)${Number(input.question_id)}(?!\\d)`).test(latinDigits(`${text} ${lastBotText}`))
        ? { error: `Not sent: that question is not waiting any more, and the admin did not say which one they mean. Ask them in one line${open.length ? `, and show the waiting ones: ${open.map((q) => `#${q.id}: ${q.question.slice(0, 120)}`).join(" | ")}` : ""}.` }
        : call.function.name === "answer_question" && fromAdmin < 0.3
        ? { error: "Not sent: the admin did not write this answer. Never answer a customer by yourself; only pass on the admin's own words when the admin is answering that question." }
        : await (deps.tool ? deps.tool(call.function.name, input, call.function.name === "set_listing_location" ? said : agreed, lang) : runAdminTool(call.function.name, input, { contactId, lang, download: deps.download, batch, said: call.function.name === "set_listing_location" ? said : agreed })).catch((error) => ({ error: (error as Error).message.slice(0, 120) }));
      done.push(call.function.name);
      if (call.function.name === "list_viewings") viewingsSeen = ((out as { viewings?: { id: number; time: string; customer: string; property: string }[] })?.viewings ?? []).slice(0, 8).map((v) => `#${v.id} ${v.time} ${v.customer} ${v.property}`).join("; ");
      if (/^(move|cancel)_viewing$/.test(call.function.name)) viewingsSeen = "";
      // Only what really went through counts as done (a refused rule was not saved).
      if (!(out && typeof out === "object" && "error" in out)) calls_made.push({ name: call.function.name, input });
      if (fakeDeal) dealRefused = true;
      const told = sourcedOn ? resultSources(call.function.name, out, ++toolNo) : [], failed = !!out && typeof out === "object" && ("error" in out || (out as { ok?: unknown }).ok === false);
      last = null; // (what was written before this result may be out of date)
      for (const x of told) { by.set(x.id, x); if (!ADMIN_READS.has(call.function.name) && !failed) okTools.add(x.id); }
      messages.push({ role: "tool", tool_call_id: call.id, content: sourcedOn ? showSources(told).slice(0, 16_000) : JSON.stringify(out).slice(0, 6000) });
    }
  }
  if (taught && !calls_made.some((c) => WRITES.includes(c.name))) { const kept = await keepTaught(); if (kept) return kept; }
  if (calls_made.some((c) => WRITES.includes(c.name))) return { reply: doneText(calls_made, lang), done, calls: calls_made };
  // Out of steps: never a bare "try again" (23 December, three times in a row). What stopped it, in the model's own plain words, or what we need.
  const why = await ask({ model, messages: [...messages, { role: "user", content: `(system) Stop using tools. Nothing was changed. In one or two short lines in ${lang === "ar" ? "Arabic (Omani)" : "English"}, plain text: tell the admin what is missing or not possible, from the tool results above only, and ask the one thing you need. Never "try again".` }], max_tokens: 1200, temperature: 0.2, provider: { require_parameters: true } })
    .then((r) => forWhatsApp(plainWords(String(r.choices?.[0]?.message?.content ?? "").trim()))).catch(() => "");
  const claims = /(^|[\s،.])(تم|تمت|غيرت|عدلت|حفظت|صلحت|done|changed|updated|saved)(?![\p{L}])/iu.test(why);
  const ok = why && !claims && !readLines(why) && !madeUpFact(why, { tools: messages.filter((x) => x.role === "tool").map((x) => String(x.content ?? "")).join(" "), said: [...history.map((x) => String(x.content ?? "")), text].join(" "), customer: "", rules: rulesText });
  return { reply: ok ? why : say("ما تم التغيير، ما فهمت بالضبط ايش أغير. قول لي أي عقار (اسمه أو رمزه) وايش تباه يصير، وأسويه لك.", "Nothing was changed: I didn't get exactly what to change. Tell me which listing (its name or code) and what it should be, and I'll do it."), done, calls: calls_made };
}

