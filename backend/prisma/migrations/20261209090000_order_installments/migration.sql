-- CreateTable
CREATE TABLE "order_installments" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "trigger" "InstallmentTrigger" NOT NULL,
    "days" INTEGER,
    "due_date" TIMESTAMP(3),
    "percent" DECIMAL(5,2) NOT NULL,
    "amount_ttc" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "order_installments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "order_installments_order_id_idx" ON "order_installments"("order_id");

-- CreateIndex
CREATE INDEX "order_installments_due_date_idx" ON "order_installments"("due_date");

-- AddForeignKey
ALTER TABLE "order_installments" ADD CONSTRAINT "order_installments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

