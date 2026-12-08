-- AlterTable
ALTER TABLE "order_item" ADD COLUMN     "quote_id" TEXT;
-- CreateIndex
CREATE UNIQUE INDEX "order_item_quote_id_key" ON "order_item"("quote_id");
-- AddForeignKey
ALTER TABLE "order_item" ADD CONSTRAINT "order_item_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
