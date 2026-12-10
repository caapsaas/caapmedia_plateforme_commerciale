-- AlterTable
ALTER TABLE "attendance_records" ADD COLUMN     "assist_reason" VARCHAR(255),
ADD COLUMN     "recorded_by_name" VARCHAR(255),
ADD COLUMN     "recorded_by_user_id" TEXT,
ADD COLUMN     "source" VARCHAR(30) NOT NULL DEFAULT 'QR_MOBILE';

-- AlterTable
ALTER TABLE "subsidiaries" ADD COLUMN     "max_gps_accuracy_meters" INTEGER NOT NULL DEFAULT 200;
