import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

export const ALLOWED_CURRENCIES = ['ETB', 'USD'] as const;
export type SupportedCurrency = (typeof ALLOWED_CURRENCIES)[number];

export function isSupportedCurrency(value: unknown): value is SupportedCurrency {
  return value === 'ETB' || value === 'USD';
}

export function assertSameCurrency(
  expected: string | null | undefined,
  actual: string | null | undefined,
  context: string,
): void {
  if (!expected || !actual) return;
  if (expected !== actual) {
    throw new BadRequestException(
      `Currency mismatch for ${context}: expected ${expected}, received ${actual}`,
    );
  }
}

export interface OnlinePriceableVariant {
  sku?: string;
  retailPrice: unknown;
  onlinePrice?: unknown;
  priceCurrency?: string | null;
}

/**
 * Resolves a variant's authoritative ETB online price.
 * Returns null if the variant has NO explicit ETB onlinePrice AND its
 * priceCurrency is not 'ETB' (prevents USD or unknown-currency retail prices
 * from being charged as ETB on the Online Store or Chapa).
 */
export function resolveOnlineEtbPrice(variant: OnlinePriceableVariant): Decimal | null {
  if (variant.onlinePrice !== undefined && variant.onlinePrice !== null && String(variant.onlinePrice).trim() !== '') {
    const explicit = new Decimal(String(variant.onlinePrice));
    return explicit.gt(0) ? explicit : null;
  }
  if (variant.priceCurrency === 'ETB') {
    const retail = new Decimal(String(variant.retailPrice));
    return retail.gt(0) ? retail : null;
  }
  return null;
}

/**
 * Sums amounts grouped strictly by currency code (never adds USD + ETB together).
 * Legacy rows with null/empty currency are placed under 'UNSPECIFIED'.
 */
export function sumByCurrency<T>(
  rows: T[],
  getCurrency: (row: T) => string | null | undefined,
  getAmount: (row: T) => unknown,
): Record<string, string> {
  const buckets = new Map<string, Decimal>();
  for (const row of rows) {
    const rawCur = getCurrency(row);
    const key = rawCur === 'ETB' || rawCur === 'USD' ? rawCur : 'UNSPECIFIED';
    const amt = new Decimal(String(getAmount(row) ?? '0'));
    buckets.set(key, (buckets.get(key) ?? new Decimal(0)).plus(amt));
  }
  const out: Record<string, string> = {};
  for (const [k, v] of buckets.entries()) {
    out[k] = v.toFixed(4);
  }
  return out;
}

export function formatMoneyWithCurrency(
  amount: unknown,
  currency: string | null | undefined,
): string {
  const num = Number(amount ?? 0);
  const formatted = Number.isFinite(num)
    ? num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '0.00';
  if (currency === 'ETB' || currency === 'USD') {
    return `${currency} ${formatted}`;
  }
  return `${formatted} (unspecified)`;
}
