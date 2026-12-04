-- Les taux de TVA (ex. 19,25 % = 0.1925) exigent 4 décimales, comme tax_rates.rate.
ALTER TABLE "purchase_orders" ALTER COLUMN "tax_rate" SET DATA TYPE DECIMAL(5,4);
ALTER TABLE "expense_records" ALTER COLUMN "tax_rate" SET DATA TYPE DECIMAL(5,4);
