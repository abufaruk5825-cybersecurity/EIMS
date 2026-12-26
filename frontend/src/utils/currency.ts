export type SupportedCurrency = 'ETB' | 'USD';

export const CURRENCY_OPTIONS: Array<{ value: SupportedCurrency; label: string }> = [
  { value: 'ETB', label: 'ETB (Ethiopian Birr)' },
  { value: 'USD', label: 'USD (US Dollar)' },
];

/**
 * Formats a monetary value strictly with its authoritative currency code.
 * Never invents '$' for an unknown/legacy currency.
 */
export function formatCurrency(
  amount: string | number | null | undefined,
  currency?: string | null,
): string {
  const num = Number(amount ?? 0);
  const formatted = Number.isFinite(num)
    ? num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '0.00';
  if (currency === 'ETB' || currency === 'USD') {
    return `${currency} ${formatted}`;
  }
  return `${formatted} (Currency not classified)`;
}

/**
 * Formats a currency-grouped map (e.g. { ETB: "1000.0000", USD: "50.0000" }).
 * Keeps ETB and USD strictly separate — never adds them together.
 */
export function formatCurrencyBreakdown(
  byCurrency?: Record<string, string> | null,
  fallbackAmount?: string | number | null,
): string {
  if (!byCurrency || Object.keys(byCurrency).length === 0) {
    return formatCurrency(fallbackAmount ?? 0, null);
  }
  const entries = Object.entries(byCurrency);
  entries.sort(([a], [b]) => {
    const order = (c: string) => (c === 'ETB' ? 0 : c === 'USD' ? 1 : 2);
    return order(a) - order(b);
  });
  return entries.map(([cur, val]) => formatCurrency(val, cur === 'UNSPECIFIED' ? null : cur)).join(' · ');
}

/**
 * Checks whether a variant can be published online (ETB-only storefront).
 */
export function canPublishVariantOnline(variant: {
  priceCurrency?: string | null;
  onlinePrice?: string | null;
}): boolean {
  const explicit = (variant.onlinePrice ?? '').trim();
  if (explicit && Number(explicit) > 0) return true;
  return variant.priceCurrency === 'ETB';
}
