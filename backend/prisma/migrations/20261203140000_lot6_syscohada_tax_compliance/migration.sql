-- CreateEnum
CREATE TYPE "BankReconciliationStatus" AS ENUM ('DRAFT', 'COMPLETED');

-- CreateEnum
CREATE TYPE "TaxDeclarationType" AS ENUM ('CNPS', 'IRPP_CAC', 'CFC', 'FNE', 'TVA_NETTE');

-- CreateEnum
CREATE TYPE "TaxDeclarationStatus" AS ENUM ('CALCULATED', 'TELEDECLARED', 'APPROVED', 'PAID', 'OVERDUE');

-- AlterEnum
ALTER TYPE "JournalType" ADD VALUE 'AN';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'TAX_DEADLINE_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'TAX_OVERDUE_ALERT';

-- AlterTable
ALTER TABLE "accounting_accounts" ADD COLUMN     "is_reconcilable" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "expense_records" ADD COLUMN     "apply_tax" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "subtotal" DECIMAL(12,2),
ADD COLUMN     "tax_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "tax_rate" DECIMAL(5,2),
ADD COLUMN     "vat_deductible" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "fiscal_years" ADD COLUMN     "appropriation_entry_id" TEXT,
ADD COLUMN     "carried_forward_from_id" TEXT,
ADD COLUMN     "closed_at" TIMESTAMP(3),
ADD COLUMN     "closed_by_id" TEXT,
ADD COLUMN     "closing_entry_id" TEXT,
ADD COLUMN     "opening_entry_id" TEXT;

-- AlterTable
ALTER TABLE "journal_entry_lines" ADD COLUMN     "bank_statement_line_id" TEXT,
ADD COLUMN     "lettered_at" TIMESTAMP(3),
ADD COLUMN     "lettered_by_id" TEXT,
ADD COLUMN     "lettrage_code" VARCHAR(20),
ADD COLUMN     "reconciled_at" TIMESTAMP(3),
ADD COLUMN     "third_party_id" TEXT,
ADD COLUMN     "third_party_name" VARCHAR(255),
ADD COLUMN     "third_party_type" VARCHAR(20);

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "apply_tax" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "subtotal" DECIMAL(15,2),
ADD COLUMN     "tax_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "tax_rate" DECIMAL(5,2),
ADD COLUMN     "vat_deductible" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "bank_reconciliations" (
    "id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "treasury_account_id" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "statement_opening_balance" DECIMAL(15,2) NOT NULL,
    "statement_closing_balance" DECIMAL(15,2) NOT NULL,
    "status" "BankReconciliationStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by_id" TEXT NOT NULL,
    "completed_by_id" TEXT,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_statement_lines" (
    "id" TEXT NOT NULL,
    "reconciliation_id" TEXT NOT NULL,
    "operation_date" TIMESTAMP(3) NOT NULL,
    "label" VARCHAR(255) NOT NULL,
    "reference" VARCHAR(100),
    "amount" DECIMAL(15,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_statement_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_declarations" (
    "id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "type" "TaxDeclarationType" NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "TaxDeclarationStatus" NOT NULL DEFAULT 'CALCULATED',
    "taxable_base" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "vat_collected" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "vat_deductible" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "vat_withheld" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "vat_credit_brought_forward" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "vat_credit_carried_forward" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "calculated_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "penalty_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_due" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "due_date" TIMESTAMP(3) NOT NULL,
    "declaration_number" VARCHAR(100),
    "tax_notice_url" VARCHAR(500),
    "receipt_url" VARCHAR(500),
    "declared_at" TIMESTAMP(3),
    "declared_by_id" TEXT,
    "approved_at" TIMESTAMP(3),
    "approved_by_id" TEXT,
    "paid_at" TIMESTAMP(3),
    "paid_by_id" TEXT,
    "financial_transaction_id" TEXT,
    "journal_entry_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_declarations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bank_reconciliations_subsidiary_id_status_idx" ON "bank_reconciliations"("subsidiary_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "bank_reconciliations_treasury_account_id_period_end_key" ON "bank_reconciliations"("treasury_account_id", "period_end");

-- CreateIndex
CREATE INDEX "bank_statement_lines_reconciliation_id_idx" ON "bank_statement_lines"("reconciliation_id");

-- CreateIndex
CREATE UNIQUE INDEX "tax_declarations_financial_transaction_id_key" ON "tax_declarations"("financial_transaction_id");

-- CreateIndex
CREATE INDEX "tax_declarations_status_due_date_idx" ON "tax_declarations"("status", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "tax_declarations_subsidiary_id_type_year_month_key" ON "tax_declarations"("subsidiary_id", "type", "year", "month");

-- CreateIndex
CREATE INDEX "journal_entry_lines_account_id_lettrage_code_idx" ON "journal_entry_lines"("account_id", "lettrage_code");

-- CreateIndex
CREATE INDEX "journal_entry_lines_third_party_type_third_party_id_idx" ON "journal_entry_lines"("third_party_type", "third_party_id");

-- CreateIndex
CREATE INDEX "journal_entry_lines_bank_statement_line_id_idx" ON "journal_entry_lines"("bank_statement_line_id");

-- AddForeignKey
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_bank_statement_line_id_fkey" FOREIGN KEY ("bank_statement_line_id") REFERENCES "bank_statement_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_reconciliations" ADD CONSTRAINT "bank_reconciliations_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_reconciliations" ADD CONSTRAINT "bank_reconciliations_treasury_account_id_fkey" FOREIGN KEY ("treasury_account_id") REFERENCES "treasury_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statement_lines" ADD CONSTRAINT "bank_statement_lines_reconciliation_id_fkey" FOREIGN KEY ("reconciliation_id") REFERENCES "bank_reconciliations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_declarations" ADD CONSTRAINT "tax_declarations_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

