-- Client feedback V2 (26 December 2026).
-- Per listing: is its price open to negotiation (empty = not decided yet, management is asked), breaks inside its viewing hours, our own notes,
-- and the texts, terms and prices of the offer it does not have now (rent or sale), kept for when it changes. Notes and breaks are never shown.
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "negotiable" boolean;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "viewing_breaks" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "internal_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "other_offer" jsonb;--> statement-breakpoint
-- What a description already says of it becomes the field.
UPDATE "properties" SET "negotiable" = false WHERE "negotiable" IS NULL AND ("description_ar" ~ 'غير قابل للتفاوض|السعر نهائي|السعر ثابت' OR "description_en" ~* 'non-negotiable|not negotiable|price is fixed|fixed price');--> statement-breakpoint
-- One list of areas, the one agreed with the client (src/lib/plan-locations.ts): same names in the CRM, on the website, in the search and for the
-- WhatsApp agent. An area we have already keeps its row (and its listings); the others are added; what is not in the list is switched off.
-- Points of the added ones: GeoNames (CC BY 4.0) and OpenStreetMap contributors (ODbL).
CREATE TEMP TABLE agreed_areas (slug text, ar text, en text, had text[], wilayat text, lat double precision, lng double precision) ON COMMIT DROP;--> statement-breakpoint
INSERT INTO agreed_areas VALUES
  ('sultan-haitham-city', 'مدينة السلطان هيثم', 'Sultan Haitham City', '{}', 'As Seeb', NULL, NULL),
  ('al-jifnain', 'الجفنين', 'Al Jifnain', '{al-jufnain}', 'As Seeb', 23.5262, 58.191),
  ('al-khoudh', 'الخوض', 'Al Khoudh', '{}', 'As Seeb', NULL, NULL),
  ('al-khuwair', 'الخوير', 'Al Khuwair', '{}', 'Bawshar', 23.5946, 58.4314),
  ('al-maabilah', 'المعبيلة', 'Al Maabilah', '{}', 'As Seeb', NULL, NULL),
  ('al-mawaleh', 'الموالح', 'Al Mawaleh', '{}', 'As Seeb', NULL, NULL),
  ('al-mouj', 'الموج', 'Al Mouj', '{}', 'As Seeb', 23.6284, 58.2658),
  ('al-bustan', 'البستان', 'Al Bustan', '{}', 'Muscat', 23.5728, 58.6098),
  ('al-hail', 'الحيل', 'Al Hail', '{}', 'As Seeb', 23.6405, 58.2221),
  ('as-sifah', 'السيفة', 'As Sifah', '{}', 'Muscat', 23.4305, 58.779),
  ('al-wattayah', 'الوطية', 'Al Wattayah', '{}', 'Muttrah', 23.6062, 58.5112),
  ('al-amerat', 'العامرات', 'Al Amerat', '{}', 'Al Amarat', 23.5224, 58.4987),
  ('al-ansab', 'الأنصب', 'Al Ansab', '{}', 'Bawshar', 23.538, 58.3545),
  ('al-azaiba', 'العذيبة', 'Al Azaiba', '{}', 'Bawshar', 23.6013, 58.3639),
  ('bar-al-jissah', 'بر الجصة', 'Bar Al Jissah', '{barr-al-jissah}', 'Muscat', 23.5496, 58.6392),
  ('bausher', 'بوشر', 'Bausher', '{bawshar}', 'Bawshar', 23.5777, 58.3998),
  ('darsait', 'دارسيت', 'Darsait', '{}', 'Muttrah', 23.6114, 58.5379),
  ('ghala', 'غلا', 'Ghala', '{}', 'Bawshar', 23.5322, 58.3824),
  ('al-ghubrah', 'الغبرة', 'Al Ghubrah', '{}', 'Bawshar', NULL, NULL),
  ('halban', 'حلبان', 'Halban', '{}', 'As Seeb', 23.5814, 58.0383),
  ('al-hamriyah', 'الحمرية', 'Al Hamriyah', '{}', 'Muttrah', 23.5787, 58.5462),
  ('madinat-sultan-qaboos', 'مدينة السلطان قابوس', 'Madinat Sultan Qaboos', '{}', 'Bawshar', 23.5988, 58.4549),
  ('al-manumah', 'المنومة', 'Al Manumah', '{}', 'As Seeb', 23.6997, 58.0732),
  ('al-misfah', 'المسفاة', 'Al Misfah', '{}', 'Bawshar', 23.477, 58.2821),
  ('muscat-hills', 'مسقط هيلز', 'Muscat Hills', '{}', 'Bawshar', 23.575, 58.299),
  ('muttrah', 'مطرح', 'Muttrah', '{}', 'Muttrah', 23.6178, 58.5572),
  ('qantab', 'قنتب', 'Qantab', '{}', 'Muscat', 23.5603, 58.6277),
  ('al-qurum', 'القرم', 'Al Qurum', '{}', 'Bawshar', NULL, NULL),
  ('ar-rusayl', 'الرسيل', 'Ar Rusayl', '{}', 'As Seeb', 23.5429, 58.1913),
  ('ruwi', 'روي', 'Ruwi', '{}', 'Muttrah', 23.5961, 58.5472),
  ('as-seeb', 'السيب', 'As Seeb', '{}', 'As Seeb', 23.6703, 58.1891),
  ('sidab', 'سداب', 'Sidab', '{}', 'Muscat', 23.6018, 58.5977),
  ('al-wadi-al-kabir', 'الوادي الكبير', 'Al Wadi Al Kabir', '{wadi-kabir}', 'Muttrah', 23.5752, 58.5707),
  ('yankit', 'ينكت', 'Yankit', '{}', 'Muscat', 23.5131, 58.701),
  ('yiti', 'يتي', 'Yiti', '{}', 'Muscat', 23.5334, 58.6667),
  ('other', 'أخرى', 'Other', '{}', NULL, NULL, NULL);--> statement-breakpoint
UPDATE "areas" SET "active" = false;--> statement-breakpoint
UPDATE "areas" AS a SET "name_ar" = g.ar, "name_en" = g.en, "active" = true, "lat" = COALESCE(a."lat", g.lat), "lng" = COALESCE(a."lng", g.lng),
  "wilayat_id" = COALESCE(a."wilayat_id", (SELECT w."id" FROM "wilayats" w WHERE w."name_en" = g.wilayat LIMIT 1))
  FROM agreed_areas g WHERE a."id" = (SELECT x."id" FROM "areas" x WHERE x."slug" = g.slug OR x."slug" = ANY (g.had) OR x."name_ar" = g.ar ORDER BY (x."slug" = g.slug) DESC, x."id" LIMIT 1);--> statement-breakpoint
INSERT INTO "areas" ("slug", "name_ar", "name_en", "wilayat_id", "lat", "lng", "active")
  SELECT g.slug, g.ar, g.en, (SELECT w."id" FROM "wilayats" w WHERE w."name_en" = g.wilayat LIMIT 1), g.lat, g.lng, true
  FROM agreed_areas g WHERE NOT EXISTS (SELECT 1 FROM "areas" a WHERE a."active" AND a."name_ar" = g.ar)
  ON CONFLICT ("slug") DO NOTHING;--> statement-breakpoint
-- Bausher (Al Bayda) is Bausher in the agreed list; the listing's own description says Al Bayda.
UPDATE "properties" SET "area_id" = (SELECT "id" FROM "areas" WHERE "active" AND "name_ar" = 'بوشر') WHERE "area_id" IN (SELECT "id" FROM "areas" WHERE "slug" = 'bawshar-al-bayda') AND EXISTS (SELECT 1 FROM "areas" WHERE "active" AND "name_ar" = 'بوشر');--> statement-breakpoint
UPDATE "projects" SET "area_id" = (SELECT "id" FROM "areas" WHERE "active" AND "name_ar" = 'بوشر') WHERE "area_id" IN (SELECT "id" FROM "areas" WHERE "slug" = 'bawshar-al-bayda') AND EXISTS (SELECT 1 FROM "areas" WHERE "active" AND "name_ar" = 'بوشر');--> statement-breakpoint
UPDATE "market_listings" SET "area_id" = (SELECT "id" FROM "areas" WHERE "active" AND "name_ar" = 'بوشر') WHERE "area_id" IN (SELECT "id" FROM "areas" WHERE "slug" = 'bawshar-al-bayda') AND EXISTS (SELECT 1 FROM "areas" WHERE "active" AND "name_ar" = 'بوشر');
