-- CreateEnum
CREATE TYPE "InstallmentTrigger" AS ENUM ('ON_ORDER', 'ON_DELIVERY', 'DAYS_AFTER_DELIVERY', 'ON_DATE');

-- AlterTable
ALTER TABLE "proforma_items" ADD COLUMN     "quote_id" TEXT;

-- AlterTable
ALTER TABLE "proformas" ADD COLUMN     "delivery_terms" VARCHAR(255),
ADD COLUMN     "payment_terms" VARCHAR(255);

-- CreateTable
CREATE TABLE "proforma_installments" (
    "id" TEXT NOT NULL,
    "proforma_id" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "trigger" "InstallmentTrigger" NOT NULL,
    "days" INTEGER,
    "due_date" TIMESTAMP(3),
    "percent" DECIMAL(5,2) NOT NULL,
    "amount_ttc" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "proforma_installments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "proforma_installments_proforma_id_idx" ON "proforma_installments"("proforma_id");

-- CreateIndex
CREATE INDEX "proforma_items_quote_id_idx" ON "proforma_items"("quote_id");

-- AddForeignKey
ALTER TABLE "proforma_installments" ADD CONSTRAINT "proforma_installments_proforma_id_fkey" FOREIGN KEY ("proforma_id") REFERENCES "proformas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proforma_items" ADD CONSTRAINT "proforma_items_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

