-- Additive migration: Complete multi-currency accounting safeguards
-- Zero existing monetary values are modified, converted, deleted, or overwritten.
-- Historical records remain NULL / unclassified until explicitly verified by an operator.
-- Requires 20261226010500_add_multi_currency_support ("CurrencyCode" enum & online_refunds table) to be applied first.

-- 1. PurchaseOrder explicit currency (PurchaseOrderItem inherits parent PO currency)
ALTER TABLE "purchase_orders" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
CREATE INDEX IF NOT EXISTS "purchase_orders_currency_createdAt_idx" ON "purchase_orders"("currency", "createdAt");

-- 2. Separate per-currency customer credit limits (legacy customers.creditLimit / creditCurrency preserved untouched)
CREATE TABLE IF NOT EXISTS "customer_credit_limits" (
  "id"              TEXT NOT NULL,
  "customerId"      TEXT NOT NULL,
  "currency"        "CurrencyCode" NOT NULL,
  "creditLimit"     DECIMAL(19, 4) NOT NULL DEFAULT 0,
  "paymentTermDays" INTEGER NOT NULL DEFAULT 0,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_credit_limits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_credit_limits_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "customer_credit_limits_customerId_currency_key"
  ON "customer_credit_limits"("customerId", "currency");
CREATE INDEX IF NOT EXISTS "customer_credit_limits_customerId_idx"
  ON "customer_credit_limits"("customerId");

-- 3. Historical unit-cost snapshots and currency on SaleItem & WholesaleInvoiceItem
ALTER TABLE "sale_items" ADD COLUMN IF NOT EXISTS "unitCostSnapshot" DECIMAL(19, 4);
ALTER TABLE "sale_items" ADD COLUMN IF NOT EXISTS "costCurrency" "CurrencyCode";

ALTER TABLE "wholesale_invoice_items" ADD COLUMN IF NOT EXISTS "unitCostSnapshot" DECIMAL(19, 4);
ALTER TABLE "wholesale_invoice_items" ADD COLUMN IF NOT EXISTS "costCurrency" "CurrencyCode";

-- 4. Explicit ETB currency & DB constraint on OnlineRefund
ALTER TABLE "online_refunds" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'ETB';
DO $$ BEGIN
  ALTER TABLE "online_refunds"
    ADD CONSTRAINT "online_refunds_currency_etb_check" CHECK ("currency" = 'ETB');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
