import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { AuditModule } from './audit/audit.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RbacGuard } from './common/guards/rbac.guard';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { RolesModule } from './modules/roles/roles.module';
import { BranchesModule } from './modules/branches/branches.module';
import { ProductsModule } from './modules/products/products.module';
import { CustomersModule } from './modules/customers/customers.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { PurchasingModule } from './modules/purchasing/purchasing.module';
import { SalesModule } from './modules/sales/sales.module';
import { WholesaleModule } from './modules/wholesale/wholesale.module';
import { RepairModule } from './modules/repair/repair.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SettingsModule } from './modules/settings/settings.module';
import { StorefrontModule } from './modules/storefront/storefront.module';
import { HealthModule } from './modules/health/health.module';
import appConfig from './config/app.config';
import { validateEnv } from './config/env.validation';

@Module({
  imports: [
    // ── Configuration ───────────────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig],
      validate: validateEnv,
      envFilePath: '.env',
      expandVariables: true,
    }),

    // ── Rate limiting ────────────────────────────────────────────────────
    // Keep global API limit at 100/min/IP; strict auth brute-force limits (10/min)
    // are applied explicitly via @Throttle({ default: ... }) on login/register/forgot-password.
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60000, limit: 100 },
    ]),

    // ── Core infrastructure ──────────────────────────────────────────────
    PrismaModule,
    AuditModule,

    // ── Feature modules ──────────────────────────────────────────────────
    AuthModule,
    UsersModule,
    RolesModule,
    BranchesModule,
    ProductsModule,
    CustomersModule,
    SuppliersModule,
    InventoryModule,
    PurchasingModule,
    SalesModule,
    WholesaleModule,
    RepairModule,
    ReportsModule,
    SettingsModule,
    StorefrontModule,
    HealthModule,
  ],
  providers: [
    // Global guard chain: throttle → JWT → RBAC (deny by default)
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
