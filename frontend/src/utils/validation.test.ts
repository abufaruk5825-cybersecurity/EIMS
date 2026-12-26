import { describe, it, expect } from 'vitest';
import { COUNTRIES, DEFAULT_COUNTRY_ISO, getCountryByIso } from './countries';
import {
  formatPhoneE164,
  parsePhoneWithCountry,
  validateEmail,
  validateIntegerRange,
  validateNonNegativeDecimal,
  validatePhone,
  validateStrongPassword,
} from './validation';

describe('international country codes', () => {
  it('defaults to Ethiopia (+251)', () => {
    expect(DEFAULT_COUNTRY_ISO).toBe('ET');
    const et = getCountryByIso(DEFAULT_COUNTRY_ISO);
    expect(et.name).toBe('Ethiopia');
    expect(et.dial).toBe('+251');
  });

  it('includes a broad worldwide catalog of countries', () => {
    expect(COUNTRIES.length).toBeGreaterThan(150);
    expect(getCountryByIso('US').dial).toBe('+1');
    expect(getCountryByIso('GB').dial).toBe('+44');
    expect(getCountryByIso('KE').dial).toBe('+254');
    expect(getCountryByIso('AE').dial).toBe('+971');
  });
});

describe('validatePhone', () => {
  it('accepts valid Ethiopian numbers (local, with trunk 0, or with +251)', () => {
    expect(validatePhone('911234567', 'ET', true)).toBe(true);
    expect(validatePhone('0911 234 567', 'ET', true)).toBe(true);
    expect(validatePhone('0712345678', 'ET', true)).toBe(true);
    expect(validatePhone('+251 911 234 567', 'ET', true)).toBe(true);
  });

  it('rejects invalid Ethiopian numbers with clear error messages', () => {
    expect(validatePhone('', 'ET', true)).toBe('Phone number is required');
    expect(validatePhone('91123', 'ET', true)).toContain('9 digits');
    expect(validatePhone('811234567', 'ET', true)).toContain('Ethiopia');
    expect(validatePhone('911abc567', 'ET', true)).toContain('digits');
  });

  it('validates numbers according to the selected country', () => {
    expect(validatePhone('202 555 0143', 'US', true)).toBe(true);
    expect(validatePhone('102 555 0143', 'US', true)).not.toBe(true);
    expect(validatePhone('712345678', 'KE', true)).toBe(true);
    expect(validatePhone('501234567', 'AE', true)).toBe(true);
    expect(validatePhone('7400123456', 'GB', true)).toBe(true);
  });

  it('allows empty value when optional', () => {
    expect(validatePhone('', 'ET', false)).toBe(true);
  });

  it('formats validated numbers into E.164', () => {
    expect(formatPhoneE164('0911 234 567', 'ET')).toBe('+251911234567');
    expect(formatPhoneE164('+251 911 234 567', 'ET')).toBe('+251911234567');
    expect(formatPhoneE164('  (202) 555-0143 ', 'US')).toBe('+12025550143');
    expect(formatPhoneE164('', 'ET')).toBeUndefined();
  });

  it('parses stored E.164 numbers back into country ISO and national digits', () => {
    expect(parsePhoneWithCountry('+251911234567')).toEqual({
      countryIso: 'ET',
      national: '911234567',
    });
    expect(parsePhoneWithCountry('+447400123456')).toEqual({
      countryIso: 'GB',
      national: '7400123456',
    });
    expect(parsePhoneWithCountry('')).toEqual({
      countryIso: 'ET',
      national: '',
    });
  });
});

describe('validateEmail', () => {
  it('accepts standard email addresses and empty optional emails', () => {
    expect(validateEmail('user@example.com', true)).toBe(true);
    expect(validateEmail('first.last+tag@sub.company.et', true)).toBe(true);
    expect(validateEmail('', false)).toBe(true);
  });

  it('rejects malformed email addresses', () => {
    expect(validateEmail('', true)).toBe('Email address is required');
    expect(validateEmail('plainaddress', false)).toContain('valid email');
    expect(validateEmail('user@domain', false)).toContain('valid email');
    expect(validateEmail('user..name@example.com', false)).toContain('consecutive dots');
  });
});

describe('numeric and password validators', () => {
  it('validates non-negative decimals', () => {
    expect(validateNonNegativeDecimal('0.00', 'Credit limit', { allowZero: true })).toBe(true);
    expect(validateNonNegativeDecimal('0', 'Price', { allowZero: false })).toContain('greater than 0');
    expect(validateNonNegativeDecimal('-5', 'Price')).toContain('valid number');
  });

  it('validates integer ranges', () => {
    expect(validateIntegerRange('30', 'Payment terms', 0, 365, true)).toBe(true);
    expect(validateIntegerRange('400', 'Payment terms', 0, 365, true)).toContain('between 0 and 365');
    expect(validateIntegerRange('12.5', 'Payment terms', 0, 365, true)).toContain('whole number');
  });

  it('validates strong passwords', () => {
    expect(validateStrongPassword('Admin@2026!')).toBe(true);
    expect(validateStrongPassword('weak')).toContain('at least 8');
    expect(validateStrongPassword('lowercase1!')).toContain('uppercase');
    expect(validateStrongPassword('NoSymbol123')).toContain('special character');
  });
});
