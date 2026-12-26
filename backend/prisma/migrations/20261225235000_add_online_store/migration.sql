-- Additive migration for EIMS Online Store (preserves all existing records)

-- 1. Extend existing enums
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'ONLINE_RESERVATION';
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'ONLINE_RESERVATION_RELEASE';
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'ONLINE_SALE';
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'ONLINE_RETURN';
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'ONLINE_RETURN_DAMAGED';
ALTER TYPE "StockState" ADD VALUE IF NOT EXISTS 'RESERVED_FOR_ONLINE';

-- 2. Create new enums
DO $$ BEGIN
  CREATE TYPE "OnlineOrderStatus" AS ENUM (
    'PENDING_PAYMENT', 'PENDING_CONFIRMATION', 'CONFIRMED', 'PROCESSING',
    'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REFUNDED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "OnlinePaymentStatus" AS ENUM (
    'UNPAID', 'AWAITING_VERIFICATION', 'PARTIALLY_PAID', 'PAID',
    'FAILED', 'REFUND_PENDING', 'REFUNDED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "OnlinePaymentMethod" AS ENUM ('CHAPA', 'TELEBIRR', 'BANK_TRANSFER', 'CASH_ON_DELIVERY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "OnlineDeliveryMethod" AS ENUM ('DELIVERY', 'STORE_PICKUP');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "OnlineRefundStatus" AS ENUM ('PENDING', 'APPROVED', 'PROCESSED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Additive columns on existing tables (safe defaults, existing products stay unpublished)
ALTER TABLE "warehouses" ADD COLUMN IF NOT EXISTS "isOnlineFulfillment" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "isPublished" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "slug" TEXT;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "shortDescription" TEXT;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "specifications" JSONB;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "seoTitle" TEXT;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "seoDescription" TEXT;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "featuredOrder" INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS "products_slug_key" ON "products"("slug");

ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "isPublishedOnline" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "onlinePrice" DECIMAL(19,4);
ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "weightGrams" INTEGER;

ALTER TABLE "stock_balances" ADD COLUMN IF NOT EXISTS "onlineResvQty" DECIMAL(19,4) NOT NULL DEFAULT 0;

-- 4. New Online Store tables
CREATE TABLE IF NOT EXISTS "customer_accounts" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT,
  "passwordHash" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "isEmailVerified" BOOLEAN NOT NULL DEFAULT false,
  "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
  "lockedUntil" TIMESTAMP(3),
  "lastLoginAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_accounts_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "customer_accounts_customerId_key" ON "customer_accounts"("customerId");
CREATE UNIQUE INDEX IF NOT EXISTS "customer_accounts_email_key" ON "customer_accounts"("email");
CREATE UNIQUE INDEX IF NOT EXISTS "customer_accounts_phone_key" ON "customer_accounts"("phone");

CREATE TABLE IF NOT EXISTS "customer_refresh_tokens" (
  "id" TEXT NOT NULL,
  "customerAccountId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ipAddress" TEXT,
  CONSTRAINT "customer_refresh_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_refresh_tokens_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "customer_refresh_tokens_token_key" ON "customer_refresh_tokens"("token");

CREATE TABLE IF NOT EXISTS "customer_addresses" (
  "id" TEXT NOT NULL,
  "customerAccountId" TEXT NOT NULL,
  "label" TEXT,
  "recipientName" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "region" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "subCity" TEXT,
  "streetAddress" TEXT NOT NULL,
  "notes" TEXT,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_addresses_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "online_carts" (
  "id" TEXT NOT NULL,
  "customerAccountId" TEXT,
  "guestTokenHash" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "online_carts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "online_carts_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "online_carts_customerAccountId_key" ON "online_carts"("customerAccountId");
CREATE UNIQUE INDEX IF NOT EXISTS "online_carts_guestTokenHash_key" ON "online_carts"("guestTokenHash");

CREATE TABLE IF NOT EXISTS "online_cart_items" (
  "id" TEXT NOT NULL,
  "cartId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "quantity" DECIMAL(19,4) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "online_cart_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "online_cart_items_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "online_carts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "online_cart_items_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "online_cart_items_cartId_variantId_key" ON "online_cart_items"("cartId", "variantId");

CREATE TABLE IF NOT EXISTS "online_orders" (
  "id" TEXT NOT NULL,
  "orderNumber" TEXT NOT NULL,
  "trackingCode" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "customerAccountId" TEXT,
  "branchId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "status" "OnlineOrderStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
  "paymentStatus" "OnlinePaymentStatus" NOT NULL DEFAULT 'UNPAID',
  "paymentMethod" "OnlinePaymentMethod" NOT NULL,
  "deliveryMethod" "OnlineDeliveryMethod" NOT NULL DEFAULT 'DELIVERY',
  "shippingAddressSnapshot" JSONB,
  "subtotal" DECIMAL(19,4) NOT NULL,
  "discountTotal" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "shippingFee" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "taxTotal" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total" DECIMAL(19,4) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'ETB',
  "reservationExpiresAt" TIMESTAMP(3),
  "stockDeductedAt" TIMESTAMP(3),
  "customerNotes" TEXT,
  "internalNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "online_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "online_orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "online_orders_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "online_orders_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "online_orders_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "online_orders_orderNumber_key" ON "online_orders"("orderNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "online_orders_trackingCode_key" ON "online_orders"("trackingCode");
CREATE UNIQUE INDEX IF NOT EXISTS "online_orders_idempotencyKey_key" ON "online_orders"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "online_orders_status_paymentStatus_idx" ON "online_orders"("status", "paymentStatus");
CREATE INDEX IF NOT EXISTS "online_orders_customerAccountId_createdAt_idx" ON "online_orders"("customerAccountId", "createdAt");
CREATE INDEX IF NOT EXISTS "online_orders_reservationExpiresAt_idx" ON "online_orders"("reservationExpiresAt");

CREATE TABLE IF NOT EXISTS "online_order_items" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "productNameSnapshot" TEXT NOT NULL,
  "skuSnapshot" TEXT NOT NULL,
  "attributesSnapshot" JSONB,
  "imageUrlSnapshot" TEXT,
  "quantity" DECIMAL(19,4) NOT NULL,
  "unitPriceSnapshot" DECIMAL(19,4) NOT NULL,
  "lineTotal" DECIMAL(19,4) NOT NULL,
  CONSTRAINT "online_order_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "online_order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "online_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "online_order_items_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "online_order_status_history" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "fromStatus" "OnlineOrderStatus",
  "toStatus" "OnlineOrderStatus" NOT NULL,
  "note" TEXT,
  "actorType" TEXT NOT NULL,
  "actorId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "online_order_status_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "online_order_status_history_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "online_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "online_order_status_history_orderId_createdAt_idx" ON "online_order_status_history"("orderId", "createdAt");

CREATE TABLE IF NOT EXISTS "online_payments" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "provider" "OnlinePaymentMethod" NOT NULL,
  "providerTxRef" TEXT NOT NULL,
  "providerEventId" TEXT,
  "status" "OnlinePaymentStatus" NOT NULL DEFAULT 'UNPAID',
  "amount" DECIMAL(19,4) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'ETB',
  "bankReceiptPath" TEXT,
  "verifiedById" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "rawPayloadSanitized" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "online_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "online_payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "online_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "online_payments_providerTxRef_key" ON "online_payments"("providerTxRef");
CREATE UNIQUE INDEX IF NOT EXISTS "online_payments_providerEventId_key" ON "online_payments"("providerEventId");
CREATE INDEX IF NOT EXISTS "online_payments_orderId_idx" ON "online_payments"("orderId");

CREATE TABLE IF NOT EXISTS "online_refunds" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "paymentId" TEXT,
  "amount" DECIMAL(19,4) NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "OnlineRefundStatus" NOT NULL DEFAULT 'PENDING',
  "providerRefundRef" TEXT,
  "processedById" TEXT,
  "processedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "online_refunds_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "online_refunds_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "online_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "online_refunds_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "online_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
