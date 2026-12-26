-- Additive migration: Complete Supplier Returns with line items, stock deduction tracking, and currency
-- Requires 20261226010500_add_multi_currency_support ("CurrencyCode" enum) to be applied first.
-- Zero existing rows modified, converted, deleted, or overwritten.

ALTER TABLE "supplier_returns" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;
ALTER TABLE "supplier_returns" ADD COLUMN IF NOT EXISTS "currency" "CurrencyCode";
ALTER TABLE "supplier_returns" ADD COLUMN IF NOT EXISTS "totalAmount" DECIMAL(19, 4);
ALTER TABLE "supplier_returns" ADD COLUMN IF NOT EXISTS "approvedById" TEXT;
ALTER TABLE "supplier_returns" ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "supplier_returns_currency_createdAt_idx" ON "supplier_returns"("currency", "createdAt");

CREATE TABLE IF NOT EXISTS "supplier_return_items" (
  "id"               TEXT NOT NULL,
  "returnId"         TEXT NOT NULL,
  "variantId"        TEXT NOT NULL,
  "quantity"         DECIMAL(19, 4) NOT NULL,
  "unitCostSnapshot" DECIMAL(19, 4) NOT NULL,
  "costCurrency"     "CurrencyCode",
  "fromState"        TEXT NOT NULL DEFAULT 'ON_HAND',
  "movementId"       TEXT,
  CONSTRAINT "supplier_return_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supplier_return_items_returnId_fkey"
    FOREIGN KEY ("returnId") REFERENCES "supplier_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "supplier_return_items_returnId_idx" ON "supplier_return_items"("returnId");
