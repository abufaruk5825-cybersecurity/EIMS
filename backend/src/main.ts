import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log', 'debug'],
  });

  const config = app.get(ConfigService);
  const port = config.get<number>('PORT', 3000);
  const allowedOrigins = config
    .get<string>('ALLOWED_ORIGINS', 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim());

  // ── Security headers ──────────────────────────────────────────────────────
  app.use(helmet());

  // ── CORS ──────────────────────────────────────────────────────────────────
  app.enableCors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  // ── Global API prefix and versioning ─────────────────────────────────────
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // ── Global pipes ─────────────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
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
