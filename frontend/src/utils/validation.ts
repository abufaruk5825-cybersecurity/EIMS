import { COUNTRIES, CountryCode, DEFAULT_COUNTRY_ISO, getCountryByIso } from './countries';

/** Standard RFC-style email pattern requiring domain + 2+ letter TLD. */
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export function validateEmail(raw: string, required = false): string | true {
  const value = raw.trim();
  if (!value) return required ? 'Email address is required' : true;
  if (value.length > 254) return 'Email address is too long';
  if (value.includes('..')) return 'Email address cannot contain consecutive dots';
  if (!EMAIL_REGEX.test(value)) {
    return 'Enter a valid email address (e.g. name@example.com)';
  }
  return true;
}

/**
 * Strips formatting characters, an optional matching dial code prefix,
 * and a single leading trunk '0' so numbers like "0911 234 567" or
 * "+251 911 234 567" normalize cleanly to national digits "911234567".
 */
export function extractNationalDigits(raw: string, country: CountryCode): string {
  const trimmed = raw.trim();
  const dialDigits = country.dial.replace(/\D/g, '');
  let digits = trimmed.replace(/\D/g, '');

  if (trimmed.startsWith('+') || trimmed.startsWith('00')) {
    const withoutIdd = trimmed.startsWith('00') ? digits.slice(2) : digits;
    if (withoutIdd.startsWith(dialDigits)) {
      digits = withoutIdd.slice(dialDigits.length);
    } else {
      digits = withoutIdd;
    }
  } else if (digits.length > country.maxDigits && digits.startsWith(dialDigits)) {
    digits = digits.slice(dialDigits.length);
  }

  // Strip a single trunk prefix 0 if it makes the length exceed minDigits
  if (digits.startsWith('0') && digits.length > country.minDigits) {
    digits = digits.slice(1);
  }

  return digits;
}

export function validatePhone(
  raw: string,
  countryIso: string,
  required = false,
): string | true {
  const value = raw.trim();
  if (!value) return required ? 'Phone number is required' : true;

  if (/[^0-9+\-()\s]/.test(value)) {
    return 'Phone number may only contain digits, spaces, +, -, and parentheses';
  }

  const country = getCountryByIso(countryIso);
  const national = extractNationalDigits(value, country);

  if (national.length < country.minDigits || national.length > country.maxDigits) {
    const range =
      country.minDigits === country.maxDigits
        ? `${country.minDigits} digits`
        : `${country.minDigits}–${country.maxDigits} digits`;
    return `${country.name} (${country.dial}) phone number must be ${range} (e.g. ${country.example})`;
  }

  if (country.pattern && !country.pattern.test(national)) {
    return country.hint
      ? `Invalid ${country.name} number: ${country.hint}`
      : `Enter a valid ${country.name} phone number (e.g. ${country.example})`;
  }

  return true;
}

/**
 * Splits a stored phone number (e.g. "+251911234567" or "+447400123456")
 * into the best-matching country ISO code and national digits.
 */
export function parsePhoneWithCountry(raw?: string | null): {
  countryIso: string;
  national: string;
} {
  const value = (raw ?? '').trim();
  if (!value) return { countryIso: DEFAULT_COUNTRY_ISO, national: '' };

  if (value.startsWith('+')) {
    const digitsOnly = value.replace(/[^\d+]/g, '');
    // Match longest dial code first so "+251" wins over "+25" or "+1"
    const sorted = [...COUNTRIES].sort(
      (a, b) => b.dial.length - a.dial.length || (a.iso === DEFAULT_COUNTRY_ISO ? -1 : 1),
    );
    const match = sorted.find((c) => digitsOnly.startsWith(c.dial));
    if (match) {
      return {
        countryIso: match.iso,
        national: digitsOnly.slice(match.dial.length),
      };
    }
  }

  return { countryIso: DEFAULT_COUNTRY_ISO, national: value };
}

/** Formats a validated national number into E.164 (e.g. "+251911234567"). */
export function formatPhoneE164(raw: string, countryIso: string): string | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  const country = getCountryByIso(countryIso);
  const national = extractNationalDigits(value, country);
  if (!national) return undefined;
  return `${country.dial}${national}`;
}

export function validateNonNegativeDecimal(
  raw: string,
  label: string,
  { allowZero = true, maxDecimals = 4 }: { allowZero?: boolean; maxDecimals?: number } = {},
): string | true {
  const value = raw.trim();
  if (!value) return `${label} is required`;
  const re = new RegExp(`^\\d{1,12}(\\.\\d{1,${maxDecimals}})?$`);
  if (!re.test(value)) {
    return `${label} must be a valid number (max ${maxDecimals} decimals)`;
  }
  const num = parseFloat(value);
  if (!Number.isFinite(num) || num < 0) return `${label} cannot be negative`;
  if (!allowZero && num <= 0) return `${label} must be greater than 0`;
  return true;
}

export function validateIntegerRange(
  raw: string,
  label: string,
  min: number,
  max: number,
  required = false,
): string | true {
  const value = raw.trim();
  if (!value) return required ? `${label} is required` : true;
  if (!/^-?\d+$/.test(value)) return `${label} must be a whole number`;
  const n = parseInt(value, 10);
  if (n < min || n > max) return `${label} must be between ${min} and ${max}`;
  return true;
}

export function validateStrongPassword(raw: string): string | true {
  if (!raw) return 'Password is required';
  if (raw.length < 8) return 'Password must be at least 8 characters';
  if (raw.length > 128) return 'Password must be 128 characters or fewer';
  if (!/[A-Z]/.test(raw)) return 'Include at least one uppercase letter';
  if (!/[a-z]/.test(raw)) return 'Include at least one lowercase letter';
  if (!/\d/.test(raw)) return 'Include at least one number';
  if (!/[^A-Za-z0-9]/.test(raw)) return 'Include at least one special character (e.g. !@#$)';
  return true;
}
