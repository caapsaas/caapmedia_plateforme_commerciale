-- CreateEnum
CREATE TYPE "ProductionPauseReason" AS ENUM ('BAT_WAITING', 'MACHINE_BREAKDOWN', 'MATERIAL_SHORTAGE', 'OTHER');

-- CreateEnum
CREATE TYPE "SavIssueType" AS ENUM ('PRINT_DEFECT', 'COLOR_MISMATCH', 'DAMAGE', 'MISSING_QTY', 'OTHER');

-- CreateEnum
CREATE TYPE "SavResolutionType" AS ENUM ('FREE_REPRINT', 'PARTIAL_REDO', 'CREDIT_NOTE_RECOMMENDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SavTicketStatus" AS ENUM ('OPEN', 'IN_REPRINT', 'READY_FOR_DELIVERY', 'CLOSED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MaintenanceType" AS ENUM ('PREVENTIVE', 'CORRECTIVE', 'CALIBRATION', 'PART_REPLACEMENT');

-- CreateEnum
CREATE TYPE "MaintenanceTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'CLOSED');

-- CreateEnum
CREATE TYPE "DocumentConfidentiality" AS ENUM ('SUBSIDIARY', 'DIRECTION', 'HR');

-- CreateEnum
CREATE TYPE "MeetingPvStatus" AS ENUM ('DRAFT', 'LOCKED');

-- CreateEnum
CREATE TYPE "MeetingAttendanceStatus" AS ENUM ('INVITED', 'CONFIRMED', 'PRESENT', 'ABSENT', 'EXCUSED');

-- CreateEnum
CREATE TYPE "RaciRole" AS ENUM ('R', 'A', 'C', 'I');

-- CreateEnum
CREATE TYPE "RaciStepStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'CONSULTATION_OPEN', 'SUBMITTED_FOR_APPROVAL', 'REWORK_REQUIRED', 'APPROVED');

-- CreateEnum
CREATE TYPE "RaciAdviceChoice" AS ENUM ('FAVORABLE', 'WITH_RESERVATION', 'UNFAVORABLE');

-- CreateEnum
CREATE TYPE "RaciProjectStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'MEETING_INVITATION';
ALTER TYPE "NotificationType" ADD VALUE 'TASK_ASSIGNED';
ALTER TYPE "NotificationType" ADD VALUE 'SAV_TICKET_CREATED';
ALTER TYPE "NotificationType" ADD VALUE 'RACI_ACTION_REQUIRED';
ALTER TYPE "NotificationType" ADD VALUE 'RACI_CONSULTATION_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'RACI_INFO_UPDATE';
ALTER TYPE "NotificationType" ADD VALUE 'RACI_OVERDUE_ESCALATION';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrderStatus" ADD VALUE 'NEEDS_REVISION';
ALTER TYPE "OrderStatus" ADD VALUE 'SAV';

-- DropIndex
DROP INDEX "production_workflows_item_id_key";

-- AlterTable
ALTER TABLE "company_documents" ADD COLUMN     "archived_at" TIMESTAMP(3),
ADD COLUMN     "archived_by" TEXT,
ADD COLUMN     "confidentiality" "DocumentConfidentiality" NOT NULL DEFAULT 'SUBSIDIARY',
ADD COLUMN     "current_version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "user_id" TEXT;

-- AlterTable
ALTER TABLE "equipment" ADD COLUMN     "archived_at" TIMESTAMP(3),
ADD COLUMN     "archived_by" TEXT,
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "maintenance_records" ADD COLUMN     "expense_record_id" TEXT,
ADD COLUMN     "need_request_id" TEXT,
ADD COLUMN     "status" "MaintenanceTicketStatus" NOT NULL DEFAULT 'OPEN',
ADD COLUMN     "subsidiary_id" TEXT,
ADD COLUMN     "title" VARCHAR(255),
ADD COLUMN     "type" "MaintenanceType" NOT NULL DEFAULT 'CORRECTIVE',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "meeting_participants" ADD COLUMN     "attendance_status" "MeetingAttendanceStatus" NOT NULL DEFAULT 'INVITED',
ADD COLUMN     "invitation_status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "invited_at" TIMESTAMP(3),
ADD COLUMN     "notes" VARCHAR(500),
ADD COLUMN     "signed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "meetings" ADD COLUMN     "agenda_items" JSONB,
ADD COLUMN     "decisions_json" JSONB,
ADD COLUMN     "last_invitation_sent_at" TIMESTAMP(3),
ADD COLUMN     "pv_locked_at" TIMESTAMP(3),
ADD COLUMN     "pv_locked_by" TEXT,
ADD COLUMN     "pv_status" "MeetingPvStatus" NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "order_production_history" ADD COLUMN     "actor_id" TEXT,
ADD COLUMN     "actor_name" VARCHAR(255),
ADD COLUMN     "event_type" VARCHAR(50) NOT NULL DEFAULT 'STEP_ADVANCE',
ADD COLUMN     "from_status" "ProductionStatus",
ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "reason" VARCHAR(500);

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "is_paused" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pause_reason" VARCHAR(500),
ADD COLUMN     "pause_reason_type" "ProductionPauseReason",
ADD COLUMN     "paused_at" TIMESTAMP(3),
ADD COLUMN     "paused_by_id" TEXT,
ADD COLUMN     "resumed_at" TIMESTAMP(3),
ADD COLUMN     "revised_at" TIMESTAMP(3),
ADD COLUMN     "revised_by_id" TEXT,
ADD COLUMN     "revision_reason" VARCHAR(500);

-- AlterTable
ALTER TABLE "production_workflows" ADD COLUMN     "subsidiary_id" TEXT;

-- AlterTable
ALTER TABLE "secretariat_tasks" ADD COLUMN     "decision_key" VARCHAR(100),
ADD COLUMN     "meeting_id" TEXT,
ADD COLUMN     "project_id" TEXT;

-- CreateTable
CREATE TABLE "company_document_versions" (
    "id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "file_url" TEXT NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_size" INTEGER,
    "change_note" VARCHAR(500),
    "uploaded_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sav_tickets" (
    "id" TEXT NOT NULL,
    "ticket_number" VARCHAR(60) NOT NULL,
    "order_id" TEXT NOT NULL,
    "order_item_id" TEXT,
    "subsidiary_id" TEXT NOT NULL,
    "issue_type" "SavIssueType" NOT NULL DEFAULT 'PRINT_DEFECT',
    "resolution_type" "SavResolutionType" NOT NULL DEFAULT 'FREE_REPRINT',
    "status" "SavTicketStatus" NOT NULL DEFAULT 'OPEN',
    "reprint_production_status" "ProductionStatus",
    "is_free_reprint" BOOLEAN NOT NULL DEFAULT true,
    "estimated_cost" DECIMAL(15,2),
    "reason" VARCHAR(500) NOT NULL,
    "notes" TEXT,
    "created_by_id" TEXT NOT NULL,
    "handled_by_id" TEXT,
    "resolved_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sav_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raci_templates" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category" VARCHAR(60) NOT NULL DEFAULT 'PROJECT',
    "description" TEXT,
    "subsidiary_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "raci_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raci_template_steps" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "step_order" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "is_financial_control" BOOLEAN NOT NULL DEFAULT false,
    "blocking_consultation" BOOLEAN NOT NULL DEFAULT false,
    "default_duration_days" INTEGER NOT NULL DEFAULT 2,
    "suggested_roles_json" JSONB,

    CONSTRAINT "raci_template_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raci_projects" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "category" VARCHAR(80),
    "status" "RaciProjectStatus" NOT NULL DEFAULT 'DRAFT',
    "start_date" TIMESTAMP(3),
    "due_date" TIMESTAMP(3),
    "subsidiary_id" TEXT NOT NULL,
    "template_id" TEXT,
    "owner_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "raci_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raci_matrices" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "template_id" TEXT,
    "project_id" TEXT,
    "order_id" TEXT,
    "meeting_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "raci_matrices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raci_steps" (
    "id" TEXT NOT NULL,
    "matrix_id" TEXT NOT NULL,
    "step_order" INTEGER NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "is_financial_control" BOOLEAN NOT NULL DEFAULT false,
    "blocking_consultation" BOOLEAN NOT NULL DEFAULT false,
    "due_date" TIMESTAMP(3),
    "status" "RaciStepStatus" NOT NULL DEFAULT 'PENDING',
    "deliverable_notes" TEXT,
    "submitted_at" TIMESTAMP(3),
    "submitted_by_id" TEXT,
    "approved_at" TIMESTAMP(3),
    "approved_by_id" TEXT,
    "rework_reason" VARCHAR(500),
    "escalated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "raci_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raci_assignments" (
    "id" TEXT NOT NULL,
    "step_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "RaciRole" NOT NULL,
    "delegated_to_user_id" TEXT,
    "delegation_reason" VARCHAR(300),
    "delegated_from" TIMESTAMP(3),
    "delegated_until" TIMESTAMP(3),
    "delegated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raci_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raci_consultations" (
    "id" TEXT NOT NULL,
    "step_id" TEXT NOT NULL,
    "consultant_id" TEXT NOT NULL,
    "advice" "RaciAdviceChoice",
    "comment" TEXT,
    "responded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raci_consultations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "company_document_versions_document_id_created_at_idx" ON "company_document_versions"("document_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "company_document_versions_document_id_version_number_key" ON "company_document_versions"("document_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "sav_tickets_ticket_number_key" ON "sav_tickets"("ticket_number");

-- CreateIndex
CREATE INDEX "sav_tickets_subsidiary_id_status_idx" ON "sav_tickets"("subsidiary_id", "status");

-- CreateIndex
CREATE INDEX "sav_tickets_order_id_idx" ON "sav_tickets"("order_id");

-- CreateIndex
CREATE INDEX "raci_templates_subsidiary_id_is_active_idx" ON "raci_templates"("subsidiary_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "raci_template_steps_template_id_step_order_key" ON "raci_template_steps"("template_id", "step_order");

-- CreateIndex
CREATE UNIQUE INDEX "raci_projects_code_key" ON "raci_projects"("code");

-- CreateIndex
CREATE INDEX "raci_projects_subsidiary_id_status_idx" ON "raci_projects"("subsidiary_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "raci_matrices_project_id_key" ON "raci_matrices"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "raci_matrices_order_id_key" ON "raci_matrices"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "raci_matrices_meeting_id_key" ON "raci_matrices"("meeting_id");

-- CreateIndex
CREATE INDEX "raci_matrices_subsidiary_id_idx" ON "raci_matrices"("subsidiary_id");

-- CreateIndex
CREATE INDEX "raci_steps_status_due_date_idx" ON "raci_steps"("status", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "raci_steps_matrix_id_step_order_key" ON "raci_steps"("matrix_id", "step_order");

-- CreateIndex
CREATE INDEX "raci_assignments_user_id_role_idx" ON "raci_assignments"("user_id", "role");

-- CreateIndex
CREATE INDEX "raci_assignments_delegated_to_user_id_idx" ON "raci_assignments"("delegated_to_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "raci_assignments_step_id_user_id_role_key" ON "raci_assignments"("step_id", "user_id", "role");

-- CreateIndex
CREATE INDEX "raci_consultations_consultant_id_idx" ON "raci_consultations"("consultant_id");

-- CreateIndex
CREATE UNIQUE INDEX "raci_consultations_step_id_consultant_id_key" ON "raci_consultations"("step_id", "consultant_id");

-- CreateIndex
CREATE INDEX "company_documents_confidentiality_idx" ON "company_documents"("confidentiality");

-- CreateIndex
CREATE UNIQUE INDEX "employees_user_id_key" ON "employees"("user_id");

-- CreateIndex
CREATE INDEX "maintenance_records_subsidiary_id_status_idx" ON "maintenance_records"("subsidiary_id", "status");

-- CreateIndex
CREATE INDEX "production_workflows_subsidiary_id_idx" ON "production_workflows"("subsidiary_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_workflows_item_id_subsidiary_id_key" ON "production_workflows"("item_id", "subsidiary_id");

-- CreateIndex
CREATE INDEX "secretariat_tasks_meeting_id_idx" ON "secretariat_tasks"("meeting_id");

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_revised_by_id_fkey" FOREIGN KEY ("revised_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_paused_by_id_fkey" FOREIGN KEY ("paused_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_documents" ADD CONSTRAINT "company_documents_archived_by_fkey" FOREIGN KEY ("archived_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_document_versions" ADD CONSTRAINT "company_document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "company_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_document_versions" ADD CONSTRAINT "company_document_versions_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_pv_locked_by_fkey" FOREIGN KEY ("pv_locked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "secretariat_tasks" ADD CONSTRAINT "secretariat_tasks_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "secretariat_tasks" ADD CONSTRAINT "secretariat_tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "raci_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_archived_by_fkey" FOREIGN KEY ("archived_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_expense_record_id_fkey" FOREIGN KEY ("expense_record_id") REFERENCES "expense_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_need_request_id_fkey" FOREIGN KEY ("need_request_id") REFERENCES "need_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_workflows" ADD CONSTRAINT "production_workflows_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sav_tickets" ADD CONSTRAINT "sav_tickets_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sav_tickets" ADD CONSTRAINT "sav_tickets_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sav_tickets" ADD CONSTRAINT "sav_tickets_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sav_tickets" ADD CONSTRAINT "sav_tickets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sav_tickets" ADD CONSTRAINT "sav_tickets_handled_by_id_fkey" FOREIGN KEY ("handled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_templates" ADD CONSTRAINT "raci_templates_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_template_steps" ADD CONSTRAINT "raci_template_steps_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "raci_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_projects" ADD CONSTRAINT "raci_projects_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_projects" ADD CONSTRAINT "raci_projects_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "raci_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_projects" ADD CONSTRAINT "raci_projects_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_matrices" ADD CONSTRAINT "raci_matrices_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_matrices" ADD CONSTRAINT "raci_matrices_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "raci_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_matrices" ADD CONSTRAINT "raci_matrices_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "raci_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_matrices" ADD CONSTRAINT "raci_matrices_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_matrices" ADD CONSTRAINT "raci_matrices_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_steps" ADD CONSTRAINT "raci_steps_matrix_id_fkey" FOREIGN KEY ("matrix_id") REFERENCES "raci_matrices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_steps" ADD CONSTRAINT "raci_steps_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_steps" ADD CONSTRAINT "raci_steps_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_assignments" ADD CONSTRAINT "raci_assignments_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "raci_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_assignments" ADD CONSTRAINT "raci_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_assignments" ADD CONSTRAINT "raci_assignments_delegated_to_user_id_fkey" FOREIGN KEY ("delegated_to_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_assignments" ADD CONSTRAINT "raci_assignments_delegated_by_id_fkey" FOREIGN KEY ("delegated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_consultations" ADD CONSTRAINT "raci_consultations_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "raci_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raci_consultations" ADD CONSTRAINT "raci_consultations_consultant_id_fkey" FOREIGN KEY ("consultant_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Lot 4 Partial Unique Index: at most 1 global workflow per product (subsidiary_id IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS "production_workflows_global_item_key" ON "production_workflows"("item_id") WHERE "subsidiary_id" IS NULL;

-- Backfill MaintenanceRecord.subsidiary_id from Equipment
UPDATE "maintenance_records" m
SET "subsidiary_id" = e."subsidiary_id"
FROM "equipment" e
WHERE m."equipment_id" = e."id" AND m."subsidiary_id" IS NULL;

-- Backfill Employee.user_id matching email + subsidiary_id when unambiguous
UPDATE "employees" e
SET "user_id" = u."id"
FROM "users" u
WHERE LOWER(e."email") = LOWER(u."email")
  AND e."subsidiary_id" = u."subsidiary_id"
  AND e."user_id" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "employees" e2 WHERE e2."user_id" = u."id"
  );

-- Backfill initial v1 version rows for existing CompanyDocument entries
INSERT INTO "company_document_versions" ("id", "document_id", "version_number", "file_url", "file_name", "uploaded_by", "created_at")
SELECT gen_random_uuid()::text, d."id", 1, d."file_url", d."document_name", d."created_by", d."created_at"
FROM "company_documents" d
ON CONFLICT ("document_id", "version_number") DO NOTHING;
