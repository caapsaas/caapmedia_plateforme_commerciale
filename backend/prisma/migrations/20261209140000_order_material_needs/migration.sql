-- CreateTable
CREATE TABLE "order_material_needs" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "order_item_id" TEXT,
    "item_id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "planned_qty" DECIMAL(15,4) NOT NULL,
    "reserved_qty" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "consumed_qty" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "planned_unit_cost" DECIMAL(15,4) NOT NULL,
    "consumed_cost" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_material_needs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "order_material_needs_order_id_idx" ON "order_material_needs"("order_id");

-- CreateIndex
CREATE INDEX "order_material_needs_subsidiary_id_item_id_idx" ON "order_material_needs"("subsidiary_id", "item_id");

-- AddForeignKey
ALTER TABLE "order_material_needs" ADD CONSTRAINT "order_material_needs_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_material_needs" ADD CONSTRAINT "order_material_needs_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_material_needs" ADD CONSTRAINT "order_material_needs_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_material_needs" ADD CONSTRAINT "order_material_needs_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

