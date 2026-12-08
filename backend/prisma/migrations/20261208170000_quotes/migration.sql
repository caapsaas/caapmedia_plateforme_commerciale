-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'VALIDATED', 'CONVERTED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "RecordSequenceKind" ADD VALUE 'QUOTE';

-- CreateTable
CREATE TABLE "quotes" (
    "id" TEXT NOT NULL,
    "quote_number" VARCHAR(50) NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "lead_id" TEXT,
    "opportunity_id" TEXT,
    "contact_id" TEXT,
    "quote_request_id" TEXT,
    "client_name" VARCHAR(255) NOT NULL,
    "client_company" VARCHAR(255),
    "client_email" VARCHAR(255),
    "client_phone" VARCHAR(100),
    "service_item_id" TEXT NOT NULL,
    "spec_values" JSONB,
    "quantity" INTEGER NOT NULL,
    "margin_percent" DECIMAL(5,2) NOT NULL,
    "apply_tax" BOOLEAN NOT NULL DEFAULT true,
    "tax_rate" DECIMAL(5,2) NOT NULL,
    "unit_cost" DECIMAL(15,4) NOT NULL,
    "unit_price_ht" DECIMAL(15,4) NOT NULL,
    "unit_price_ttc" DECIMAL(15,2) NOT NULL,
    "total_cost" DECIMAL(15,2) NOT NULL,
    "total_ht" DECIMAL(15,2) NOT NULL,
    "tax_amount" DECIMAL(15,2) NOT NULL,
    "total_ttc" DECIMAL(15,2) NOT NULL,
    "real_margin_percent" DECIMAL(7,2) NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'DRAFT',
    "copied_from_id" TEXT,
    "notes" TEXT,
    "created_by_id" TEXT NOT NULL,
    "validated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_cost_lines" (
    "id" TEXT NOT NULL,
    "quote_id" TEXT NOT NULL,
    "cost_post_id" TEXT,
    "label" VARCHAR(160) NOT NULL,
    "kind" "CostPostKind" NOT NULL,
    "order" INTEGER NOT NULL,
    "unit_label" VARCHAR(60),
    "material_item_id" TEXT,
    "packaging_unit_id" TEXT,
    "pieces_per_sheet" DECIMAL(15,4),
    "waste_percent" DECIMAL(5,2),
    "equipment_id" TEXT,
    "hours" DECIMAL(10,2),
    "quantity" DECIMAL(15,4) NOT NULL,
    "multiplier" DECIMAL(15,4) NOT NULL DEFAULT 1,
    "rate" DECIMAL(15,4) NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "quote_cost_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quotes_quote_number_key" ON "quotes"("quote_number");

-- CreateIndex
CREATE INDEX "quotes_subsidiary_id_created_at_idx" ON "quotes"("subsidiary_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "quotes_subsidiary_id_status_idx" ON "quotes"("subsidiary_id", "status");

-- CreateIndex
CREATE INDEX "quotes_contact_id_idx" ON "quotes"("contact_id");

-- CreateIndex
CREATE INDEX "quotes_lead_id_idx" ON "quotes"("lead_id");

-- CreateIndex
CREATE INDEX "quote_cost_lines_quote_id_order_idx" ON "quote_cost_lines"("quote_id", "order");

-- CreateIndex
CREATE INDEX "quote_cost_lines_cost_post_id_idx" ON "quote_cost_lines"("cost_post_id");

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_quote_request_id_fkey" FOREIGN KEY ("quote_request_id") REFERENCES "quote_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_service_item_id_fkey" FOREIGN KEY ("service_item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_copied_from_id_fkey" FOREIGN KEY ("copied_from_id") REFERENCES "quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_cost_lines" ADD CONSTRAINT "quote_cost_lines_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_cost_lines" ADD CONSTRAINT "quote_cost_lines_cost_post_id_fkey" FOREIGN KEY ("cost_post_id") REFERENCES "cost_posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_cost_lines" ADD CONSTRAINT "quote_cost_lines_material_item_id_fkey" FOREIGN KEY ("material_item_id") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_cost_lines" ADD CONSTRAINT "quote_cost_lines_packaging_unit_id_fkey" FOREIGN KEY ("packaging_unit_id") REFERENCES "item_packaging_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_cost_lines" ADD CONSTRAINT "quote_cost_lines_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

