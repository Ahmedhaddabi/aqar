-- Marketing plans for property owners. This file is public: it holds only what customers may see.
-- Internal money (production, supplier fees, percentages) is entered in the admin and lives only in the database.
CREATE TABLE IF NOT EXISTS "marketing_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL UNIQUE,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"tagline_ar" text DEFAULT '' NOT NULL,
	"tagline_en" text DEFAULT '' NOT NULL,
	"public" boolean DEFAULT false NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"production_price" numeric(14, 3),
	"internal_note" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_channels" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL UNIQUE,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"public" boolean DEFAULT true NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"purpose" text DEFAULT 'both' NOT NULL,
	"modes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"currency" text DEFAULT 'OMR' NOT NULL,
	"listing_fee" numeric(14, 3),
	"sale_fee" numeric(14, 3),
	"rent_fee" numeric(14, 3),
	"vat_rate" numeric(5, 2) DEFAULT 0 NOT NULL,
	"vat_included" boolean DEFAULT true NOT NULL,
	"internal_note" text DEFAULT '' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_prices" (
	"id" serial PRIMARY KEY NOT NULL,
	"plan_key" text NOT NULL REFERENCES "marketing_plans"("key") ON UPDATE cascade ON DELETE cascade,
	"purpose" text NOT NULL,
	"days" integer NOT NULL,
	"total" numeric(14, 3) NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_prices_unique" UNIQUE("plan_key","purpose","days")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_terms" (
	"id" serial PRIMARY KEY NOT NULL,
	"purpose" text NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_terms_unique" UNIQUE("purpose","version")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_changes" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity" text NOT NULL,
	"entity_key" text NOT NULL,
	"summary" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"via" text DEFAULT 'admin' NOT NULL,
	"by_name" text DEFAULT '' NOT NULL,
	"batch" text,
	"undone_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE SEQUENCE IF NOT EXISTS "plan_order_number_seq" START WITH 1;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"number" text NOT NULL UNIQUE,
	"contact_id" integer NOT NULL REFERENCES "contacts"("id"),
	"request_id" integer REFERENCES "requests"("id") ON DELETE set null,
	"property_id" integer REFERENCES "properties"("id") ON DELETE set null,
	"invoice_id" integer REFERENCES "invoices"("id") ON DELETE set null,
	"renewal_of" integer REFERENCES "plan_orders"("id") ON DELETE set null,
	"plan_key" text NOT NULL,
	"purpose" text NOT NULL,
	"days" integer NOT NULL,
	"language" text DEFAULT 'ar' NOT NULL,
	"total" numeric(14, 3),
	"snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"stage" text DEFAULT 'new' NOT NULL,
	"stage_at" timestamp with time zone DEFAULT now() NOT NULL,
	"terms_id" integer REFERENCES "plan_terms"("id") ON DELETE set null,
	"consents" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"brief" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"details" jsonb,
	"details_at" timestamp with time zone,
	"price_advice" jsonb,
	"paid_at" timestamp with time zone,
	"match_until" timestamp with time zone,
	"live_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"close_reason" text,
	"available_confirmed_at" timestamp with time zone,
	"available_asked_at" timestamp with time zone,
	"internal_note" text DEFAULT '' NOT NULL,
	"idempotency_key" text UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plan_orders_stage_idx" ON "plan_orders" ("stage");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plan_orders_contact_idx" ON "plan_orders" ("contact_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_order_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL REFERENCES "plan_orders"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"public" boolean DEFAULT false NOT NULL,
	"by_name" text DEFAULT '' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plan_order_events_order_idx" ON "plan_order_events" ("order_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_order_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL REFERENCES "plan_orders"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"channel_key" text,
	"title_ar" text NOT NULL,
	"title_en" text NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_order_tasks_unique" UNIQUE("order_id","kind","channel_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL REFERENCES "plan_orders"("id") ON DELETE cascade,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"channels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_reports_unique" UNIQUE("order_id","from_date")
);
--> statement-breakpoint
INSERT INTO "marketing_plans" ("key","name_ar","name_en","tagline_ar","tagline_en","public","sort","features") VALUES
('basic','الأساسية','Basic','بداية واضحة للتسويق.','A clear start for your marketing.',true,1,
 '[{"id":"vertical-video","ar":"فيديو عمودي واحد","en":"One vertical video","public":true},{"id":"photos","ar":"صور عمودية وأفقية","en":"Vertical and horizontal photos","public":true},{"id":"ads","ar":"إدارة الإعلان وتأهيل الاستفسارات","en":"Ad management and enquiry qualification","public":true}]'::jsonb),
('advanced','المتقدمة','Advanced','انتشار أوسع وإنتاج أغنى.','Wider reach and richer production.',true,2,
 '[{"id":"videos","ar":"فيديو عمودي وأفقي","en":"Vertical and horizontal video","public":true},{"id":"photos","ar":"صور عمودية وأفقية","en":"Vertical and horizontal photos","public":true},{"id":"carousel-ai","ar":"Carousel + تحسين أو تصور AI","en":"Carousel + AI enhancement or visualisation","public":true},{"id":"ads","ar":"إدارة الإعلان وتأهيل الاستفسارات","en":"Ad management and enquiry qualification","public":true}]'::jsonb),
('premium','الاحترافية','Premium','إنتاج متكامل وانتشار أكبر.','Full production and the widest reach.',true,3,
 '[{"id":"all-advanced","ar":"كل مخرجات الباقة المتقدمة","en":"Everything in the Advanced package","public":true},{"id":"drone","ar":"تصوير جوي حسب التصاريح","en":"Drone filming, subject to permits","public":true},{"id":"lifestyle","ar":"Lifestyle / Model حسب الفكرة","en":"Lifestyle / model shoot, depending on the idea","public":true},{"id":"full","ar":"إنتاج متكامل وإدارة الإعلان","en":"Full production and ad management","public":true}]'::jsonb)
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "plan_channels" ("key","name_ar","name_en","public","active","purpose","modes","sort") VALUES
('meta','إنستغرام وفيسبوك','Instagram and Facebook',true,true,'both','{"basic":"paid","advanced":"paid","premium":"paid"}'::jsonb,1),
('opensooq','السوق المفتوح (OpenSooq)','OpenSooq',true,true,'both','{"basic":"paid","advanced":"paid","premium":"paid"}'::jsonb,2),
('snapchat','سناب شات','Snapchat',true,true,'both','{"basic":"organic","advanced":"paid","premium":"paid"}'::jsonb,3),
('youtube','يوتيوب','YouTube',true,true,'both','{"basic":"organic","advanced":"paid","premium":"paid"}'::jsonb,4),
('google','بحث Google','Google Search',true,true,'both','{"premium":"paid"}'::jsonb,5),
('omanreal','عمان ريل (Oman Real)','Oman Real',true,true,'sale','{"basic":"listing","advanced":"listing","premium":"listing"}'::jsonb,6),
('aqar','موقع عقار','AQAR website',true,true,'both','{"basic":"organic","advanced":"organic","premium":"organic"}'::jsonb,7),
('tiktok','تيك توك','TikTok',true,true,'both','{"basic":"organic","advanced":"organic","premium":"organic"}'::jsonb,8),
('x','إكس (X)','X',true,true,'both','{"basic":"organic","advanced":"organic","premium":"organic"}'::jsonb,9),
('dubizzle','دوبيزل (Dubizzle / OLX)','Dubizzle / OLX',true,true,'both','{"basic":"listing","advanced":"listing","premium":"listing"}'::jsonb,10),
('linkedin','لينكدإن','LinkedIn',false,true,'both','{}'::jsonb,11)
ON CONFLICT ("key") DO NOTHING;
