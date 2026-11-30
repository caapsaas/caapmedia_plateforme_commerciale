ALTER TABLE "orders"
  ADD COLUMN "apply_air" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "air_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
  ADD COLUMN "air_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN "apply_vat_withholding" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "vat_withholding_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
  ADD COLUMN "vat_withheld_amount" DECIMAL(15,2) NOT NULL DEFAULT 0;
ALTER TABLE "proformas"
  ADD COLUMN "apply_air" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "air_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
  ADD COLUMN "air_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN "apply_vat_withholding" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "vat_withholding_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
  ADD COLUMN "vat_withheld_amount" DECIMAL(15,2) NOT NULL DEFAULT 0;

-- Code des filiales existantes, déduit du nom comme deriveSubsidiaryCode().
WITH cleaned AS (
  SELECT "id", "created_order", REGEXP_REPLACE(
    UPPER(TRANSLATE(
      REGEXP_REPLACE("subsidiary_name", 'caap[[:space:]]*(media)?', '', 'gi'),
      'àâäçéèêëîïôöùûüÀÂÄÇÉÈÊËÎÏÔÖÙÛÜ',
      'aaaceeeeiioouuuAAACEEEEIIOOUUU'
    )), '[^A-Z0-9]', '', 'g') AS letters
  FROM (SELECT "id", "subsidiary_name", "id" AS "created_order" FROM "subsidiaries" WHERE "code" IS NULL) s
), bases AS (
  SELECT "id", "created_order",
    CASE WHEN LENGTH(letters) < 2 THEN 'FIL' ELSE LEFT(letters, 3) END AS base
  FROM cleaned
), ranked AS (
  SELECT "id", base, ROW_NUMBER() OVER (PARTITION BY base ORDER BY "created_order") AS rank
  FROM bases
)
UPDATE "subsidiaries" SET "code" = ranked.base || CASE WHEN ranked.rank = 1 THEN '' ELSE ranked.rank::text END
FROM ranked WHERE "subsidiaries"."id" = ranked."id";
