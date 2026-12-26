-- Additive migration: Multi-Currency support (USD & ETB for internal channels; ETB only for Online Store)
-- Zero existing monetary values are modified, converted, deleted, or overwritten.
-- Historical rows keep currency = NULL until explicitly classified by an operator.

DO $$ BEGIN
  CREATE TYPE "CurrencyCode" AS ENUM ('ETB', 'USD');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Catalog pricing currency
ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "priceCurrency" "CurrencyCode";
ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "costCurrency" "CurrencyCode";
ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "onlineCurrency" "CurrencyCode" NOT NULL DEFAULT 'ETB';
CREATE INDEX IF NOT EXISTS "product_variants_priceCurrency_idx" ON "product_variants"("priceCurrency");

-- Customer credit currency
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "creditCurrency" "CurrencyCode";

-- Purchasing currency
ALTER TABLE "purchase_receipt_items" ADD COLUMN IF NOT EXISTS "costCurrency" "CurrencyCode";
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
ALTER TABLE "supplier_payments" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";

-- Retail sales currency
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
CREATE INDEX IF NOT EXISTS "sales_currency_completedAt_idx" ON "sales"("currency", "completedAt");
ALTER TABLE "sale_payments" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
ALTER TABLE "sale_returns" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";

-- Wholesale currency
ALTER TABLE "quotations" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
ALTER TABLE "sales_orders" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
ALTER TABLE "wholesale_invoices" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
CREATE INDEX IF NOT EXISTS "wholesale_invoices_currency_issuedAt_idx" ON "wholesale_invoices"("currency", "issuedAt");
ALTER TABLE "wholesale_payments" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
ALTER TABLE "credit_notes" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";

-- Repair & Service currency
ALTER TABLE "repair_jobs" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
ALTER TABLE "repair_job_parts" ADD COLUMN IF NOT EXISTS "unitCostCurrency" "CurrencyCode";
ALTER TABLE "repair_invoices" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
CREATE INDEX IF NOT EXISTS "repair_invoices_currency_issuedAt_idx" ON "repair_invoices"("currency", "issuedAt");
ALTER TABLE "repair_payments" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";

-- Hard DB guarantees: Online Store orders and payments are ETB only
DO $$ BEGIN
  ALTER TABLE "online_orders"
    ADD CONSTRAINT "online_orders_currency_etb_check" CHECK ("currency" = 'ETB');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "online_payments"
    ADD CONSTRAINT "online_payments_currency_etb_check" CHECK ("currency" = 'ETB');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
