-- CreateEnum
CREATE TYPE "LeaveRequestStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RegularizationReason" AS ENUM ('FORGOT_BADGE', 'EXTERNAL_MISSION', 'CLIENT_INTERVENTION', 'OTHER');

-- CreateEnum
CREATE TYPE "RegularizationAction" AS ENUM ('ARRIVAL', 'DEPARTURE', 'FULL_DAY');

-- CreateEnum
CREATE TYPE "RegularizationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AdvanceLoanType" AS ENUM ('SALARY_ADVANCE', 'EMPLOYEE_LOAN');

-- CreateEnum
CREATE TYPE "AdvanceLoanStatus" AS ENUM ('REQUESTED', 'APPROVED', 'DISBURSED', 'REPAYING', 'COMPLETED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'DEDUCTED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "PayrollBatchStatus" AS ENUM ('PENDING_MAKER_CHECKER', 'PAID', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'LEAVE_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'LEAVE_DECISION';
ALTER TYPE "NotificationType" ADD VALUE 'REGULARIZATION_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'REGULARIZATION_DECISION';
ALTER TYPE "NotificationType" ADD VALUE 'ADVANCE_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'ADVANCE_DECISION';
ALTER TYPE "NotificationType" ADD VALUE 'PAYROLL_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE 'PAYROLL_VALIDATED';
ALTER TYPE "NotificationType" ADD VALUE 'PAYROLL_PAID_TO_SIGN';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PayrollStatus" ADD VALUE 'DRAFT';
ALTER TYPE "PayrollStatus" ADD VALUE 'VALIDATED';
ALTER TYPE "PayrollStatus" ADD VALUE 'IN_PAYMENT';

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "archived_at" TIMESTAMP(3),
ADD COLUMN     "archived_by_id" TEXT,
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "payroll_records" ADD COLUMN     "absence_deduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "advance_deduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "is_absence_deducted" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "overtime_hours" DECIMAL(6,2) NOT NULL DEFAULT 0,
ADD COLUMN     "paid_by_id" TEXT,
ADD COLUMN     "payment_batch_id" TEXT,
ADD COLUMN     "payment_method" "PaymentMethod",
ADD COLUMN     "signed_at" TIMESTAMP(3),
ADD COLUMN     "signed_by_id" TEXT,
ADD COLUMN     "submitted_at" TIMESTAMP(3),
ADD COLUMN     "submitted_by_id" TEXT,
ADD COLUMN     "unjustified_absence_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "validated_at" TIMESTAMP(3),
ADD COLUMN     "validated_by_id" TEXT;

-- AlterTable
ALTER TABLE "subsidiaries" ADD COLUMN     "attendance_require_geofence" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "attendance_require_pin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "attendance_start_time" VARCHAR(5) NOT NULL DEFAULT '08:30',
ADD COLUMN     "late_tolerance_minutes" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "leave_type" "LeaveType" NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "days_count" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "LeaveRequestStatus" NOT NULL DEFAULT 'REQUESTED',
    "requested_by_id" TEXT,
    "decided_by_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "rejection_reason" TEXT,
    "leave_record_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_regularizations" (
    "id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "target_date" DATE NOT NULL,
    "action" "RegularizationAction" NOT NULL DEFAULT 'FULL_DAY',
    "reason" "RegularizationReason" NOT NULL,
    "details" TEXT NOT NULL,
    "arrival_time" TIMESTAMP(3),
    "departure_time" TIMESTAMP(3),
    "status" "RegularizationStatus" NOT NULL DEFAULT 'PENDING',
    "requested_by_id" TEXT,
    "decided_by_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "rejection_reason" TEXT,
    "absence_record_id" TEXT,
    "attendance_record_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_regularizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_advance_loans" (
    "id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "type" "AdvanceLoanType" NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "remaining_amount" DECIMAL(15,2) NOT NULL,
    "installments_count" INTEGER NOT NULL DEFAULT 1,
    "start_period" VARCHAR(7) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "AdvanceLoanStatus" NOT NULL DEFAULT 'REQUESTED',
    "requested_by_id" TEXT,
    "approved_by_id" TEXT,
    "approved_at" TIMESTAMP(3),
    "rejected_by_id" TEXT,
    "rejected_at" TIMESTAMP(3),
    "rejection_reason" TEXT,
    "treasury_account_id" TEXT,
    "financial_transaction_id" TEXT,
    "disbursed_by_id" TEXT,
    "disbursed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_advance_loans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loan_installments" (
    "id" TEXT NOT NULL,
    "advance_loan_id" TEXT NOT NULL,
    "installment_no" INTEGER NOT NULL,
    "due_month" VARCHAR(7) NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "payroll_record_id" TEXT,
    "deducted_at" TIMESTAMP(3),

    CONSTRAINT "loan_installments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_payment_batches" (
    "id" TEXT NOT NULL,
    "reference" VARCHAR(60) NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "payroll_period" VARCHAR(7) NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "treasury_account_id" TEXT NOT NULL,
    "total_amount" DECIMAL(15,2) NOT NULL,
    "records_count" INTEGER NOT NULL,
    "status" "PayrollBatchStatus" NOT NULL DEFAULT 'PENDING_MAKER_CHECKER',
    "financial_transaction_id" TEXT,
    "created_by_id" TEXT NOT NULL,
    "approved_by_id" TEXT,
    "paid_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_payment_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "leave_requests_subsidiary_id_status_idx" ON "leave_requests"("subsidiary_id", "status");

-- CreateIndex
CREATE INDEX "leave_requests_employee_id_status_idx" ON "leave_requests"("employee_id", "status");

-- CreateIndex
CREATE INDEX "attendance_regularizations_subsidiary_id_status_idx" ON "attendance_regularizations"("subsidiary_id", "status");

-- CreateIndex
CREATE INDEX "attendance_regularizations_employee_id_target_date_idx" ON "attendance_regularizations"("employee_id", "target_date");

-- CreateIndex
CREATE UNIQUE INDEX "salary_advance_loans_financial_transaction_id_key" ON "salary_advance_loans"("financial_transaction_id");

-- CreateIndex
CREATE INDEX "salary_advance_loans_subsidiary_id_status_idx" ON "salary_advance_loans"("subsidiary_id", "status");

-- CreateIndex
CREATE INDEX "salary_advance_loans_employee_id_status_idx" ON "salary_advance_loans"("employee_id", "status");

-- CreateIndex
CREATE INDEX "loan_installments_due_month_status_idx" ON "loan_installments"("due_month", "status");

-- CreateIndex
CREATE INDEX "loan_installments_payroll_record_id_idx" ON "loan_installments"("payroll_record_id");

-- CreateIndex
CREATE UNIQUE INDEX "loan_installments_advance_loan_id_installment_no_key" ON "loan_installments"("advance_loan_id", "installment_no");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_payment_batches_reference_key" ON "payroll_payment_batches"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_payment_batches_financial_transaction_id_key" ON "payroll_payment_batches"("financial_transaction_id");

-- CreateIndex
CREATE INDEX "payroll_payment_batches_subsidiary_id_payroll_period_idx" ON "payroll_payment_batches"("subsidiary_id", "payroll_period");

-- CreateIndex
CREATE INDEX "payroll_payment_batches_status_idx" ON "payroll_payment_batches"("status");

-- CreateIndex
CREATE INDEX "employees_is_active_idx" ON "employees"("is_active");

-- CreateIndex
CREATE INDEX "payroll_records_payment_batch_id_idx" ON "payroll_records"("payment_batch_id");

-- AddForeignKey
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_payment_batch_id_fkey" FOREIGN KEY ("payment_batch_id") REFERENCES "payroll_payment_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_regularizations" ADD CONSTRAINT "attendance_regularizations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_regularizations" ADD CONSTRAINT "attendance_regularizations_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_regularizations" ADD CONSTRAINT "attendance_regularizations_absence_record_id_fkey" FOREIGN KEY ("absence_record_id") REFERENCES "absence_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_regularizations" ADD CONSTRAINT "attendance_regularizations_attendance_record_id_fkey" FOREIGN KEY ("attendance_record_id") REFERENCES "attendance_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_advance_loans" ADD CONSTRAINT "salary_advance_loans_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_advance_loans" ADD CONSTRAINT "salary_advance_loans_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_advance_loans" ADD CONSTRAINT "salary_advance_loans_treasury_account_id_fkey" FOREIGN KEY ("treasury_account_id") REFERENCES "treasury_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_advance_loans" ADD CONSTRAINT "salary_advance_loans_financial_transaction_id_fkey" FOREIGN KEY ("financial_transaction_id") REFERENCES "financial_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_installments" ADD CONSTRAINT "loan_installments_advance_loan_id_fkey" FOREIGN KEY ("advance_loan_id") REFERENCES "salary_advance_loans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_installments" ADD CONSTRAINT "loan_installments_payroll_record_id_fkey" FOREIGN KEY ("payroll_record_id") REFERENCES "payroll_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_payment_batches" ADD CONSTRAINT "payroll_payment_batches_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_payment_batches" ADD CONSTRAINT "payroll_payment_batches_treasury_account_id_fkey" FOREIGN KEY ("treasury_account_id") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_payment_batches" ADD CONSTRAINT "payroll_payment_batches_financial_transaction_id_fkey" FOREIGN KEY ("financial_transaction_id") REFERENCES "financial_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
