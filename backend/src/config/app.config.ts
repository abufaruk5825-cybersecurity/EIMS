import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  trustProxy: process.env.TRUST_PROXY || 'false',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim()),
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  throttle: {
    ttl: parseInt(process.env.THROTTLE_TTL || '60000', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
  },
  auth: {
    maxFailedLogins: parseInt(process.env.MAX_FAILED_LOGINS || '5', 10),
    lockoutMinutes: parseInt(process.env.LOCKOUT_MINUTES || '15', 10),
  },
  customerJwt: {
    // Dedicated secret isolates customer realm from internal staff tokens.
    // In production, CUSTOMER_JWT_ACCESS_SECRET must be explicitly set and distinct.
    accessSecret:
      process.env.CUSTOMER_JWT_ACCESS_SECRET ||
      (process.env.NODE_ENV === 'production'
        ? undefined
        : process.env.JWT_ACCESS_SECRET
          ? `${process.env.JWT_ACCESS_SECRET}:customer`
          : undefined),
    accessExpiresIn: process.env.CUSTOMER_JWT_ACCESS_EXPIRES_IN || '15m',
  },
  onlineStore: {
    publicUrl: process.env.STORE_PUBLIC_URL || 'http://localhost:5173',
    chapaSecretKey: process.env.CHAPA_SECRET_KEY || '',
    chapaWebhookSecret: process.env.CHAPA_WEBHOOK_SECRET || '',
    chapaBaseUrl: process.env.CHAPA_BASE_URL || 'https://api.chapa.co/v1',
    telebirrEnabled: process.env.TELEBIRR_ENABLED === 'true',
    bankTransferInstructions:
      process.env.BANK_TRANSFER_INSTRUCTIONS ||
      'Transfer the exact order total and upload your payment receipt from your order page.',
  },
}));
