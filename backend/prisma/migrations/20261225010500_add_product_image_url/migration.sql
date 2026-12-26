-- Additive migration: add optional product-level image URL / storage reference
ALTER TABLE "products" ADD COLUMN "imageUrl" TEXT;
