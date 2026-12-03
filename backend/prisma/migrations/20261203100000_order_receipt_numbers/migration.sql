-- AlterTable
ALTER TABLE "financial_transactions" ADD COLUMN "receipt_number" VARCHAR(40);

-- CreateIndex
CREATE UNIQUE INDEX "financial_transactions_receipt_number_key" ON "financial_transactions"("receipt_number");

-- Numérote les encaissements de commandes existants, par filiale et par année (heure de Douala).
WITH numbered AS (
  SELECT ft."id", ft."subsidiary_id", dated."year",
         ROW_NUMBER() OVER (
           PARTITION BY ft."subsidiary_id", dated."year"
           ORDER BY ft."transaction_date", ft."id"
         ) AS "seq"
  FROM "financial_transactions" ft
  JOIN "orders" o ON o."id" = ft."related_document_id"
  CROSS JOIN LATERAL (
    SELECT EXTRACT(YEAR FROM (ft."transaction_date" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Douala')::int AS "year"
  ) dated
  WHERE ft."financial_transaction_type" = 'RECETTE'
)
UPDATE "financial_transactions" ft
SET "receipt_number" = 'RC-' || COALESCE(s."code", 'FIL') || '-' || n."year" || '-' || LPAD(n."seq"::text, 6, '0')
FROM numbered n
JOIN "subsidiaries" s ON s."id" = n."subsidiary_id"
WHERE ft."id" = n."id";

-- Le compteur fiscal reprend après le dernier numéro attribué.
INSERT INTO "fiscal_document_sequences" ("id", "subsidiary_id", "doc_type", "year", "last_sequence")
SELECT gen_random_uuid()::text, "subsidiary_id", 'RECEIPT',
       split_part("receipt_number", '-', 3)::int, MAX(split_part("receipt_number", '-', 4)::int)
FROM "financial_transactions"
WHERE "receipt_number" IS NOT NULL
GROUP BY "subsidiary_id", split_part("receipt_number", '-', 3)
ON CONFLICT ("subsidiary_id", "doc_type", "year")
DO UPDATE SET "last_sequence" = GREATEST("fiscal_document_sequences"."last_sequence", EXCLUDED."last_sequence");
