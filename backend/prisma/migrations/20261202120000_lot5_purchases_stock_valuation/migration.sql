-- CreateEnum
CREATE TYPE "PurchaseNonConformityIssue" AS ENUM ('DAMAGED', 'WRONG_ITEM', 'MISSING', 'QUALITY_DEFECT', 'OTHER');

-- CreateEnum
CREATE TYPE "PurchaseNonConformityAction" AS ENUM ('RETURN_TO_SUPPLIER', 'CREDIT_NOTE_REQUESTED', 'ACCEPTED_WITH_DISCOUNT');

-- CreateEnum
CREATE TYPE "StockTransferStatus" AS ENUM ('IN_TRANSIT', 'RECEIVED', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NeedRequestStatus" ADD VALUE 'PAID';
ALTER TYPE "NeedRequestStatus" ADD VALUE 'CONVERTED_TO_PO';
ALTER TYPE "NeedRequestStatus" ADD VALUE 'CONVERTED_TO_EXPENSE';

-- AlterEnum
ALTER TYPE "PurchaseOrderStatus" ADD VALUE 'CLOSED';

-- AlterTable
ALTER TABLE "item_stocks" ADD COLUMN     "average_cost" DECIMAL(15,4) NOT NULL DEFAULT 0,
ADD COLUMN     "last_purchase_price" DECIMAL(15,4) NOT NULL DEFAULT 0,
ADD COLUMN     "total_value" DECIMAL(15,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "need_requests" ADD COLUMN     "expense_record_id" TEXT;

-- AlterTable
ALTER TABLE "purchase_order_items" ADD COLUMN     "non_conformity_reason" TEXT,
ADD COLUMN     "quantity_returned" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "need_request_id" TEXT,
ADD COLUMN     "remainder_close_reason" TEXT,
ADD COLUMN     "remainder_closed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "cmp_after" DECIMAL(15,4),
ADD COLUMN     "stock_after" DECIMAL(15,4),
ADD COLUMN     "total_cost" DECIMAL(15,2),
ADD COLUMN     "unit_cost" DECIMAL(15,4);

-- CreateTable
CREATE TABLE "purchase_non_conformities" (
    "id" TEXT NOT NULL,
    "purchase_order_id" TEXT NOT NULL,
    "purchase_order_item_id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "quantity_rejected" INTEGER NOT NULL,
    "issue_type" "PurchaseNonConformityIssue" NOT NULL,
    "reason" TEXT NOT NULL,
    "action_taken" "PurchaseNonConformityAction" NOT NULL,
    "supplier_credit_note_id" TEXT,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_non_conformities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" TEXT NOT NULL,
    "transfer_number" VARCHAR(40) NOT NULL,
    "item_id" TEXT NOT NULL,
    "source_subsidiary_id" TEXT NOT NULL,
    "destination_subsidiary_id" TEXT NOT NULL,
    "quantity" DECIMAL(15,4) NOT NULL,
    "unit_cost" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "total_cost" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "status" "StockTransferStatus" NOT NULL DEFAULT 'IN_TRANSIT',
    "reason" TEXT,
    "dispatched_by_id" TEXT NOT NULL,
    "dispatched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "received_by_id" TEXT,
    "received_at" TIMESTAMP(3),
    "cancelled_by_id" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "out_movement_id" TEXT,
    "in_movement_id" TEXT,

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "purchase_non_conformities_purchase_order_id_idx" ON "purchase_non_conformities"("purchase_order_id");

-- CreateIndex
CREATE INDEX "purchase_non_conformities_subsidiary_id_created_at_idx" ON "purchase_non_conformities"("subsidiary_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_transfer_number_key" ON "stock_transfers"("transfer_number");

-- CreateIndex
CREATE INDEX "stock_transfers_source_subsidiary_id_status_idx" ON "stock_transfers"("source_subsidiary_id", "status");

-- CreateIndex
CREATE INDEX "stock_transfers_destination_subsidiary_id_status_idx" ON "stock_transfers"("destination_subsidiary_id", "status");

-- CreateIndex
CREATE INDEX "stock_transfers_item_id_idx" ON "stock_transfers"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "need_requests_expense_record_id_key" ON "need_requests"("expense_record_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_need_request_id_key" ON "purchase_orders"("need_request_id");

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_need_request_id_fkey" FOREIGN KEY ("need_request_id") REFERENCES "need_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "need_requests" ADD CONSTRAINT "need_requests_expense_record_id_fkey" FOREIGN KEY ("expense_record_id") REFERENCES "expense_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_non_conformities" ADD CONSTRAINT "purchase_non_conformities_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_non_conformities" ADD CONSTRAINT "purchase_non_conformities_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_non_conformities" ADD CONSTRAINT "purchase_non_conformities_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_non_conformities" ADD CONSTRAINT "purchase_non_conformities_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_source_subsidiary_id_fkey" FOREIGN KEY ("source_subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_destination_subsidiary_id_fkey" FOREIGN KEY ("destination_subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_dispatched_by_id_fkey" FOREIGN KEY ("dispatched_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill initial CMP / last purchase price for existing item_stocks from latest non-cancelled purchase order item
WITH latest_poi AS (
  SELECT DISTINCT ON (poi."product_id", po."subsidiary_id")
    poi."product_id",
    po."subsidiary_id",
    CASE
      WHEN ipu."conversion_factor" IS NOT NULL AND ipu."conversion_factor" > 0
        THEN poi."purchase_price" / ipu."conversion_factor"
      ELSE poi."purchase_price"
    END AS unit_cost_base
  FROM "purchase_order_items" poi
  JOIN "purchase_orders" po ON po."id" = poi."purchase_order_id"
  LEFT JOIN "item_packaging_units" ipu
    ON ipu."item_id" = poi."product_id" AND ipu."unit_id" = poi."purchase_unit_id"
  WHERE po."status" <> 'CANCELLED'
  ORDER BY poi."product_id", po."subsidiary_id", po."order_date" DESC
)
UPDATE "item_stocks" ist
SET
  "last_purchase_price" = ROUND(lp.unit_cost_base::numeric, 4),
  "average_cost" = ROUND(lp.unit_cost_base::numeric, 4),
  "total_value" = ROUND((GREATEST(ist."stock", 0) * lp.unit_cost_base)::numeric, 2)
FROM latest_poi lp
WHERE ist."item_id" = lp."product_id"
  AND ist."subsidiary_id" = lp."subsidiary_id";

