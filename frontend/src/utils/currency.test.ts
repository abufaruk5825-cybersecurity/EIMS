import { describe, it, expect } from 'vitest';
import {
  canPublishVariantOnline,
  formatCurrency,
  formatCurrencyBreakdown,
} from './currency';

describe('currency utils', () => {
  it('formats ETB, USD, and legacy unspecified currencies honestly', () => {
    expect(formatCurrency('1250.5', 'ETB')).toBe('ETB 1,250.50');
    expect(formatCurrency(99.9, 'USD')).toBe('USD 99.90');
    expect(formatCurrency('500', null)).toBe('500.00 (Currency not classified)');
  });

  it('formats currency breakdown maps without merging USD and ETB', () => {
    const out = formatCurrencyBreakdown({ USD: '100', ETB: '2500' });
    expect(out).toBe('ETB 2,500.00 · USD 100.00');
  });

  it('checks online publication eligibility (ETB only or explicit ETB onlinePrice)', () => {
    expect(canPublishVariantOnline({ priceCurrency: 'ETB', onlinePrice: null })).toBe(true);
    expect(canPublishVariantOnline({ priceCurrency: 'USD', onlinePrice: '45000' })).toBe(true);
    expect(canPublishVariantOnline({ priceCurrency: 'USD', onlinePrice: null })).toBe(false);
    expect(canPublishVariantOnline({ priceCurrency: null, onlinePrice: '' })).toBe(false);
  });
});
