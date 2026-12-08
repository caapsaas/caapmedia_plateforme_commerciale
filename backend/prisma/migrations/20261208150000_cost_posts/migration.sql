-- CreateEnum
CREATE TYPE "CostPostKind" AS ENUM ('MATERIAL', 'PER_PIECE', 'PER_UNIT', 'FLAT', 'MACHINE');

-- CreateTable
CREATE TABLE "cost_posts" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(30),
    "label" VARCHAR(160) NOT NULL,
    "kind" "CostPostKind" NOT NULL,
    "unit_label" VARCHAR(60),
    "material_item_id" TEXT,
    "equipment_id" TEXT,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cost_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_post_rates" (
    "id" TEXT NOT NULL,
    "cost_post_id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "rate" DECIMAL(15,4) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cost_post_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cost_posts_code_key" ON "cost_posts"("code");

-- CreateIndex
CREATE INDEX "cost_posts_is_active_display_order_idx" ON "cost_posts"("is_active", "display_order");

-- CreateIndex
CREATE INDEX "cost_post_rates_subsidiary_id_idx" ON "cost_post_rates"("subsidiary_id");

-- CreateIndex
CREATE UNIQUE INDEX "cost_post_rates_cost_post_id_subsidiary_id_key" ON "cost_post_rates"("cost_post_id", "subsidiary_id");

-- AddForeignKey
ALTER TABLE "cost_posts" ADD CONSTRAINT "cost_posts_material_item_id_fkey" FOREIGN KEY ("material_item_id") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_posts" ADD CONSTRAINT "cost_posts_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_post_rates" ADD CONSTRAINT "cost_post_rates_cost_post_id_fkey" FOREIGN KEY ("cost_post_id") REFERENCES "cost_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_post_rates" ADD CONSTRAINT "cost_post_rates_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

