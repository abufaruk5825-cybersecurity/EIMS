import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import * as express from 'express';
import * as fs from 'fs';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { PRODUCT_UPLOAD_DIR } from './modules/products/product-image.util';

async function bootstrap() {
  const isProd = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: isProd ? ['error', 'warn', 'log'] : ['error', 'warn', 'log', 'debug'],
  });

  const config = app.get(ConfigService);
  const nodeEnv = config.get<string>('NODE_ENV', 'development');
  const port = config.get<number>('PORT', 3000);
  const allowedOrigins = config
    .get<string>('ALLOWED_ORIGINS', 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim());

  // Fail fast in production if JWT realms are missing or share a signing secret
  if (nodeEnv === 'production') {
    const staffSecret = config.get<string>('app.jwt.accessSecret');
    const customerSecret = config.get<string>('app.customerJwt.accessSecret');
    if (!staffSecret || !customerSecret) {
      throw new Error(
        'Production startup blocked: JWT_ACCESS_SECRET and CUSTOMER_JWT_ACCESS_SECRET must both be set.',
      );
    }
    if (staffSecret === customerSecret) {
      throw new Error(
        'Production startup blocked: CUSTOMER_JWT_ACCESS_SECRET must be distinct from JWT_ACCESS_SECRET.',
      );
    }
  }

  // Configure Express trust proxy explicitly so req.ip cannot be spoofed via X-Forwarded-For
  const trustProxyRaw = String(config.get<string>('app.trustProxy', 'false')).trim().toLowerCase();
  const expressApp = app.getHttpAdapter().getInstance() as express.Express;
  if (trustProxyRaw === 'true') {
    expressApp.set('trust proxy', 1);
  } else if (/^\d+$/.test(trustProxyRaw)) {
    expressApp.set('trust proxy', parseInt(trustProxyRaw, 10));
  } else if (trustProxyRaw && trustProxyRaw !== 'false') {
    expressApp.set('trust proxy', trustProxyRaw);
  } else {
    expressApp.set('trust proxy', false);
  }

  // ── Security headers ──────────────────────────────────────────────────────
  app.use(helmet());

  // ── Safe static serving for uploaded product images (proxied under /api) ──
  fs.mkdirSync(PRODUCT_UPLOAD_DIR, { recursive: true });
  app.use(
    '/api/v1/uploads/products',
    express.static(PRODUCT_UPLOAD_DIR, {
      dotfiles: 'deny',
      index: false,
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );

  // ── CORS ──────────────────────────────────────────────────────────────────
  app.enableCors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    credentials: true,
  });

  // ── Global API prefix and versioning ─────────────────────────────────────
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // ── Global pipes ─────────────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ── Global filters and interceptors ─────────────────────────────────────
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor(), new TransformInterceptor());

  // ── Swagger / OpenAPI ─────────────────────────────────────────────────────
  if (config.get('NODE_ENV') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('EIMS API')
      .setDescription(
        'Electronics Inventory Management System — REST API v1\n\n' +
          'Three operations share one inventory ledger: Retail, Wholesale, Repair.',
      )
      .setVersion('1.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
      .addTag('auth', 'Authentication and session management')
      .addTag('users', 'User accounts and role assignments')
      .addTag('branches', 'Branches and warehouses')
      .addTag('products', 'Product catalog, variants, and barcodes')
      .addTag('customers', 'Customer records')
      .addTag('suppliers', 'Supplier records')
      .addTag('inventory', 'Stock balances, movements, counts, adjustments')
      .addTag('purchasing', 'Purchase orders and goods receiving')
      .addTag('sales', 'Retail POS sales and returns')
      .addTag('wholesale', 'Quotations, orders, invoices, and payments')
      .addTag('repair', 'Repair job cards, parts, and invoices')
      .addTag('reports', 'Business reports and exports')
      .addTag('settings', 'System configuration')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });

    console.log(
      `Swagger docs: http://localhost:${port}/api/docs`,
    );
  }

  await app.listen(port);
  console.log(`EIMS API running on http://localhost:${port}/api/v1`);
}

bootstrap();
