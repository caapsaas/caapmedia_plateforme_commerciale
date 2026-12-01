-- CreateEnum
CREATE TYPE "ClientType" AS ENUM ('B2C', 'B2B');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('AMOUNT', 'PERCENT');

-- CreateEnum
CREATE TYPE "MarginApprovalStatus" AS ENUM ('OK', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "BatStatus" AS ENUM ('NONE', 'PENDING_UPLOAD', 'TO_VALIDATE', 'VALIDATED', 'REJECTED');

-- CreateEnum
CREATE TYPE "FiscalDocType" AS ENUM ('INVOICE', 'CREDIT_NOTE', 'RECEIPT', 'DELIVERY_NOTE');

-- CreateEnum
CREATE TYPE "CustomerInvoiceStatus" AS ENUM ('ISSUED', 'PARTIALLY_PAID', 'PAID', 'CREDITED');

-- CreateEnum
CREATE TYPE "CreditNoteType" AS ENUM ('FULL_CANCELLATION', 'PARTIAL_RETURN', 'COMMERCIAL_DISCOUNT');

-- CreateEnum
CREATE TYPE "CreditNoteSettlementMode" AS ENUM ('REDUCE_RECEIVABLE', 'CUSTOMER_CREDIT', 'REFUND');

-- CreateEnum
CREATE TYPE "CreditNoteStatus" AS ENUM ('DRAFT', 'APPROVED', 'ISSUED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'PROFORMA_EXPIRING';
ALTER TYPE "NotificationType" ADD VALUE 'ORDER_DELAYED';
ALTER TYPE "NotificationType" ADD VALUE 'BAT_TO_VALIDATE';
ALTER TYPE "NotificationType" ADD VALUE 'BAT_VALIDATED';
ALTER TYPE "NotificationType" ADD VALUE 'BAT_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE 'INVOICE_ISSUED';
ALTER TYPE "NotificationType" ADD VALUE 'CREDIT_NOTE_ISSUED';
ALTER TYPE "NotificationType" ADD VALUE 'QUOTE_REQUEST_RECEIVED';

-- AlterEnum
ALTER TYPE "ProformaStatus" ADD VALUE 'SUPERSEDED';

-- DropForeignKey
ALTER TABLE "proformas" DROP CONSTRAINT "proformas_lead_id_fkey";

-- AlterTable
ALTER TABLE "commercial_params" ADD COLUMN     "default_deposit_percent" DECIMAL(5,2) NOT NULL DEFAULT 50,
ADD COLUMN     "deposit_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "enforce_margin_block" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "production_sla_hours" INTEGER NOT NULL DEFAULT 72,
ADD COLUMN     "proforma_default_validity_days" INTEGER NOT NULL DEFAULT 15;

-- AlterTable
ALTER TABLE "contacts" ADD COLUMN     "client_type" "ClientType" NOT NULL DEFAULT 'B2C',
ADD COLUMN     "is_subject_to_air" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_subject_to_tva_retained" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_tva_exempt" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "niu" VARCHAR(100),
ADD COLUMN     "password_reset_expires" TIMESTAMP(3),
ADD COLUMN     "password_reset_token" VARCHAR(255),
ADD COLUMN     "rccm" VARCHAR(100),
ADD COLUMN     "tva_exemption_reason" VARCHAR(255);

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "converted_at" TIMESTAMP(3),
ADD COLUMN     "converted_contact_id" TEXT,
ADD COLUMN     "converted_opportunity_id" TEXT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "bat_file_name" VARCHAR(255),
ADD COLUMN     "bat_file_url" TEXT,
ADD COLUMN     "bat_rejection_reason" VARCHAR(500),
ADD COLUMN     "bat_responded_at" TIMESTAMP(3),
ADD COLUMN     "bat_sent_at" TIMESTAMP(3),
ADD COLUMN     "bat_status" "BatStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "bat_validated_by_contact_id" TEXT,
ADD COLUMN     "bat_validated_by_user_id" TEXT,
ADD COLUMN     "deposit_waived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "deposit_waived_at" TIMESTAMP(3),
ADD COLUMN     "deposit_waived_by_id" TEXT,
ADD COLUMN     "deposit_waiver_reason" VARCHAR(500),
ADD COLUMN     "global_discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "global_discount_type" "DiscountType" NOT NULL DEFAULT 'AMOUNT',
ADD COLUMN     "margin_alert_over_max" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "margin_approval_reason" VARCHAR(500),
ADD COLUMN     "margin_approved_at" TIMESTAMP(3),
ADD COLUMN     "margin_approved_by_id" TEXT,
ADD COLUMN     "margin_status" "MarginApprovalStatus" NOT NULL DEFAULT 'OK',
ADD COLUMN     "promised_delivery_date" TIMESTAMP(3),
ADD COLUMN     "required_deposit_amount" DECIMAL(15,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "proforma_items" ADD COLUMN     "assembly_price" DECIMAL(15,2),
ADD COLUMN     "discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "discount_type" "DiscountType" NOT NULL DEFAULT 'AMOUNT',
ADD COLUMN     "margin_percent" DECIMAL(5,2),
ADD COLUMN     "production_steps_json" JSONB,
ADD COLUMN     "spec_snapshot" JSONB,
ADD COLUMN     "spec_values" JSONB;

-- AlterTable
ALTER TABLE "proformas" ADD COLUMN     "apply_tax" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "contact_id" TEXT,
ADD COLUMN     "global_discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "global_discount_type" "DiscountType" NOT NULL DEFAULT 'AMOUNT',
ADD COLUMN     "is_latest" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "parent_proforma_id" TEXT,
ADD COLUMN     "rejected_at" TIMESTAMP(3),
ADD COLUMN     "rejection_reason" VARCHAR(500),
ADD COLUMN     "root_proforma_id" TEXT,
ADD COLUMN     "superseded_by_id" TEXT,
ADD COLUMN     "version_number" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "lead_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "subsidiaries" ADD COLUMN     "code" VARCHAR(10),
ADD COLUMN     "default_deposit_percent" DECIMAL(5,2) NOT NULL DEFAULT 50,
ADD COLUMN     "deposit_enabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "supplier_credit_notes" ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateTable
CREATE TABLE "product_pricing_tiers" (
    "id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "subsidiary_id" TEXT,
    "min_quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(15,2) NOT NULL,
    "label" VARCHAR(120),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_pricing_tiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fiscal_document_sequences" (
    "id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "doc_type" "FiscalDocType" NOT NULL,
    "year" INTEGER NOT NULL,
    "last_sequence" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "fiscal_document_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_invoices" (
    "id" TEXT NOT NULL,
    "invoice_number" VARCHAR(60) NOT NULL,
    "order_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "issued_by_id" TEXT NOT NULL,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_date" TIMESTAMP(3),
    "subsidiary_snapshot" JSONB NOT NULL,
    "customer_name" VARCHAR(255) NOT NULL,
    "customer_company" VARCHAR(255),
    "customer_niu" VARCHAR(100),
    "customer_rccm" VARCHAR(100),
    "customer_address" TEXT,
    "gross_subtotal" DECIMAL(15,2) NOT NULL,
    "discount_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(15,2) NOT NULL,
    "apply_tax" BOOLEAN NOT NULL DEFAULT true,
    "tax_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "is_tva_exempt" BOOLEAN NOT NULL DEFAULT false,
    "tva_exemption_reason" VARCHAR(255),
    "air_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
    "air_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "tva_retained_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
    "tva_retained_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_ttc" DECIMAL(15,2) NOT NULL,
    "net_to_pay" DECIMAL(15,2) NOT NULL,
    "amount_paid" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "status" "CustomerInvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "is_locked" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,

    CONSTRAINT "customer_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_invoice_items" (
    "id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "product_id" TEXT,
    "description" VARCHAR(255) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(15,2) NOT NULL,
    "discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "assembly_price" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(15,2) NOT NULL,
    "spec_values" JSONB,

    CONSTRAINT "customer_invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_credit_notes" (
    "id" TEXT NOT NULL,
    "credit_note_number" VARCHAR(60) NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "type" "CreditNoteType" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "settlement_mode" "CreditNoteSettlementMode" NOT NULL DEFAULT 'REDUCE_RECEIVABLE',
    "status" "CreditNoteStatus" NOT NULL DEFAULT 'DRAFT',
    "subtotal" DECIMAL(15,2) NOT NULL,
    "tax_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "air_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "tva_retained_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_credit" DECIMAL(15,2) NOT NULL,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" TEXT NOT NULL,
    "approved_by_id" TEXT,
    "approved_at" TIMESTAMP(3),
    "treasury_transaction_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_credit_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_credit_note_items" (
    "id" TEXT NOT NULL,
    "credit_note_id" TEXT NOT NULL,
    "invoice_item_id" TEXT,
    "product_id" TEXT,
    "description" VARCHAR(255) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(15,2) NOT NULL,
    "total" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "customer_credit_note_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_requests" (
    "id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "lead_id" TEXT,
    "contact_id" TEXT,
    "requester_name" VARCHAR(255) NOT NULL,
    "requester_company" VARCHAR(255),
    "requester_email" VARCHAR(255) NOT NULL,
    "requester_phone" VARCHAR(100),
    "notes" TEXT,
    "status" VARCHAR(40) NOT NULL DEFAULT 'NEW',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_request_items" (
    "id" TEXT NOT NULL,
    "quote_request_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "spec_values" JSONB,
    "design_file_name" VARCHAR(255),
    "design_file_url" TEXT,
    "notes" TEXT,

    CONSTRAINT "quote_request_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_delivery_logs" (
    "id" TEXT NOT NULL,
    "dedupe_key" VARCHAR(255) NOT NULL,
    "channel" VARCHAR(30) NOT NULL,
    "recipient" VARCHAR(255) NOT NULL,
    "status" VARCHAR(30) NOT NULL,
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_delivery_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_pricing_tiers_item_id_subsidiary_id_min_quantity_idx" ON "product_pricing_tiers"("item_id", "subsidiary_id", "min_quantity");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_document_sequences_subsidiary_id_doc_type_year_key" ON "fiscal_document_sequences"("subsidiary_id", "doc_type", "year");

-- CreateIndex
CREATE UNIQUE INDEX "customer_invoices_invoice_number_key" ON "customer_invoices"("invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "customer_invoices_order_id_key" ON "customer_invoices"("order_id");

-- CreateIndex
CREATE INDEX "customer_invoices_subsidiary_id_issued_at_idx" ON "customer_invoices"("subsidiary_id", "issued_at" DESC);

-- CreateIndex
CREATE INDEX "customer_invoices_customer_id_idx" ON "customer_invoices"("customer_id");

-- CreateIndex
CREATE INDEX "customer_invoices_status_idx" ON "customer_invoices"("status");

-- CreateIndex
CREATE INDEX "customer_invoice_items_invoice_id_idx" ON "customer_invoice_items"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_credit_notes_credit_note_number_key" ON "customer_credit_notes"("credit_note_number");

-- CreateIndex
CREATE INDEX "customer_credit_notes_subsidiary_id_created_at_idx" ON "customer_credit_notes"("subsidiary_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "customer_credit_notes_invoice_id_idx" ON "customer_credit_notes"("invoice_id");

-- CreateIndex
CREATE INDEX "customer_credit_notes_order_id_idx" ON "customer_credit_notes"("order_id");

-- CreateIndex
CREATE INDEX "customer_credit_note_items_credit_note_id_idx" ON "customer_credit_note_items"("credit_note_id");

-- CreateIndex
CREATE INDEX "quote_requests_subsidiary_id_created_at_idx" ON "quote_requests"("subsidiary_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "quote_requests_lead_id_idx" ON "quote_requests"("lead_id");

-- CreateIndex
CREATE INDEX "quote_requests_contact_id_idx" ON "quote_requests"("contact_id");

-- CreateIndex
CREATE INDEX "quote_request_items_quote_request_id_idx" ON "quote_request_items"("quote_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "notification_delivery_logs_dedupe_key_key" ON "notification_delivery_logs"("dedupe_key");

-- CreateIndex
CREATE INDEX "notification_delivery_logs_created_at_idx" ON "notification_delivery_logs"("created_at");

-- CreateIndex
CREATE INDEX "proformas_contact_id_idx" ON "proformas"("contact_id");

-- CreateIndex
CREATE INDEX "proformas_root_proforma_id_idx" ON "proformas"("root_proforma_id");

-- CreateIndex
CREATE UNIQUE INDEX "subsidiaries_code_key" ON "subsidiaries"("code");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_deposit_waived_by_id_fkey" FOREIGN KEY ("deposit_waived_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_margin_approved_by_id_fkey" FOREIGN KEY ("margin_approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_bat_validated_by_contact_id_fkey" FOREIGN KEY ("bat_validated_by_contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_bat_validated_by_user_id_fkey" FOREIGN KEY ("bat_validated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proformas" ADD CONSTRAINT "proformas_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proformas" ADD CONSTRAINT "proformas_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_pricing_tiers" ADD CONSTRAINT "product_pricing_tiers_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_pricing_tiers" ADD CONSTRAINT "product_pricing_tiers_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fiscal_document_sequences" ADD CONSTRAINT "fiscal_document_sequences_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_invoices" ADD CONSTRAINT "customer_invoices_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_invoices" ADD CONSTRAINT "customer_invoices_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_invoices" ADD CONSTRAINT "customer_invoices_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_invoices" ADD CONSTRAINT "customer_invoices_issued_by_id_fkey" FOREIGN KEY ("issued_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_invoice_items" ADD CONSTRAINT "customer_invoice_items_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "customer_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_invoice_items" ADD CONSTRAINT "customer_invoice_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_notes" ADD CONSTRAINT "customer_credit_notes_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "customer_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_notes" ADD CONSTRAINT "customer_credit_notes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_notes" ADD CONSTRAINT "customer_credit_notes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_notes" ADD CONSTRAINT "customer_credit_notes_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_notes" ADD CONSTRAINT "customer_credit_notes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_notes" ADD CONSTRAINT "customer_credit_notes_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_notes" ADD CONSTRAINT "customer_credit_notes_treasury_transaction_id_fkey" FOREIGN KEY ("treasury_transaction_id") REFERENCES "financial_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_note_items" ADD CONSTRAINT "customer_credit_note_items_credit_note_id_fkey" FOREIGN KEY ("credit_note_id") REFERENCES "customer_credit_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_note_items" ADD CONSTRAINT "customer_credit_note_items_invoice_item_id_fkey" FOREIGN KEY ("invoice_item_id") REFERENCES "customer_invoice_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_note_items" ADD CONSTRAINT "customer_credit_note_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_requests" ADD CONSTRAINT "quote_requests_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_requests" ADD CONSTRAINT "quote_requests_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_requests" ADD CONSTRAINT "quote_requests_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_request_items" ADD CONSTRAINT "quote_request_items_quote_request_id_fkey" FOREIGN KEY ("quote_request_id") REFERENCES "quote_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_request_items" ADD CONSTRAINT "quote_request_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

