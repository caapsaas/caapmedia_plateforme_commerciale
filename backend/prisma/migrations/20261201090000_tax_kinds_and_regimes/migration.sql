-- CreateEnum
CREATE TYPE "TaxKind" AS ENUM ('VAT', 'AIR', 'VAT_WITHHOLDING');

-- Toutes les taxes existantes sont des taux de TVA.
ALTER TABLE "tax_rates" ADD COLUMN "kind" "TaxKind" NOT NULL DEFAULT 'VAT';
DROP INDEX IF EXISTS "tax_rates_is_default_idx";
CREATE INDEX "tax_rates_kind_is_default_idx" ON "tax_rates"("kind", "is_default");

-- CreateTable
CREATE TABLE "tax_regimes" (
    "code" VARCHAR(100) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "air_tax_rate_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "tax_regimes_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "subsidiary_tax_settings" (
    "subsidiary_id" TEXT NOT NULL,
    "kind" "TaxKind" NOT NULL,
    "is_enabled" BOOLEAN NOT NULL,

    CONSTRAINT "subsidiary_tax_settings_pkey" PRIMARY KEY ("subsidiary_id", "kind")
);

ALTER TABLE "tax_regimes" ADD CONSTRAINT "tax_regimes_air_tax_rate_id_fkey" FOREIGN KEY ("air_tax_rate_id") REFERENCES "tax_rates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subsidiary_tax_settings" ADD CONSTRAINT "subsidiary_tax_settings_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reprend les trois régimes de l'ancienne liste fixe, puis tout code déjà saisi.
INSERT INTO "tax_regimes" ("code", "name") VALUES
  ('REEL', 'Régime du Réel'),
  ('SIMPLIFIE', 'Régime Simplifié (RSI)'),
  ('LIBERATOIRE', 'Impôt Libératoire');
UPDATE "subsidiaries" SET "tax_regime" = NULL WHERE TRIM("tax_regime") = '';
INSERT INTO "tax_regimes" ("code", "name")
  SELECT DISTINCT "tax_regime", "tax_regime" FROM "subsidiaries" WHERE "tax_regime" IS NOT NULL
  ON CONFLICT ("code") DO NOTHING;
ALTER TABLE "subsidiaries" ADD CONSTRAINT "subsidiaries_tax_regime_fkey" FOREIGN KEY ("tax_regime") REFERENCES "tax_regimes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Quatre décimales : 0.1925 était arrondi à 0.19. Les commandes et ventes
-- issues de proformas stockaient 19.25 ; la conversion se fait pendant
-- l'élargissement pour ne pas perdre de décimales.
ALTER TABLE "orders" ALTER COLUMN "tax_rate_value" TYPE DECIMAL(5,4)
  USING (CASE WHEN "tax_rate_value" > 1 THEN "tax_rate_value" / 100 ELSE "tax_rate_value" END);
ALTER TABLE "sale" ALTER COLUMN "tax_rate" TYPE DECIMAL(5,4)
  USING (CASE WHEN "tax_rate" > 1 THEN "tax_rate" / 100 ELSE "tax_rate" END);
