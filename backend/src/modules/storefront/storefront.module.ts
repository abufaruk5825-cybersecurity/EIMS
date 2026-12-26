import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { CustomerJwtStrategy } from './customer-jwt.strategy';
import { CustomerAuthService } from './customer-auth.service';
import { CustomerAuthController } from './customer-auth.controller';
import { StorefrontCatalogService } from './storefront-catalog.service';
import { StorefrontCatalogController } from './storefront-catalog.controller';
import { StoreCartService } from './store-cart.service';
import { StoreOrdersService } from './store-orders.service';
import {
  OnlineOrdersAdminController,
  StoreCartController,
  StoreOrdersController,
} from './store-orders.controller';
import { AdminCustomerAccountsService } from './admin-customer-accounts.service';
import { AdminCustomerAccountsController } from './admin-customer-accounts.controller';

@Module({
  imports: [PassportModule, JwtModule.register({})],
  controllers: [
    CustomerAuthController,
    StorefrontCatalogController,
    StoreCartController,
    StoreOrdersController,
    OnlineOrdersAdminController,
    AdminCustomerAccountsController,
  ],
  providers: [
    CustomerJwtStrategy,
    CustomerAuthService,
    StorefrontCatalogService,
    StoreCartService,
    StoreOrdersService,
    AdminCustomerAccountsService,
  ],
})
export class StorefrontModule {}
