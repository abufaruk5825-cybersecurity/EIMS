import { validateEnv } from './env.validation';

describe('validateEnv (M10 startup guard)', () => {
  const validProd = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_ACCESS_SECRET: 'a'.repeat(48),
    JWT_REFRESH_SECRET: 'b'.repeat(48),
    CUSTOMER_JWT_ACCESS_SECRET: 'c'.repeat(48),
    ALLOWED_ORIGINS: 'https://eims.example.com',
  };

  it('allows test environment without requiring production secrets', () => {
    expect(() => validateEnv({ NODE_ENV: 'test' })).not.toThrow();
  });

  it('rejects production startup when required secrets are missing', () => {
    expect(() =>
      validateEnv({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@localhost:5432/db' }),
    ).toThrow(/missing/i);
  });

  it('rejects production startup when customer JWT secret matches staff secret', () => {
    expect(() =>
      validateEnv({ ...validProd, CUSTOMER_JWT_ACCESS_SECRET: validProd.JWT_ACCESS_SECRET }),
    ).toThrow(/distinct/i);
  });

  it('rejects placeholder CHANGE_ME secrets in production', () => {
    expect(() =>
      validateEnv({ ...validProd, JWT_ACCESS_SECRET: 'CHANGE_ME_' + 'x'.repeat(40) }),
    ).toThrow(/strong secret/i);
  });

  it('rejects wildcard or http ALLOWED_ORIGINS in production', () => {
    expect(() => validateEnv({ ...validProd, ALLOWED_ORIGINS: '*' })).toThrow(/https/i);
    expect(() => validateEnv({ ...validProd, ALLOWED_ORIGINS: 'http://eims.example.com' })).toThrow(/https/i);
  });

  it('rejects invalid PORT and TRUST_PROXY values', () => {
    expect(() => validateEnv({ ...validProd, PORT: '99999' })).toThrow(/PORT/i);
    expect(() => validateEnv({ ...validProd, TRUST_PROXY: 'invalid-mode' })).toThrow(/TRUST_PROXY/i);
    expect(() => validateEnv({ ...validProd, PORT: '3000', TRUST_PROXY: '1' })).not.toThrow();
  });

  it('accepts valid distinct production secrets and https origins', () => {
    expect(() => validateEnv(validProd)).not.toThrow();
  });
});
