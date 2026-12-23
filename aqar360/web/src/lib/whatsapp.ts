// WhatsApp Business (Meta Cloud API). POST https://graph.facebook.com/{version}/{phone-number-id}/messages with
// "Authorization: Bearer <token>". Messages the business starts must use templates approved in WhatsApp Manager;
// free text is allowed only within 24 hours of the customer's last message (customer service window).
// Webhooks: GET verification (hub.mode / hub.verify_token / hub.challenge); POST signed with
// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(app secret, raw body).
import { createHmac, timingSafeEqual } from "node:crypto";

import { and, desc, eq, gt, inArray } from "drizzle-orm";

import { db } from "@/db";
import { activities, consents, contacts, outbox, requests, OPEN_STATUSES, settings, waMessages, waTemplates } from "@/db/schema";

import { integrationConfig } from "./integrations";
import { notify } from "./notify";

/** Keys from Admin → Integrations (or the server environment); empty while WhatsApp is off. */
export async function waConfig() {
  const c = await integrationConfig("whatsapp");
  return { token: c?.token ?? "", phoneNumberId: c?.phoneNumberId ?? "", appSecret: c?.appSecret ?? "", verifyToken: c?.verifyToken ?? "",
    version: c?.apiVersion || "v23.0" };
}
export const waReady = async () => { const c = await waConfig(); return !!(c.token && c.phoneNumberId); };

const digits = (phone: string) => phone.replace(/[^\d]/g, "");
/** Omani numbers may be saved with 8 digits; WhatsApp sends 968 + 8 digits. */
export const waDigits = (phone: string) => { const d = digits(phone); return d.length === 8 ? `968${d}` : d; };

export type WaAdmin = { /** digits only, with the country code, as WhatsApp sends them */ phone: string; name: string };
export const MAX_ADMINS = 10;
/** The admins' WhatsApp numbers as saved in Agent settings: one per line, the number and then the person's name. */
export function parseAdmins(value: unknown): WaAdmin[] {
  const out: WaAdmin[] = [];
  for (const line of String(value ?? "").split("\n")) {
    const text = line.replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
    const m = text.match(/^\s*(\+?[\d\s()-]+)(.*)$/);
    const phone = m ? waDigits(m[1].replace(/^\s*00/, "")) : "";
    if (phone.length >= 8 && phone.length <= 15 && !out.some((a) => a.phone === phone)) out.push({ phone, name: m![2].trim().slice(0, 60) });
  }
  return out.slice(0, MAX_ADMINS);
}
export const adminLines = (list: WaAdmin[]) => list.map((a) => `+${a.phone}${a.name ? ` ${a.name}` : ""}`).join("\n");
/** The people who run the agent from their own WhatsApp: their messages to the business number are orders and answers, not customer chats. */
export async function adminPhones() {
  const [row] = await db.select().from(settings).where(eq(settings.key, "waAdminPhone"));
  return parseAdmins(row?.value);
}

/** A file a customer sent (voice note, photo): Meta gives a short-lived link for the media id, which needs the token too. */
export async function downloadMedia(id: string): Promise<{ data: Buffer; mime: string } | null> {
  const c = await waConfig();
  if (!c.token) return null;
  try {
    const meta = await fetch(`https://graph.facebook.com/${c.version}/${encodeURIComponent(id)}`, { cache: "no-store", signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${c.token}` } });
    const info = (await meta.json().catch(() => ({}))) as { url?: string; mime_type?: string };
    if (!meta.ok || !info.url) return null;
    const file = await fetch(info.url, { cache: "no-store", signal: AbortSignal.timeout(30_000), headers: { Authorization: `Bearer ${c.token}` } });
    if (!file.ok) return null;
    const data = Buffer.from(await file.arrayBuffer());
    return data.length && data.length < 20_000_000 ? { data, mime: info.mime_type ?? file.headers.get("content-type") ?? "" } : null;
  } catch {
    return null;
  }
}
const WINDOW_MS = 24 * 3_600_000;

type SendResult = { ok: true; id: string } | { ok: false; error: string };

async function post(body: Record<string, unknown>): Promise<SendResult> {
  const c = await waConfig();
  try {
    const res = await fetch(`https://graph.facebook.com/${c.version}/${c.phoneNumberId}/messages`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...body }),
    });
    const json = await res.json().catch(() => ({}));
    const id = json?.messages?.[0]?.id;
    return res.ok && id ? { ok: true, id } : { ok: false, error: `${res.status} ${json?.error?.message ?? ""}`.trim().slice(0, 300) };
  } catch (error) {
    return { ok: false, error: `network ${(error as Error).message}`.slice(0, 300) };
  }
}

/** The approved template for one of our messages, with its variables filled in Meta's {{1}}, {{2}} order. */
export async function sendTemplate(phone: string, key: string, lang: "ar" | "en", vars: Record<string, string>): Promise<SendResult> {
  const [tpl] = await db.select().from(waTemplates).where(eq(waTemplates.key, key));
  if (!tpl?.enabled) return { ok: false, error: "no_template" };
  return post({ to: digits(phone), type: "template", template: { name: tpl.name, language: { code: lang },
    components: tpl.params.length ? [{ type: "body", parameters: tpl.params.map((p) => ({ type: "text", text: (vars[p] ?? "-").slice(0, 1000) })) }] : [] } });
}

/** Free text: only inside the 24-hour window after the customer's last message. */
export async function sendText(phone: string, text: string): Promise<SendResult> {
  return post({ to: digits(phone), type: "text", text: { body: text.slice(0, 4096), preview_url: true } });
}

/** A photo by its public https link (Meta downloads it); the caption shows under the photo. */
export async function sendImage(phone: string, link: string, caption?: string): Promise<SendResult> {
  return post({ to: digits(phone), type: "image", image: { link, ...(caption ? { caption: caption.slice(0, 1024) } : {}) } });
}

/** Blue ticks on the customer's message and "typing…" in their chat, shown until we reply or for about 25 seconds. Best effort. */
export async function showTyping(waId: string) {
  const c = await waConfig();
  if (!c.token || !c.phoneNumberId) return false;
  try {
    const res = await fetch(`https://graph.facebook.com/${c.version}/${c.phoneNumberId}/messages`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(8_000),
      headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: waId, typing_indicator: { type: "text" } }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function windowOpen(contactId: number) {
  const [last] = await db.select({ at: waMessages.createdAt }).from(waMessages)
    .where(and(eq(waMessages.contactId, contactId), eq(waMessages.direction, "in"))).orderBy(desc(waMessages.createdAt)).limit(1);
  return !!last && Date.now() - last.at.getTime() < WINDOW_MS;
}

export async function recordOut(contactId: number | null, phone: string, body: string, result: SendResult, userId: number | null = null,
  extra: { bot?: boolean; media?: { url: string; caption?: string }[] } = {}) {
  await db.insert(waMessages).values({ contactId, direction: "out", phone, body, waId: result.ok ? result.id : null,
    status: result.ok ? "sent" : "failed", error: result.ok ? null : result.error, userId, bot: extra.bot ?? false, media: extra.media ?? [] });
}

export async function validSignature(raw: string, header: string | null) {
  const { appSecret } = await waConfig();
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", appSecret).update(raw).digest("hex"));
  const given = Buffer.from(header.slice(7).toLowerCase());
  return expected.length === given.length && timingSafeEqual(expected, given);
}

type WebhookValue = {
  messages?: { from: string; id: string; timestamp?: string; type?: string; text?: { body?: string }; button?: { text?: string };
    interactive?: { button_reply?: { title?: string } }; audio?: { id?: string; mime_type?: string; voice?: boolean };
    location?: { latitude?: number; longitude?: number; name?: string; address?: string }; image?: { id?: string; caption?: string }; video?: { id?: string; caption?: string }; document?: { id?: string; caption?: string; filename?: string; mime_type?: string };
    context?: { id?: string } }[];
  contacts?: { profile?: { name?: string }; wa_id?: string }[];
  statuses?: { id: string; status: string; recipient_id?: string; errors?: { code?: number; title?: string; message?: string }[] }[];
};

/** What a voice note is stored as until it is transcribed; its media entry points at Meta's media id. */
export const VOICE_BODY = "[voice note]";
export const VOICE_URL = "wa-media:";

/** Older than this when it reaches us (Meta retried it, e.g. while the webhook was refusing it): saved, but the agent does not answer. */
const STALE_MS = 10 * 60_000;

const STOP = /^(stop|unsubscribe|ايقاف|إيقاف|الغاء|إلغاء|توقف)$/i;

/**
 * Incoming messages land on the customer's file (and their open request); delivery receipts update what we sent.
 * Returns the new customer messages the WhatsApp agent may answer (newest per customer), and the admin's messages
 * (from the admin numbers in Agent settings), which answer the agent's questions instead.
 */
export async function handleWebhook(payload: { entry?: { changes?: { field?: string; value?: WebhookValue }[] }[] }) {
  let handled = 0;
  const inbound = new Map<number, number>(); // contact → newest message id
  const admin: { contactId: number; messageId: number; text: string; replyTo: string | null }[] = [];
  const admins = new Set((await adminPhones()).map((a) => a.phone));
  for (const change of payload.entry?.flatMap((e) => e.changes ?? []) ?? []) {
    const v = change.value ?? {};
    for (const st of v.statuses ?? []) {
      const error = st.errors?.[0] ? `${st.errors[0].code ?? ""} ${st.errors[0].title ?? st.errors[0].message ?? ""}`.trim() : null;
      await db.update(waMessages).set({ status: st.status, error }).where(eq(waMessages.waId, st.id));
      if (["delivered", "read", "failed"].includes(st.status)) {
        await db.update(outbox).set({ status: st.status === "failed" ? "failed" : (st.status as "delivered" | "read"), ...(error ? { reason: error } : {}) })
          .where(eq(outbox.providerId, st.id));
      }
      handled++;
    }
    for (const m of v.messages ?? []) {
      const phone = `+${digits(m.from)}`;
      // A voice note is kept as a placeholder with Meta's media id; the agent transcribes it before answering.
      const voice = m.type === "audio" && m.audio?.id ? m.audio.id : null;
      const caption = m.image?.caption ?? m.video?.caption ?? m.document?.caption ?? "";
      const text = voice ? VOICE_BODY : m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title
        ?? (m.type === "image" ? `[photo]${caption ? ` ${caption}` : ""}` : m.type === "video" ? `[video]${caption ? ` ${caption}` : ""}`
          : m.type === "document" ? `[file] ${m.document?.filename ?? ""}`.trim() 
          // An admin's location pin reads as the map link it is, so a listing can be put there.
          : m.type === "location" && admins.has(digits(m.from)) && m.location?.latitude != null ? `${[m.location.name, m.location.address].filter(Boolean).join("، ")} https://www.google.com/maps?q=${m.location.latitude},${m.location.longitude}`.trim()
          : `[${m.type ?? "message"}]`);
      // From an admin's own number, a file (a project brochure) is kept by its media id so the agent can read it.
      const fromAdmin = admins.has(digits(m.from));
      const doc = fromAdmin && m.type === "document" && m.document?.id ? m.document : null;
      // Photos from the admin are kept too: they become a new listing's photos when the admin asks.
      const photo = fromAdmin && m.type === "image" && m.image?.id ? m.image.id : null;
      const media = voice ? [{ url: `${VOICE_URL}${voice}`, caption: "voice" }]
        : doc ? [{ url: `${VOICE_URL}${doc.id}`, caption: `document:${(doc.filename ?? "file").slice(0, 120)}|${doc.mime_type ?? ""}` }]
        : photo ? [{ url: `${VOICE_URL}${photo}`, caption: "photo" }] : [];
      const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
      let [contact] = await db.select().from(contacts).where(eq(contacts.phone, phone)).limit(1);
      if (!contact) [contact] = await db.insert(contacts).values({ name: name || phone, phone, source: "WhatsApp" }).returning();
      // Meta's own time for the message: a delivery Meta retried hours later keeps its real time and gets no automatic answer.
      const sentAt = m.timestamp && Number(m.timestamp) > 0 ? new Date(Number(m.timestamp) * 1000) : new Date();
      const stale = Date.now() - sentAt.getTime() > STALE_MS;
      const inserted = await db.insert(waMessages).values({ contactId: contact.id, direction: "in", phone, body: text, waId: m.id, media,
        ...(stale ? { createdAt: sentAt } : {}) }).onConflictDoNothing().returning();
      if (!inserted.length) continue; // Meta retries: the same message is stored once
      if (fromAdmin) {
        // The admin talking to the agent: not a customer chat, no notification.
        if (!stale) admin.push({ contactId: contact.id, messageId: inserted[0].id, text, replyTo: m.context?.id ?? null });
        handled++;
        continue;
      }
      if (!stale) inbound.set(contact.id, inserted[0].id);
      const [open] = await db.select().from(requests).where(and(eq(requests.contactId, contact.id), inArray(requests.status, [...OPEN_STATUSES])))
        .orderBy(desc(requests.updatedAt)).limit(1);
      await db.insert(activities).values({ requestId: open?.id ?? null, contactId: contact.id, type: "whatsapp", body: `⬅ ${text}`, done: true });
      if (STOP.test(text.trim())) {
        // Opt-out on WhatsApp is immediate for every purpose (strategy F.4).
        await db.insert(consents).values(["request_updates", "match_alerts", "marketing"].map((purpose) => ({ contactId: contact.id,
          purpose: purpose as "request_updates", channel: "whatsapp", granted: false, source: "whatsapp_stop", evidence: `"${text}" ${m.id}` })));
      }
      await notify({ userIds: [open?.assignedTo], app: "crm", roles: open?.assignedTo ? ["admin"] : ["admin", "manager"] },
        { kind: "whatsapp_in", title: `${contact.name}: ${text.slice(0, 80)}`, href: `/admin/whatsapp/${contact.id}`, key: `wa_in:${m.id}` });
      handled++;
    }
  }
  return { handled, inbound: [...inbound].map(([contactId, messageId]) => ({ contactId, messageId })), admin };
}

/** Conversations for the inbox: customers with WhatsApp messages, newest first. */
export async function conversations(limit = 100) {
  const rows = await db.select({ m: waMessages, c: contacts }).from(waMessages).innerJoin(contacts, eq(waMessages.contactId, contacts.id))
    .where(gt(waMessages.createdAt, new Date(Date.now() - 180 * 86_400_000))).orderBy(desc(waMessages.createdAt)).limit(2000);
  // Rows are newest first: unread = customer messages after our last reply.
  const seen = new Map<number, { contact: typeof contacts.$inferSelect; last: typeof waMessages.$inferSelect; unread: number; replied: boolean }>();
  for (const { m, c } of rows) {
    if (m.status === "draft" || m.status === "discarded") continue; // the agent's unsent drafts are not replies
    const entry = seen.get(c.id) ?? { contact: c, last: m, unread: 0, replied: false };
    seen.set(c.id, entry);
    if (m.direction === "out") entry.replied = true;
    else if (!entry.replied) entry.unread++;
  }
  return [...seen.values()].slice(0, limit);
}
