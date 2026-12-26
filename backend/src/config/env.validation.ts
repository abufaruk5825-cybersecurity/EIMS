/**
 * Startup environment validator for EIMS backend.
 * Rejects missing, weak, or unsafe configuration in production before listening on any port.
 */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const nodeEnv = String(config.NODE_ENV ?? 'development');
  const dbUrl = String(config.DATABASE_URL ?? '').trim();

  if (!dbUrl && nodeEnv !== 'test') {
    throw new Error('Environment validation failed: DATABASE_URL is required.');
  }

  if (config.PORT !== undefined && String(config.PORT).trim() !== '') {
    const portNum = Number(config.PORT);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error('Environment validation failed: PORT must be an integer between 1 and 65535.');
    }
  }

  if (config.TRUST_PROXY !== undefined && String(config.TRUST_PROXY).trim() !== '') {
    const tp = String(config.TRUST_PROXY).trim().toLowerCase();
    const isValid =
      tp === 'true' ||
      tp === 'false' ||
      /^\d+$/.test(tp) ||
      tp === 'loopback' ||
      tp === 'linklocal' ||
      tp === 'uniquelocal';
    if (!isValid) {
      throw new Error(
        'Environment validation failed: TRUST_PROXY must be true, false, a hop count integer, or loopback/linklocal/uniquelocal.',
      );
    }
  }

  if (nodeEnv === 'production') {
    const required = [
      'DATABASE_URL',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'CUSTOMER_JWT_ACCESS_SECRET',
      'ALLOWED_ORIGINS',
    ];
    const missing = required.filter((k) => !String(config[k] ?? '').trim());
    if (missing.length > 0) {
      throw new Error(
        `Production environment validation failed: missing ${missing.join(', ')}.`,
      );
    }

    const origins = String(config.ALLOWED_ORIGINS)
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    if (origins.length === 0) {
      throw new Error('Production environment validation failed: ALLOWED_ORIGINS must not be empty.');
    }
    for (const origin of origins) {
      if (origin === '*' || !origin.startsWith('https://')) {
        throw new Error(
          `Production environment validation failed: ALLOWED_ORIGINS entry "${origin}" must be an explicit https:// origin (no wildcards or plain http).`,
        );
      }
    }

    const access = String(config.JWT_ACCESS_SECRET);
    const refresh = String(config.JWT_REFRESH_SECRET);
    const customer = String(config.CUSTOMER_JWT_ACCESS_SECRET);
    for (const [name, val] of [
      ['JWT_ACCESS_SECRET', access],
      ['JWT_REFRESH_SECRET', refresh],
      ['CUSTOMER_JWT_ACCESS_SECRET', customer],
    ] as const) {
      if (val.length < 32 || val.includes('CHANGE_ME')) {
        throw new Error(
          `Production environment validation failed: ${name} must be a strong secret (>= 32 chars).`,
        );
      }
    }
    if (access === refresh || access === customer || refresh === customer) {
      throw new Error(
        'Production environment validation failed: JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, and CUSTOMER_JWT_ACCESS_SECRET must all be distinct.',
      );
    }
  }

  return config;
}
