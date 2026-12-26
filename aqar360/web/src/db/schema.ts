// Database schema (Postgres). Simple, flat tables; Arabic and English text side by side.
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn, bigserial, boolean, date, doublePrecision, index, integer, jsonb, numeric, pgSequence, pgTable, primaryKey, serial, text, timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const money = (name: string) => numeric(name, { precision: 14, scale: 3, mode: "number" });

// ---- Staff and login -----------------------------------------------------------------------------------------
export const ROLES = ["admin", "manager", "agent"] as const;
export type Role = (typeof ROLES)[number];
// Like Frappe's apps: CRM (customers and sales), ERP (money and operations), HR (team, payroll, hiring).
export const APPS = ["crm", "erp", "hr"] as const;
export type AppKey = (typeof APPS)[number];

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<Role>().notNull().default("agent"),
  active: boolean("active").notNull().default(true),
  language: text("language").$type<"ar" | "en">().notNull().default("ar"),
  apps: text("apps").array().$type<AppKey[]>().notNull().default(sql`'{crm}'::text[]`), // apps this person can open
  mfaSecret: text("mfa_secret"), // two-step sign-in key, encrypted with AUTH_SECRET
  mfaEnabled: boolean("mfa_enabled").notNull().default(false),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  receivesRequests: boolean("receives_requests").notNull().default(false), // in the fair rotation for new website requests
  commissionPct: doublePrecision("commission_pct").notNull().default(0), // share of our income on their deals (Performance page)
  areaIds: integer("area_ids").array().notNull().default(sql`'{}'::int[]`), // areas they cover (fair rotation prefers them)
  calendarKey: text("calendar_key").unique(), // private calendar subscription link (/api/calendar/<key>.ics); reset to revoke
  createdAt: created(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // SHA-256 of the cookie token; the token itself is never stored
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
});

// ---- Geography -------------------------------------------------------------------------------------------------
export const wilayats = pgTable("wilayats", {
  id: serial("id").primaryKey(),
  governorateEn: text("governorate_en").notNull(),
  governorateAr: text("governorate_ar").notNull(),
  nameEn: text("name_en").notNull(),
  nameAr: text("name_ar").notNull(),
});

export const areas = pgTable("areas", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  nameEn: text("name_en").notNull(),
  nameAr: text("name_ar").notNull(),
  wilayatId: integer("wilayat_id").references(() => wilayats.id),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  boundary: jsonb("boundary").$type<GeoJSON.Polygon | GeoJSON.MultiPolygon | null>(),
  active: boolean("active").notNull().default(true),
});

// ---- Website content -------------------------------------------------------------------------------------------
export type Faq = { questionAr: string; answerAr: string; questionEn: string; answerEn: string };

export const pages = pgTable("pages", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  type: text("type").notNull(), // Area Guide, Buying Guide, Renting Guide, Market Insight, FAQ, ...
  titleAr: text("title_ar").notNull(),
  titleEn: text("title_en").notNull(),
  summaryAr: text("summary_ar").notNull().default(""),
  summaryEn: text("summary_en").notNull().default(""),
  bodyAr: text("body_ar").notNull().default(""),
  bodyEn: text("body_en").notNull().default(""),
  factsAr: text("facts_ar").notNull().default(""), // "Label: value" per line
  factsEn: text("facts_en").notNull().default(""),
  faqs: jsonb("faqs").$type<Faq[]>().notNull().default([]),
  sources: text("sources"),
  areaId: integer("area_id").references(() => areas.id),
  published: boolean("published").notNull().default(false),
  lastReviewed: date("last_reviewed"),
  updatedAt: updated(),
});

export const services = pgTable("services", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameEn: text("name_en").notNull(),
  nameAr: text("name_ar").notNull(),
  scopeEn: text("scope_en").notNull().default(""),
  scopeAr: text("scope_ar").notNull().default(""),
  price: money("price"),
  public: boolean("public").notNull().default(true),
  sort: integer("sort").notNull().default(0),
  slaHours: integer("sla_hours").notNull().default(48), // delivery time after the shoot (strategy §8.3)
  revisions: integer("revisions").notNull().default(2), // revision rounds included
});

// ---- Listings: projects, properties and units -----------------------------------------------------------------
export const AVAILABILITY = ["active", "limited", "paused", "sold_out"] as const;
export const PROPERTY_STATUS = ["available", "reserved", "sold", "rented", "hidden"] as const;

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  nameEn: text("name_en").notNull(),
  nameAr: text("name_ar").notNull().default(""),
  developer: text("developer").notNull().default(""),
  category: text("category").notNull().default("Residential"),
  areaId: integer("area_id").references(() => areas.id),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  constructionStatus: text("construction_status"), // Pre-Launch | Under Construction | Ready
  handover: date("handover"),
  priceFrom: money("price_from"),
  priceTo: money("price_to"),
  paymentPlanEn: text("payment_plan_en").notNull().default(""),
  paymentPlanAr: text("payment_plan_ar").notNull().default(""),
  descriptionEn: text("description_en").notNull().default(""),
  descriptionAr: text("description_ar").notNull().default(""),
  foreignOwnership: boolean("foreign_ownership").notNull().default(false),
  availability: text("availability").$type<(typeof AVAILABILITY)[number]>().notNull().default("active"),
  public: boolean("public").notNull().default(false),
  verified: boolean("verified").notNull().default(false),
  coverImage: text("cover_image"),
  brochure: text("brochure"),
  createdAt: created(),
  updatedAt: updated(),
});

export const projectUnitTypes = pgTable("project_unit_types", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // "2 Bedrooms", "Penthouse", ...
  bedrooms: integer("bedrooms"),
  sizeFrom: doublePrecision("size_from"),
  sizeTo: doublePrecision("size_to"),
  priceFrom: money("price_from"),
  priceTo: money("price_to"),
  available: integer("available"), // typed count, used when the project has no unit records
  sort: integer("sort").notNull().default(0),
});

export const propertyCodes = pgSequence("property_code_seq", { startWith: 1 });

export const REST_PAYMENTS = ["cheques", "transfer", "monthly", "cash", "agreed"] as const;
/** A property for sale/rent, or a unit inside a project (projectId set). */
/** What belongs to one offer of a listing (its rent or its sale). */
export type OfferPart = { offer: "rent" | "sale"; price: number | null; lowest: number | null; negotiable: boolean | null; descriptionAr: string; descriptionEn: string; termsAr: string; termsEn: string; internalNote: string };
export const properties = pgTable("properties", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  title: text("title").notNull().default(""), // internal; customers see title_ar / title_en, or "type in area" when those are empty
  titleAr: text("title_ar").notNull().default(""),
  titleEn: text("title_en").notNull().default(""),
  kind: text("kind").notNull(), // Apartment, Villa, Land, Office, ...
  purpose: text("purpose").$type<"sale" | "rent" | "sale_or_rent">().notNull().default("sale"),
  salePrice: money("sale_price"),
  rentPrice: money("rent_price"),
  // Internal: the lowest the team may accept. Staff and the admins' WhatsApp only; never the website, never a customer.
  lowestRent: money("lowest_rent"),
  lowestSale: money("lowest_sale"),
  // Is the price open to negotiation? false: the agent says kindly that it is fixed; true: the chat goes to management; null: not decided yet, management is asked.
  negotiable: boolean("negotiable"),
  internalNote: text("internal_note").notNull().default(""), // our own notes on this offer: staff only
  otherOffer: jsonb("other_offer").$type<OfferPart | null>(), // price, texts and terms of the offer it does not have now (a rent that was for sale before)
  bedrooms: integer("bedrooms"),
  bathrooms: integer("bathrooms"),
  sizeSqm: doublePrecision("size_sqm"),
  furnished: text("furnished"), // Furnished, Semi-furnished, Unfurnished
  areaId: integer("area_id").references(() => areas.id),
  projectId: integer("project_id").references(() => projects.id),
  unitNumber: text("unit_number"),
  floor: integer("floor"),
  unitType: text("unit_type"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  showExactLocation: boolean("show_exact_location").notNull().default(false),
  status: text("status").$type<(typeof PROPERTY_STATUS)[number]>().notNull().default("available"),
  public: boolean("public").notNull().default(false),
  verified: boolean("verified").notNull().default(false),
  ownerName: text("owner_name"),
  ownerPhone: text("owner_phone"),
  descriptionEn: text("description_en").notNull().default(""),
  descriptionAr: text("description_ar").notNull().default(""),
  coverImage: text("cover_image"),
  mediaLinks: text("media_links").notNull().default(""), // links of VIDEOS (Instagram reels, YouTube…), one per line, shown on the property page
  mapUrl: text("map_url").notNull().default(""), // the Google Maps link given for its place; customers get it when there is no exact point
  photoLinks: text("photo_links").notNull().default(""), // links of photos (Instagram posts…), one per line, shown on the property page too
  // When this one can be seen: for the team and the WhatsApp agent, never on the website. Empty = the hours in Settings.
  viewingDays: text("viewing_days").notNull().default(""), // "0,1,2,3,4", 0 = Sunday
  viewingStart: integer("viewing_start"),
  viewingEnd: integer("viewing_end"),
  viewingBreaks: text("viewing_breaks").notNull().default(""), // hours inside them nobody may come: "13-16,19-20"
  viewingByTeam: boolean("viewing_by_team").notNull().default(false), // no free booking: our team agrees each time (e.g. with the tenant)
  viewingNoteAr: text("viewing_note_ar").notNull().default(""),
  viewingNoteEn: text("viewing_note_en").notNull().default(""),
  // Contract terms of a rent. Empty = 12 months, the first month in advance, the rest by cheques.
  contractMinMonths: integer("contract_min_months"),
  advanceMonths: integer("advance_months"),
  restPayment: text("rest_payment").$type<(typeof REST_PAYMENTS)[number] | "">().notNull().default(""),
  termsAr: text("terms_ar").notNull().default(""), // anything more, one per line
  termsEn: text("terms_en").notNull().default(""),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("properties_project_idx").on(t.projectId), index("properties_area_idx").on(t.areaId)]);

export const images = pgTable("images", {
  id: serial("id").primaryKey(),
  ownerType: text("owner_type").$type<"project" | "property">().notNull(),
  ownerId: integer("owner_id").notNull(),
  url: text("url").notNull(),
  captionEn: text("caption_en"),
  captionAr: text("caption_ar"),
  sort: integer("sort").notNull().default(0),
}, (t) => [index("images_owner_idx").on(t.ownerType, t.ownerId)]);

/** "Add by photos": what was read from the photos for our own records only (owner, deed and plot numbers). Never shown to customers or given to the agent. */
export const propertyIntakes = pgTable("property_intakes", {
  id: serial("id").primaryKey(),
  propertyId: integer("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }),
  photos: integer("photos").notNull().default(0),
  fieldsRead: integer("fields_read").notNull().default(0),
  fieldsTotal: integer("fields_total").notNull().default(0),
  details: jsonb("details").$type<Record<string, string>>().notNull().default({}),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index("property_intakes_property_idx").on(t.propertyId)]);

// ---- Customers and requests (CRM) ----------------------------------------------------------------------------
export const contacts = pgTable("contacts", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone"), // +968XXXXXXXX
  email: text("email"), // lowercase
  language: text("language").$type<"ar" | "en">().notNull().default("ar"),
  notes: text("notes").notNull().default(""),
  source: text("source"), // first contact: Website, Phone call, Walk-in, WhatsApp, Instagram, Referral, ...
  referralCode: text("referral_code").unique(), // the customer's own "invite a friend" link (/r/CODE), made on first use
  idNumber: text("id_number"), // civil ID / passport number, when staff need it for a contract
  nationality: text("nationality"),
  idExpiry: date("id_expiry"),
  address: text("address").notNull().default(""), // printed on invoices
  vatNumber: text("vat_number").notNull().default(""), // the customer's own VAT number (companies), printed on invoices
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("contacts_phone_idx").on(t.phone), index("contacts_email_idx").on(t.email)]);

export const CONSENT_PURPOSES = ["request_updates", "match_alerts", "marketing"] as const;
/** Append-only: the latest row for a contact, purpose and channel is what counts. */
export const consents = pgTable("consents", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  purpose: text("purpose").$type<(typeof CONSENT_PURPOSES)[number]>().notNull(),
  channel: text("channel").notNull(), // email | whatsapp | phone | all
  granted: boolean("granted").notNull(),
  source: text("source").notNull(), // website_form | self_update | staff
  evidence: text("evidence"),
  createdAt: created(),
}, (t) => [index("consents_contact_idx").on(t.contactId)]);

export const REQUEST_KINDS = ["search", "listing", "consulting"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
export const REQUEST_STATUSES = ["new", "contacted", "working", "viewing", "offer", "won", "closed"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const OPEN_STATUSES = ["new", "contacted", "working", "viewing", "offer"] as const;

export const requestNumbers = pgSequence("request_number_seq", { startWith: 1 });

/** Everything that comes from the website, in one inbox: searches, owner listings and consulting requests. */
export const requests = pgTable("requests", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(), // REQ-2026-00001
  kind: text("kind").$type<RequestKind>().notNull(),
  subtype: text("subtype"), // Buy/Rent, Sell/Let/Content Only/Market Project, client goal
  status: text("status").$type<RequestStatus>().notNull().default("new"),
  contactId: integer("contact_id").notNull().references(() => contacts.id),
  assignedTo: integer("assigned_to").references(() => users.id),
  propertyType: text("property_type"),
  areaIds: integer("area_ids").array().notNull().default(sql`'{}'::int[]`),
  budgetMin: money("budget_min"),
  budgetMax: money("budget_max"),
  bedroomsMin: integer("bedrooms_min"),
  timing: text("timing"),
  notes: text("notes").notNull().default(""),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}), // the other form answers
  preferredChannel: text("preferred_channel"),
  language: text("language").$type<"ar" | "en">().notNull().default("ar"),
  interestProjectId: integer("interest_project_id").references(() => projects.id),
  interestPropertyId: integer("interest_property_id").references(() => properties.id),
  sourceChannel: text("source_channel"),
  sourcePage: text("source_page"),
  attribution: jsonb("attribution").$type<Record<string, string>>().notNull().default({}),
  alertsPaused: boolean("alerts_paused").notNull().default(false),
  referredBy: integer("referred_by").references((): AnyPgColumn => contacts.id, { onDelete: "set null" }), // customer whose link brought this request
  expiresOn: date("expires_on"),
  firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
  closedReason: text("closed_reason"),
  selfTokenHash: text("self_token_hash"),
  idempotencyKey: text("idempotency_key").unique(),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("requests_status_idx").on(t.status), index("requests_contact_idx").on(t.contactId),
  index("requests_assigned_idx").on(t.assignedTo)]);

export const ACTIVITY_TYPES = ["note", "call", "whatsapp", "email", "follow_up", "viewing", "status", "system"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** The timeline: notes, calls, follow-ups and viewings (with a date), status changes. */
export const activities = pgTable("activities", {
  id: serial("id").primaryKey(),
  requestId: integer("request_id").references(() => requests.id, { onDelete: "cascade" }),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => users.id),
  type: text("type").$type<ActivityType>().notNull(),
  body: text("body").notNull().default(""),
  dueAt: timestamp("due_at", { withTimezone: true }), // follow-ups and viewings
  done: boolean("done").notNull().default(false),
  result: text("result"), // viewing outcome: interested | not_suitable | wants_alternatives | no_show
  propertyId: integer("property_id").references(() => properties.id), // the property a viewing is for
  source: text("source"), // "online" when the customer booked the viewing from the portal
  createdAt: created(),
}, (t) => [index("activities_request_idx").on(t.requestId), index("activities_contact_idx").on(t.contactId),
  index("activities_due_idx").on(t.dueAt)]);

export type Liked = "yes" | "partly" | "no";
/** What a customer said after a viewing: keeps their taste, and goes (without their name) into the owner's monthly report. */
export const viewingFeedback = pgTable("viewing_feedback", {
  id: serial("id").primaryKey(),
  activityId: integer("activity_id").notNull().unique().references(() => activities.id, { onDelete: "cascade" }),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  propertyId: integer("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }),
  askedAt: timestamp("asked_at", { withTimezone: true }),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  liked: text("liked").$type<Liked>(),
  reasons: text("reasons").notNull().default(""),
  notes: text("notes").notNull().default(""),
  improve: text("improve").notNull().default(""), // what they think should be better
  wants: text("wants").notNull().default(""), // what they look for instead
  said: text("said").notNull().default(""), // their own words, for us only
  createdAt: created(),
}, (t) => [index("viewing_feedback_property_idx").on(t.propertyId), index("viewing_feedback_contact_idx").on(t.contactId)]);

// ---- Matching and offers ---------------------------------------------------------------------------------------
export const MATCH_STATUSES = ["suggested", "approved", "sent", "rejected", "withdrawn"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

/** A property, unit or project unit type suggested for a request. Staff approve before the customer hears of it. */
export const matches = pgTable("matches", {
  id: serial("id").primaryKey(),
  requestId: integer("request_id").notNull().references(() => requests.id, { onDelete: "cascade" }),
  propertyId: integer("property_id").references(() => properties.id, { onDelete: "cascade" }),
  unitTypeId: integer("unit_type_id").references(() => projectUnitTypes.id, { onDelete: "cascade" }),
  key: text("key").notNull().unique(), // request:property or request:unitType, one row per pair
  score: integer("score").notNull(),
  matchType: text("match_type").$type<"within" | "near" | "interest">().notNull(),
  price: money("price"),
  reasons: jsonb("reasons").$type<string[]>().notNull().default([]),
  warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
  status: text("status").$type<MatchStatus>().notNull().default("suggested"),
  decidedBy: integer("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("matches_request_idx").on(t.requestId)]);

export const OFFER_STATUSES = ["submitted", "countered", "accepted", "rejected", "withdrawn"] as const;
export const offers = pgTable("offers", {
  id: serial("id").primaryKey(),
  requestId: integer("request_id").notNull().references(() => requests.id, { onDelete: "cascade" }),
  propertyId: integer("property_id").references(() => properties.id),
  amount: money("amount").notNull(),
  counterAmount: money("counter_amount"),
  status: text("status").$type<(typeof OFFER_STATUSES)[number]>().notNull().default("submitted"),
  notes: text("notes").notNull().default(""),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
  updatedAt: updated(),
});

// ---- Money: quotes, invoices, payments, expenses -----------------------------------------------------------------
export const invoiceNumbers = pgSequence("invoice_number_seq", { startWith: 1 });
export const quoteNumbers = pgSequence("quote_number_seq", { startWith: 1 });
export type InvoiceLine = { description: string; qty: number; unitPrice: number; serviceCode?: string | null; passThrough?: boolean };
export const INVOICE_STATUSES = ["draft", "sent", "partly_paid", "paid", "cancelled", "accepted", "declined"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** Quotes (kind = quote) and invoices share one table; an accepted quote becomes an invoice. */
export const invoices = pgTable("invoices", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(), // INV-2026-00001 / QUO-2026-00001
  kind: text("kind").$type<"quote" | "invoice">().notNull(),
  contactId: integer("contact_id").notNull().references(() => contacts.id),
  requestId: integer("request_id").references(() => requests.id),
  propertyId: integer("property_id").references(() => properties.id), // the property the work is for, printed on the bill
  quoteId: integer("quote_id"),
  status: text("status").$type<InvoiceStatus>().notNull().default("draft"),
  issueDate: date("issue_date").notNull(),
  dueDate: date("due_date"),
  lines: jsonb("lines").$type<InvoiceLine[]>().notNull().default([]),
  // subtotal (all lines) − discount (on our fees only) + VAT (on our fees after discount; client media money has no VAT) = total.
  subtotal: money("subtotal").notNull().default(0),
  discount: money("discount").notNull().default(0),
  vatRate: numeric("vat_rate", { precision: 5, scale: 2, mode: "number" }).notNull().default(0), // percent, fixed when the invoice is made
  vatTotal: money("vat_total").notNull().default(0),
  total: money("total").notNull().default(0),
  passThroughTotal: money("pass_through_total").notNull().default(0), // client media money: not revenue
  notes: text("notes").notNull().default(""),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("invoices_contact_idx").on(t.contactId)]);

export const PAYMENT_METHODS = ["bank", "cash", "card", "cheque", "online", "refund"] as const; // refund rows are negative
export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  invoiceId: integer("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  amount: money("amount").notNull(),
  method: text("method").$type<(typeof PAYMENT_METHODS)[number]>().notNull(),
  reference: text("reference").notNull().default(""),
  paidOn: date("paid_on").notNull(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

export const PAYMENT_PROVIDERS = ["thawani", "paymob"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];
/** One online checkout attempt for an invoice (Thawani session or Paymob intention). Paid attempts create a payments row once. */
export const onlinePayments = pgTable("online_payments", {
  id: serial("id").primaryKey(),
  invoiceId: integer("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  provider: text("provider").$type<PaymentProvider>().notNull(),
  reference: text("reference").notNull().unique(), // ours, sent as client_reference_id / special_reference
  providerRef: text("provider_ref"), // Thawani session_id / Paymob intention id
  amount: money("amount").notNull(),
  status: text("status").$type<"pending" | "paid" | "failed" | "cancelled">().notNull().default("pending"),
  checkoutUrl: text("checkout_url"),
  transactionId: text("transaction_id"),
  live: boolean("live").notNull().default(false),
  raw: jsonb("raw").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: created(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
}, (t) => [index("online_payments_invoice_idx").on(t.invoiceId)]);

export const EXPENSE_CATEGORIES = ["rent", "salaries", "marketing", "photography", "transport", "utilities", "government",
  "office", "software", "other"] as const;
export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  spentOn: date("spent_on").notNull(),
  category: text("category").$type<(typeof EXPENSE_CATEGORIES)[number]>().notNull(),
  description: text("description").notNull().default(""),
  amount: money("amount").notNull(),
  paidFrom: text("paid_from").$type<"bank" | "petty_cash" | "card">().notNull(),
  vendor: text("vendor").notNull().default(""),
  receiptUrl: text("receipt_url"),
  planOrderId: integer("plan_order_id").references((): AnyPgColumn => planOrders.id, { onDelete: "set null" }), // a cost of one marketing order
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
});

// ---- Messages ----------------------------------------------------------------------------------------------------
export const messageTemplates = pgTable("message_templates", {
  id: serial("id").primaryKey(),
  key: text("key").notNull(), // received, match_sent, viewing_reminder, still_searching, request_expiring, payment_reminder
  language: text("language").$type<"ar" | "en">().notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: updated(),
}, (t) => [index("message_templates_key_idx").on(t.key, t.language)]);

/** Every message the system sends (or would send without a provider), once per idempotency key. */
export const outbox = pgTable("outbox", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  templateKey: text("template_key").notNull(),
  channel: text("channel").notNull().default("email"),
  recipient: text("recipient"),
  subject: text("subject").notNull().default(""),
  body: text("body").notNull().default(""),
  status: text("status").$type<"sent" | "failed" | "skipped" | "delivered" | "read">().notNull(),
  reason: text("reason"),
  providerId: text("provider_id"), // e.g. the WhatsApp message id, to follow delivered / read
  contactId: integer("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  requestId: integer("request_id").references(() => requests.id, { onDelete: "set null" }),
  createdAt: created(),
});

// ---- HR ----------------------------------------------------------------------------------------------------------
export const employees = pgTable("employees", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  name: text("name").notNull(),
  jobTitle: text("job_title").notNull().default(""),
  phone: text("phone"),
  email: text("email"),
  nationality: text("nationality").notNull().default(""),
  idNumber: text("id_number").notNull().default(""),
  idExpiry: date("id_expiry"),
  passportExpiry: date("passport_expiry"),
  visaExpiry: date("visa_expiry"),
  joinDate: date("join_date"),
  basicSalary: money("basic_salary").notNull().default(0),
  allowances: money("allowances").notNull().default(0),
  annualLeaveDays: integer("annual_leave_days").notNull().default(30),
  active: boolean("active").notNull().default(true),
  notes: text("notes").notNull().default(""),
  createdAt: created(),
});

export const LEAVE_TYPES = ["annual", "sick", "unpaid", "emergency", "other"] as const;
export const leaves = pgTable("leaves", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  type: text("type").$type<(typeof LEAVE_TYPES)[number]>().notNull(),
  fromDate: date("from_date").notNull(),
  toDate: date("to_date").notNull(),
  days: integer("days").notNull(),
  status: text("status").$type<"pending" | "approved" | "rejected">().notNull().default("pending"),
  notes: text("notes").notNull().default(""),
  decidedBy: integer("decided_by").references(() => users.id),
  createdAt: created(),
});

export const payrollRuns = pgTable("payroll_runs", {
  id: serial("id").primaryKey(),
  month: text("month").notNull().unique(), // YYYY-MM
  status: text("status").$type<"draft" | "paid">().notNull().default("draft"),
  paidOn: date("paid_on"),
  createdAt: created(),
});
export const payslips = pgTable("payslips", {
  id: serial("id").primaryKey(),
  runId: integer("run_id").notNull().references(() => payrollRuns.id, { onDelete: "cascade" }),
  employeeId: integer("employee_id").notNull().references(() => employees.id),
  basic: money("basic").notNull(),
  allowances: money("allowances").notNull().default(0),
  deductions: money("deductions").notNull().default(0),
  net: money("net").notNull(),
  notes: text("notes").notNull().default(""),
});

/** Company documents that expire: trade licence, office lease, insurance, municipality permits. */
export const renewals = pgTable("renewals", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull().default("other"),
  expiresOn: date("expires_on").notNull(),
  notes: text("notes").notNull().default(""),
  done: boolean("done").notNull().default(false),
  createdAt: created(),
});

// ---- Careers and suppliers -----------------------------------------------------------------------------------------
export const jobs = pgTable("jobs", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  titleEn: text("title_en").notNull(),
  titleAr: text("title_ar").notNull().default(""),
  descriptionEn: text("description_en").notNull().default(""),
  descriptionAr: text("description_ar").notNull().default(""),
  location: text("location").notNull().default("Muscat"),
  employmentType: text("employment_type").notNull().default("Full-time"),
  published: boolean("published").notNull().default(false),
  closesOn: date("closes_on"),
  createdAt: created(),
});

/** Job applications and supplier sign-ups from the website (kind tells which). */
// Hiring stages (applicant tracking lite) and supplier stages (strategy §10) share one status column.
export const JOB_STAGES = ["new", "screening", "interview", "offer", "hired", "rejected"] as const;
export const SUPPLIER_STAGES = ["new", "verified", "approved", "active", "suspended", "rejected"] as const;
export type ApplicationStatus = (typeof JOB_STAGES)[number] | (typeof SUPPLIER_STAGES)[number] | "reviewing" | "shortlisted";
export const applications = pgTable("applications", {
  id: serial("id").primaryKey(),
  kind: text("kind").$type<"job" | "supplier">().notNull(),
  jobId: integer("job_id").references(() => jobs.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  phone: text("phone"),
  email: text("email"),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  fileUrl: text("file_url"), // CV or company profile
  status: text("status").$type<ApplicationStatus>().notNull().default("new"),
  notes: text("notes").notNull().default(""),
  idempotencyKey: text("idempotency_key").unique(),
  createdAt: created(),
});

// ---- Settings and audit ----------------------------------------------------------------------------------------
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

/** Append-only: who did what, when. Never stores passwords. */
export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  userId: integer("user_id").references(() => users.id),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  via: text("via").$type<"admin" | "whatsapp" | "website" | "system">().notNull().default("system"), // where the change was made
  byName: text("by_name").notNull().default(""), // who made it when it is not a signed-in staff member (the admin's WhatsApp)
  said: text("said"), // the WhatsApp message that asked for it
}, (t) => [index("audit_log_at_idx").on(t.at)]);

// ---- Service jobs (content production and other services sold): one job per service line --------------------
export const JOB_STATUSES = ["new", "scheduled", "in_progress", "waiting_client", "review", "completed", "cancelled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const jobNumbers = pgSequence("job_number_seq", { startWith: 1 });
export const serviceJobs = pgTable("service_jobs", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(), // JOB-2026-00001
  contactId: integer("contact_id").notNull().references(() => contacts.id),
  requestId: integer("request_id").references(() => requests.id, { onDelete: "set null" }),
  invoiceId: integer("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  propertyId: integer("property_id").references(() => properties.id, { onDelete: "set null" }),
  serviceCode: text("service_code"),
  title: text("title").notNull(),
  status: text("status").$type<JobStatus>().notNull().default("new"),
  assignedTo: integer("assigned_to").references(() => users.id),
  supplierId: integer("supplier_id").references(() => applications.id, { onDelete: "set null" }),
  supplierCost: money("supplier_cost"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  dueAt: timestamp("due_at", { withTimezone: true }),
  slaHours: integer("sla_hours").notNull().default(48),
  pausedAt: timestamp("paused_at", { withTimezone: true }), // the SLA clock stops while waiting on the client
  brief: jsonb("brief").$type<Record<string, string>>(),
  briefAt: timestamp("brief_at", { withTimezone: true }),
  deliverables: jsonb("deliverables").$type<{ label: string; url: string; at: string }[]>().notNull().default([]),
  revisionsAllowed: integer("revisions_allowed").notNull().default(2),
  revisionsUsed: integer("revisions_used").notNull().default(0),
  price: money("price"), // what the customer pays for this job (from the invoice line): margin = price - supplier cost
  rating: integer("rating"), // supplier performance 1-5, given when the job is completed
  ratingNote: text("rating_note"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  notes: text("notes").notNull().default(""),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("service_jobs_status_idx").on(t.status), index("service_jobs_contact_idx").on(t.contactId)]);

export const jobEvents = pgTable("job_events", {
  id: serial("id").primaryKey(),
  jobId: integer("job_id").notNull().references(() => serviceJobs.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => users.id),
  kind: text("kind").$type<"status" | "note" | "brief" | "delivery" | "approved" | "changes" | "system">().notNull(),
  body: text("body").notNull().default(""),
  createdAt: created(),
}, (t) => [index("job_events_job_idx").on(t.jobId)]);

// ---- Document vault: files attached to a customer, property, request, job, employee or project --------------
export const DOC_OWNERS = ["contact", "property", "request", "job", "employee", "project"] as const;
export type DocOwner = (typeof DOC_OWNERS)[number];
export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  ownerType: text("owner_type").$type<DocOwner>().notNull(),
  ownerId: integer("owner_id").notNull(),
  title: text("title").notNull(),
  category: text("category").notNull().default("other"),
  url: text("url").notNull(),
  mime: text("mime").notNull().default(""),
  size: integer("size").notNull().default(0),
  shared: boolean("shared").notNull().default(false), // visible to the customer in their portal
  uploadedBy: integer("uploaded_by").references(() => users.id),
  createdAt: created(),
}, (t) => [index("documents_owner_idx").on(t.ownerType, t.ownerId)]);

// ---- Notification center (staff) --------------------------------------------------------------------------------
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  href: text("href"),
  key: text("key").unique(), // the same event never notifies twice
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.readAt)]);

// ---- Staff expense claims: paid from own pocket → approval → reimbursement (strategy §9.4) --------------------
export const CLAIM_STATUSES = ["pending", "approved", "rejected", "reimbursed"] as const;
export const expenseClaims = pgTable("expense_claims", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  spentOn: date("spent_on").notNull(),
  category: text("category").$type<(typeof EXPENSE_CATEGORIES)[number]>().notNull(),
  amount: money("amount").notNull(),
  description: text("description").notNull(),
  receiptUrl: text("receipt_url"),
  status: text("status").$type<(typeof CLAIM_STATUSES)[number]>().notNull().default("pending"),
  decidedBy: integer("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionNote: text("decision_note").notNull().default(""),
  reimbursedOn: date("reimbursed_on"),
  expenseId: integer("expense_id").references(() => expenses.id, { onDelete: "set null" }),
  createdAt: created(),
});

// ---- Approval engine: refunds and other sensitive money actions wait for an admin (strategy §26.3) ------------
export const APPROVAL_KINDS = ["refund"] as const;
export const approvals = pgTable("approvals", {
  id: serial("id").primaryKey(),
  kind: text("kind").$type<(typeof APPROVAL_KINDS)[number]>().notNull(),
  invoiceId: integer("invoice_id").references(() => invoices.id, { onDelete: "cascade" }),
  amount: money("amount").notNull(),
  reason: text("reason").notNull(),
  method: text("method").notNull().default("bank"),
  status: text("status").$type<"pending" | "approved" | "rejected">().notNull().default("pending"),
  requestedBy: integer("requested_by").notNull().references(() => users.id),
  decidedBy: integer("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionNote: text("decision_note").notNull().default(""),
  createdAt: created(),
});

// ---- Recurring expenses (rent, internet, software, licences): a reminder when due, recorded in one click --------
export const recurringExpenses = pgTable("recurring_expenses", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category").$type<(typeof EXPENSE_CATEGORIES)[number]>().notNull(),
  amount: money("amount").notNull(),
  paidFrom: text("paid_from").$type<"bank" | "petty_cash" | "card">().notNull().default("bank"),
  everyMonths: integer("every_months").notNull().default(1), // 1 monthly, 3 quarterly, 12 yearly
  nextDue: date("next_due").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
});

// ---- Knowledge base: procedures, prices, policies and answers for staff (strategy §26.6) ---------------------
export const kbArticles = pgTable("kb_articles", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull().default("procedure"), // procedure | prices | policy | faq | template
  body: text("body").notNull().default(""), // plain text
  roles: text("roles").array().$type<Role[]>().notNull().default(sql`'{admin,manager,agent}'::text[]`), // who can read it
  effectiveFrom: date("effective_from"),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: updated(),
  createdAt: created(),
});

// ---- WhatsApp (Meta Cloud API): template mapping and the conversation history per customer ---------------------
/** Our message (template key) → the template approved in WhatsApp Manager, with the variables in Meta's {{1}}, {{2}} order. */
export const waTemplates = pgTable("wa_templates", {
  key: text("key").primaryKey(), // received, match_sent, viewing_reminder, ...
  name: text("name").notNull(), // template name in WhatsApp Manager
  params: text("params").array().$type<string[]>().notNull().default(sql`'{}'::text[]`), // e.g. {name,number,link}
  enabled: boolean("enabled").notNull().default(false),
  updatedAt: updated(),
});

export const waMessages = pgTable("wa_messages", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").references(() => contacts.id, { onDelete: "cascade" }),
  direction: text("direction").$type<"in" | "out">().notNull(),
  waId: text("wa_id").unique(), // WhatsApp message id
  phone: text("phone").notNull(),
  body: text("body").notNull().default(""),
  status: text("status").notNull().default("received"), // out: sent | delivered | read | failed; in: received
  error: text("error"),
  userId: integer("user_id").references(() => users.id), // staff who replied
  bot: boolean("bot").notNull().default(false), // written by the WhatsApp agent (status "draft" = waiting for staff approval)
  media: jsonb("media").$type<{ url: string; caption?: string }[]>().notNull().default([]), // photos sent with (or after) the text
  createdAt: created(),
}, (t) => [index("wa_messages_contact_idx").on(t.contactId)]);

export type WaPreferences = { purpose?: "buy" | "rent"; kind?: string; areaIds?: number[]; budgetMin?: number; budgetMax?: number;
  bedrooms?: number; notes?: string; /** what they said of the places they saw, newest last */ taste?: string[] };
/** The WhatsApp agent's memory per customer: paused (a person took over) and what they are looking for. */
export const waBot = pgTable("wa_bot", {
  contactId: integer("contact_id").primaryKey().references(() => contacts.id, { onDelete: "cascade" }),
  paused: boolean("paused").notNull().default(false),
  pausedReason: text("paused_reason"),
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  preferences: jsonb("preferences").$type<WaPreferences>().notNull().default({}),
  language: text("language").$type<"ar" | "en">(),
  updatedAt: updated(),
});

export const AGENT_QUESTION_STATUSES = ["open", "answered", "sent", "failed", "closed"] as const;
/** A question the WhatsApp agent could not answer, sent to the admin; the admin's answer goes back to the customer. */
export const agentQuestions = pgTable("agent_questions", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  propertyCode: text("property_code"),
  question: text("question").notNull(), // the customer's question, in their words
  summary: text("summary").notNull().default(""), // context for the admin (what the customer wants)
  status: text("status").$type<(typeof AGENT_QUESTION_STATUSES)[number]>().notNull().default("open"),
  answer: text("answer"), // what the admin said
  replyText: text("reply_text"), // what the customer was sent
  answeredBy: integer("answered_by").references(() => users.id),
  answeredContactId: integer("answered_contact_id").references(() => contacts.id, { onDelete: "set null" }), // the admin who answered on WhatsApp
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  scope: text("scope").$type<"property" | "all" | "none">(), // the admin's choice 1 / 2 / 3 for saving the answer
  adminWaId: text("admin_wa_id"), // the WhatsApp messages that asked the admins, ids separated by spaces (a reply to one answers this question)
  createdAt: created(),
}, (t) => [index("agent_questions_status_idx").on(t.status)]);

/** Answers the admin approved for the agent to use again: for one property or for all. */
export const agentKnowledge = pgTable("agent_knowledge", {
  id: serial("id").primaryKey(),
  scope: text("scope").$type<"property" | "all">().notNull(),
  propertyCode: text("property_code"),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  active: boolean("active").notNull().default(true),
  approvedBy: integer("approved_by").references(() => users.id),
  questionId: integer("question_id").references(() => agentQuestions.id, { onDelete: "set null" }),
  createdAt: created(),
});

/** Properties a customer saved (❤) from the suggestions in the portal: a buying signal for the agent. */
export const savedProperties = pgTable("saved_properties", {
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  propertyId: integer("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.contactId, t.propertyId] })]);

/** Map views of a public property, one row per property and Muscat day (shown to the owner in the portal). */
export const propertyViews = pgTable("property_views", {
  propertyId: integer("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  count: integer("count").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.propertyId, t.day] })]);

/** Website chat limits: messages per visitor (hashed IP) and in total per Muscat day. */
export const chatUsage = pgTable("chat_usage", {
  day: date("day").notNull(),
  key: text("key").notNull(), // "all" or the hashed visitor IP
  count: integer("count").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.day, t.key] })]);

/** Customer reviews after a won deal or a completed job; shown on the website only if the customer allowed it and staff approved. */
export const reviews = pgTable("reviews", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  ref: text("ref").notNull(), // what was reviewed: request:<id> or job:<id> (one review each)
  rating: integer("rating").notNull(), // 1-5
  comment: text("comment").notNull().default(""),
  publish: boolean("publish").notNull().default(false), // the customer allows showing it with their first name
  approved: boolean("approved").notNull().default(false), // staff chose to show it on the website
  createdAt: created(),
}, (t) => [index("reviews_contact_idx").on(t.contactId), uniqueIndex("reviews_contact_ref_idx").on(t.contactId, t.ref)]);

export const AGREEMENT_STATUSES = ["draft", "sent", "signed", "declined", "cancelled"] as const;
export const agreementNumbers = pgSequence("agreement_number_seq", { startWith: 1 });
/** Agreements signed online: the exact text is fixed when sent (SHA-256), the signature, name, time and device are kept. */
export const agreements = pgTable("agreements", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(), // AGR-2026-00001
  contactId: integer("contact_id").notNull().references(() => contacts.id),
  requestId: integer("request_id").references(() => requests.id, { onDelete: "set null" }),
  propertyId: integer("property_id").references(() => properties.id, { onDelete: "set null" }),
  template: text("template"),
  title: text("title").notNull(),
  body: text("body").notNull(),
  bodyHash: text("body_hash"), // set when sent; signing checks the text is unchanged
  status: text("status").$type<(typeof AGREEMENT_STATUSES)[number]>().notNull().default("draft"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  signedAt: timestamp("signed_at", { withTimezone: true }),
  signerName: text("signer_name"),
  signature: text("signature"), // PNG data URL of the drawn signature
  signerIpHash: text("signer_ip_hash"),
  signerAgent: text("signer_agent"),
  declineReason: text("decline_reason"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("agreements_contact_idx").on(t.contactId)]);

/** Monthly targets per person (Performance page); empty means no target for that measure. */
export const targets = pgTable("targets", {
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  month: text("month").notNull(), // YYYY-MM (Muscat)
  won: integer("won"),
  viewings: integer("viewings"),
  income: money("income"),
}, (t) => [primaryKey({ columns: [t.userId, t.month] })]);

/**
 * A land plot from its croquis (كروكي): the corner points as written (UTM, WGS 84 or PSD93) and the outline converted
 * to WGS 84 for the map. Staff choose whether it shows on the public map.
 */
export const plots = pgTable("plots", {
  id: serial("id").primaryKey(),
  propertyId: integer("property_id").unique().references(() => properties.id, { onDelete: "cascade" }),
  plotNumber: text("plot_number"),
  block: text("block"), // square / block number on the croquis
  location: text("location"), // wilayat / village as written
  landUse: text("land_use"), // residential, commercial, agricultural, ...
  statedAreaSqm: doublePrecision("stated_area_sqm"), // area printed on the croquis
  crs: text("crs").notNull().default("wgs84_utm40"),
  points: jsonb("points").$type<{ label?: string; e: number; n: number }[]>().notNull(),
  polygon: jsonb("polygon").$type<[number, number][]>().notNull(), // [lng, lat] ring, WGS 84
  centerLat: doublePrecision("center_lat").notNull(),
  centerLng: doublePrecision("center_lng").notNull(),
  areaSqm: doublePrecision("area_sqm").notNull(), // from the corner points
  public: boolean("public").notNull().default(false),
  documentId: integer("document_id").references(() => documents.id, { onDelete: "set null" }), // the croquis file (private)
  notes: text("notes").notNull().default(""),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
  updatedAt: updated(),
});

/** OpenStreetMap places around a point (schools, hospitals, …), cached per ~1 km grid cell to respect the free API. */
export const nearbyCache = pgTable("nearby_cache", {
  key: text("key").primaryKey(), // "lat,lng" rounded to 2 decimals
  data: jsonb("data").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Commission paid out to a person for a month (Performance page: earned − paid = still due). */
export const commissionPayouts = pgTable("commission_payouts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  month: text("month").notNull(), // YYYY-MM the commission was earned
  amount: money("amount").notNull(),
  paidOn: date("paid_on").notNull(),
  note: text("note").notNull().default(""),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: created(),
}, (t) => [index("commission_payouts_user_idx").on(t.userId, t.month)]);

// ---- Customer accounts (website "Log in / Create account") ------------------------------------------------------
/**
 * A customer's own login. It shows a customer record (requests, viewings, invoices) only once ownership is proven:
 * an emailed code, a private link we sent them, or staff confirming them. Until then contactId stays empty.
 */
export const customerAccounts = pgTable("customer_accounts", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").unique(), // lowercase
  phone: text("phone").unique(), // +968XXXXXXXX
  passwordHash: text("password_hash").notNull(),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  contactId: integer("contact_id").unique().references(() => contacts.id, { onDelete: "set null" }),
  linkedVia: text("linked_via"), // email_code | private_link | staff | new_request
  language: text("language").$type<"ar" | "en">().notNull().default("ar"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: created(),
  updatedAt: updated(),
});

export const customerSessions = pgTable("customer_sessions", {
  id: text("id").primaryKey(), // SHA-256 of the cookie token
  accountId: integer("account_id").notNull().references(() => customerAccounts.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
}, (t) => [index("customer_sessions_account_idx").on(t.accountId)]);

/** One-time codes (verify email, reset password): only a hash is stored; 15 minutes, 5 tries. */
export const customerCodes = pgTable("customer_codes", {
  id: serial("id").primaryKey(),
  accountId: integer("account_id").notNull().references(() => customerAccounts.id, { onDelete: "cascade" }),
  purpose: text("purpose").$type<"verify_email" | "reset_password">().notNull(),
  codeHash: text("code_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("customer_codes_account_idx").on(t.accountId, t.purpose)]);

// ---- The built-in agent: web pages it reads, ads it found, suggestions waiting for a person -------------------------
/** A page an admin chose for the agent to read, after confirming the site allows it. */
export const agentSources = pgTable("agent_sources", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url").notNull().unique(),
  active: boolean("active").notNull().default(true),
  confirmedBy: integer("confirmed_by").references(() => users.id, { onDelete: "set null" }), // the admin who confirmed permission
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastStatus: text("last_status"), // ok | empty | robots | blocked | error | ai_limit
  lastDetail: text("last_detail"),
  lastFound: integer("last_found").notNull().default(0),
  kind: text("kind").$type<"listings" | "projects">().notNull().default("listings"), // ads, or new projects (developers, news, government)
  createdAt: created(),
});

/** Public ads found on those pages: no names, phone numbers or emails are stored. */
export const marketListings = pgTable("market_listings", {
  id: serial("id").primaryKey(),
  sourceId: integer("source_id").notNull().references(() => agentSources.id, { onDelete: "cascade" }),
  url: text("url").notNull().unique(),
  title: text("title").notNull().default(""),
  kind: text("kind"),
  purpose: text("purpose").$type<"sale" | "rent">(),
  areaId: integer("area_id").references(() => areas.id, { onDelete: "set null" }),
  price: money("price"),
  previousPrice: money("previous_price"),
  bedrooms: integer("bedrooms"),
  sizeSqm: doublePrecision("size_sqm"),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  priceChangedAt: timestamp("price_changed_at", { withTimezone: true }),
}, (t) => [index("market_listings_area_idx").on(t.areaId, t.kind, t.purpose)]);

/** Market Radar: projects seen on developer, news and government pages, or in brochures sent to the admin chat.
 *  "Announced" is never "licensed to sell": stage is what the source says, and confidence says how sure we are. */
export const marketProjects = pgTable("market_projects", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(), // name + developer, normalised: one row per project however often it is seen
  sourceId: integer("source_id").references(() => agentSources.id, { onDelete: "set null" }),
  origin: text("origin").notNull().default(""), // the source's name, or "brochure: file.pdf"
  url: text("url"),
  name: text("name").notNull(),
  developer: text("developer"),
  location: text("location"),
  areaId: integer("area_id").references(() => areas.id, { onDelete: "set null" }),
  stage: text("stage").notNull().default("unknown"), // concept | announced | approved | off_plan | construction | completed | paused | cancelled | unknown
  previousStage: text("previous_stage"),
  delivery: text("delivery"),
  previousDelivery: text("previous_delivery"),
  priceFrom: money("price_from"),
  units: text("units"),
  foreignOwnership: text("foreign_ownership"), // yes | no | unknown (as the source claims, not verified)
  facts: text("facts").notNull().default(""),
  missing: text("missing").notNull().default(""),
  confidence: text("confidence").notNull().default("low"), // low | medium | high
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  changedAt: timestamp("changed_at", { withTimezone: true }),
});

/** One thing the agent noticed. Nothing happens until a person presses a button; a dismissed one never comes back. */
export const agentSuggestions = pgTable("agent_suggestions", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  kind: text("kind").notNull(),
  status: text("status").$type<"new" | "done" | "dismissed" | "expired">().notNull().default("new"),
  score: integer("score").notNull().default(0),
  data: jsonb("data").$type<Record<string, string | number | string[] | null>>().notNull().default({}),
  requestId: integer("request_id").references(() => requests.id, { onDelete: "cascade" }),
  propertyId: integer("property_id").references(() => properties.id, { onDelete: "cascade" }),
  listingId: integer("listing_id").references(() => marketListings.id, { onDelete: "cascade" }),
  decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("agent_suggestions_status_idx").on(t.status, t.score)]);

export const agentRuns = pgTable("agent_runs", {
  id: serial("id").primaryKey(),
  trigger: text("trigger").notNull(), // daily | manual | hourly
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  stats: jsonb("stats").$type<Record<string, number>>().notNull().default({}),
});

// ---- Marketing plans for property owners (client brief V5) --------------------------------------------------------
// Customers only ever see what lib/plans.ts → publicPlans() returns. Production prices, supplier fees and notes are internal.
export const PLAN_KEYS = ["basic", "advanced", "premium"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
export const PLAN_PURPOSES = ["sale", "rent"] as const;
export type PlanPurpose = (typeof PLAN_PURPOSES)[number];
export const PLAN_DAYS = [30, 60, 90] as const;
/** paid = we pay for ads there; listing = a listing that may carry a fee; organic = free post; custom = quoted separately, never public. */
export const CHANNEL_MODES = ["paid", "listing", "organic", "custom", "none"] as const;
export type ChannelMode = (typeof CHANNEL_MODES)[number];
export type PlanFeature = { id: string; ar: string; en: string; public: boolean };

export const marketingPlans = pgTable("marketing_plans", {
  id: serial("id").primaryKey(),
  key: text("key").$type<PlanKey>().notNull().unique(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  taglineAr: text("tagline_ar").notNull().default(""),
  taglineEn: text("tagline_en").notNull().default(""),
  public: boolean("public").notNull().default(false),
  sort: integer("sort").notNull().default(0),
  features: jsonb("features").$type<PlanFeature[]>().notNull().default([]),
  productionPrice: money("production_price"), // internal, one time
  internalNote: text("internal_note").notNull().default(""),
  updatedAt: updated(),
});

export const planChannels = pgTable("plan_channels", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  public: boolean("public").notNull().default(true),
  active: boolean("active").notNull().default(true),
  purpose: text("purpose").$type<"both" | PlanPurpose>().notNull().default("both"),
  modes: jsonb("modes").$type<Partial<Record<PlanKey, ChannelMode>>>().notNull().default({}),
  // Internal supplier fees per 30 days (listing fee + promotion fee for the purpose).
  currency: text("currency").$type<"OMR" | "USD">().notNull().default("OMR"),
  listingFee: money("listing_fee"),
  saleFee: money("sale_fee"),
  rentFee: money("rent_fee"),
  vatRate: numeric("vat_rate", { precision: 5, scale: 2, mode: "number" }).notNull().default(0),
  vatIncluded: boolean("vat_included").notNull().default(true),
  internalNote: text("internal_note").notNull().default(""),
  sort: integer("sort").notNull().default(0),
  updatedAt: updated(),
});

/** The final price of a package for one purpose and period. Customers see it only when `published`. */
export const planPrices = pgTable("plan_prices", {
  id: serial("id").primaryKey(),
  planKey: text("plan_key").$type<PlanKey>().notNull().references(() => marketingPlans.key, { onDelete: "cascade", onUpdate: "cascade" }),
  purpose: text("purpose").$type<PlanPurpose>().notNull(),
  days: integer("days").notNull(),
  total: money("total").notNull(),
  published: boolean("published").notNull().default(false),
  approvedBy: text("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  updatedAt: updated(),
}, (t) => [uniqueIndex("plan_prices_unique").on(t.planKey, t.purpose, t.days)]);

/** The marketing agreement (sale or rent). A draft is never shown to customers; approving one retires the version before it. */
export const planTerms = pgTable("plan_terms", {
  id: serial("id").primaryKey(),
  purpose: text("purpose").$type<PlanPurpose>().notNull(),
  version: integer("version").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  status: text("status").$type<"draft" | "approved" | "retired">().notNull().default("draft"),
  approvedBy: text("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [uniqueIndex("plan_terms_unique").on(t.purpose, t.version)]);

/** Every change to plans, prices, platforms and money settings, with the row before and after, so it can be undone. */
export const planChanges = pgTable("plan_changes", {
  id: serial("id").primaryKey(),
  entity: text("entity").$type<"plan" | "channel" | "price" | "money" | "terms">().notNull(),
  entityKey: text("entity_key").notNull(),
  summary: text("summary").notNull(),
  before: jsonb("before").$type<Record<string, unknown> | null>(),
  after: jsonb("after").$type<Record<string, unknown> | null>(),
  via: text("via").$type<"admin" | "whatsapp">().notNull().default("admin"),
  byName: text("by_name").notNull().default(""),
  batch: text("batch"), // changes made together (one save, one WhatsApp message) are undone together
  undoneAt: timestamp("undone_at", { withTimezone: true }),
  createdAt: created(),
});

export const ORDER_STAGES = ["new", "awaiting_payment", "details", "review", "matching", "production", "live", "paused", "done", "cancelled"] as const;
export type OrderStage = (typeof ORDER_STAGES)[number];
export const planOrderNumbers = pgSequence("plan_order_number_seq", { startWith: 1 });

export type PlanProposal = { note: string; validUntil: string; by: string; reportId?: number | null; sentAt?: string; told?: boolean; viewedAt?: string };
export const planOrders = pgTable("plan_orders", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(), // AQ-O-0001
  contactId: integer("contact_id").notNull().references(() => contacts.id),
  requestId: integer("request_id").references(() => requests.id, { onDelete: "set null" }),
  propertyId: integer("property_id").references(() => properties.id, { onDelete: "set null" }),
  invoiceId: integer("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  renewalOf: integer("renewal_of").references((): AnyPgColumn => planOrders.id, { onDelete: "set null" }),
  planKey: text("plan_key").$type<PlanKey>().notNull(),
  purpose: text("purpose").$type<PlanPurpose>().notNull(),
  days: integer("days").notNull(),
  language: text("language").$type<"ar" | "en">().notNull().default("ar"),
  total: money("total"), // the agreed final price; later price changes never touch it
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull().default({}), // what the customer was shown when ordering
  stage: text("stage").$type<OrderStage>().notNull().default("new"),
  stageAt: timestamp("stage_at", { withTimezone: true }).notNull().defaultNow(),
  termsId: integer("terms_id").references(() => planTerms.id, { onDelete: "set null" }),
  consents: jsonb("consents").$type<Record<string, unknown>>().notNull().default({}),
  brief: jsonb("brief").$type<Record<string, unknown>>().notNull().default({}), // the short form
  details: jsonb("details").$type<Record<string, unknown> | null>(), // the full form after payment
  detailsAt: timestamp("details_at", { withTimezone: true }),
  priceAdvice: jsonb("price_advice").$type<{ low: number; high: number; note?: string; sentAt?: string; choice?: "suggested" | "keep"; chosen?: number; chosenAt?: string } | null>(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  matchUntil: timestamp("match_until", { withTimezone: true }), // end of the 24-hour check with our own customers
  liveAt: timestamp("live_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  closeReason: text("close_reason"),
  availableConfirmedAt: timestamp("available_confirmed_at", { withTimezone: true }),
  availableAskedAt: timestamp("available_asked_at", { withTimezone: true }),
  budget: money("budget"), // internal: what the platforms should cost for the whole period, fixed with the price
  filesUrl: text("files_url"), // the finished files, for the owner to download
  filesAt: timestamp("files_at", { withTimezone: true }), // when the owner was told; available for 3 months
  internalNote: text("internal_note").notNull().default(""),
  proposal: jsonb("proposal").$type<PlanProposal | null>(), // set when staff offered the order to the owner, null when the owner ordered it
  idempotencyKey: text("idempotency_key").unique(),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("plan_orders_stage_idx").on(t.stage), index("plan_orders_contact_idx").on(t.contactId)]);

export const planOrderEvents = pgTable("plan_order_events", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => planOrders.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  body: text("body").notNull().default(""),
  public: boolean("public").notNull().default(false), // the owner sees it on their order page
  byName: text("by_name").notNull().default(""),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: created(),
}, (t) => [index("plan_order_events_order_idx").on(t.orderId)]);

/** Things a person ticks off: start or stop each platform, shoot, edit, quality check. */
export const planOrderTasks = pgTable("plan_order_tasks", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => planOrders.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"produce" | "start" | "stop">().notNull(),
  channelKey: text("channel_key"),
  titleAr: text("title_ar").notNull(),
  titleEn: text("title_en").notNull(),
  doneAt: timestamp("done_at", { withTimezone: true }),
  doneBy: text("done_by"),
  ref: text("ref"), // the campaign or listing number on that platform
  note: text("note"), // e.g. why it could not be stopped yet
  checkOn: date("check_on"), // look again on this day
  createdAt: created(),
}, (t) => [uniqueIndex("plan_order_tasks_unique").on(t.orderId, t.kind, t.channelKey)]);

export type ReportChannel = { key: string; reach?: number; views?: number; clicks?: number; messages?: number };
export const planReports = pgTable("plan_reports", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => planOrders.id, { onDelete: "cascade" }),
  fromDate: date("from_date").notNull(),
  toDate: date("to_date").notNull(),
  channels: jsonb("channels").$type<ReportChannel[]>().notNull().default([]), // numbers copied from each platform by staff
  note: text("note").notNull().default(""),
  published: boolean("published").notNull().default(false),
  createdAt: created(),
}, (t) => [uniqueIndex("plan_reports_unique").on(t.orderId, t.fromDate)]);
