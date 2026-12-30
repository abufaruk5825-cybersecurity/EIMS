import { BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import {
  assertSameCurrency,
  resolveOnlineEtbPrice,
  sumByCurrency,
} from './currency.util';
import { ProductsService } from '../../modules/products/products.service';
import { StoreOrdersService } from '../../modules/storefront/store-orders.service';
import { StoreCartService } from '../../modules/storefront/store-cart.service';
import { StorefrontCatalogService } from '../../modules/storefront/storefront-catalog.service';
import { SalesService } from '../../modules/sales/sales.service';
import { UserPayload } from '../types/user-payload.type';

const manager: UserPayload = {
  sub: 'u-mgr',
  email: 'mgr@eims.local',
  firstName: 'Mgr',
  lastName: 'User',
  roles: ['BRANCH_MANAGER'],
  permissions: ['products:publish', 'products:edit', 'sales:create'],
  assignedBranchIds: ['br-1', 'b-1'],
  isGlobalScope: false,
};

describe('Multi-Currency Safety & ETB-Only Online Store', () => {
  describe('currency.util', () => {
    it('resolveOnlineEtbPrice allows ETB retail fallback, explicit ETB onlinePrice, and blocks USD/null without override', () => {
      expect(
        resolveOnlineEtbPrice({ retailPrice: '45000', priceCurrency: 'ETB' })?.toFixed(2),
      ).toBe('45000.00');
      expect(
        resolveOnlineEtbPrice({ retailPrice: '350', priceCurrency: 'USD', onlinePrice: '42000' })?.toFixed(2),
      ).toBe('42000.00');
      expect(
        resolveOnlineEtbPrice({ retailPrice: '350', priceCurrency: 'USD', onlinePrice: null }),
      ).toBeNull();
      expect(
        resolveOnlineEtbPrice({ retailPrice: '350', priceCurrency: null, onlinePrice: null }),
      ).toBeNull();
    });

    it('sumByCurrency keeps ETB, USD, and legacy UNSPECIFIED strictly separate', () => {
      const grouped = sumByCurrency(
        [
          { currency: 'ETB', total: '1000' },
          { currency: 'USD', total: '50' },
          { currency: 'ETB', total: '500.50' },
          { currency: null, total: '200' },
        ],
        (r) => r.currency,
        (r) => r.total,
      );
      expect(grouped).toEqual({
        ETB: '1500.5000',
        USD: '50.0000',
        UNSPECIFIED: '200.0000',
      });
    });

    it('assertSameCurrency rejects mismatched currencies', () => {
      expect(() => assertSameCurrency('ETB', 'USD', 'payment')).toThrow(BadRequestException);
      expect(() => assertSameCurrency('ETB', 'ETB', 'payment')).not.toThrow();
    });
  });

  describe('ProductsService online publication currency guard', () => {
    it('blocks publishing a USD variant online without an explicit ETB onlinePrice', async () => {
      const prisma = {
        product: { findUnique: jest.fn().mockResolvedValue({ id: 'p-1' }) },
        productVariant: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      };
      const svc = new ProductsService(prisma as never, { log: jest.fn() } as never);
      await expect(
        svc.createVariant(
          'p-1',
          {
            sku: 'USD-LAPTOP',
            retailPrice: '900',
            wholesalePrice: '820',
            costPrice: '700',
            priceCurrency: 'USD',
            isPublishedOnline: true,
          },
          manager,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.productVariant.create).not.toHaveBeenCalled();
    });

    it('blocks switching a published variant from ETB to USD without an explicit ETB onlinePrice', async () => {
      const prisma = {
        productVariant: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'v-1',
            sku: 'LAP-1',
            retailPrice: '50000',
            onlinePrice: null,
            priceCurrency: 'ETB',
            isPublishedOnline: true,
          }),
          update: jest.fn(),
        },
      };
      const svc = new ProductsService(prisma as never, { log: jest.fn() } as never);
      await expect(
        svc.updateVariant('v-1', { priceCurrency: 'USD' }, manager),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.productVariant.update).not.toHaveBeenCalled();
    });
  });

  describe('Online Store & Chapa ETB-only enforcement', () => {
    it('hides USD-priced variants without explicit ETB onlinePrice from public catalog', async () => {
      const prisma = {
        setting: { findUnique: jest.fn().mockResolvedValue({ value: 'true' }) },
        warehouse: { findMany: jest.fn().mockResolvedValue([{ id: 'wh-1' }]) },
        product: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'p-1',
              slug: 'phone-x',
              name: 'Phone X',
              model: null,
              shortDescription: null,
              imageUrl: null,
              warrantyDays: 365,
              featuredOrder: 1,
              createdAt: new Date(),
              category: { id: 'c-1', name: 'Phones' },
              brand: { id: 'b-1', name: 'Brand' },
              variants: [
                {
                  id: 'v-usd',
                  sku: 'PHX-USD',
                  attributes: {},
                  retailPrice: '500',
                  onlinePrice: null,
                  priceCurrency: 'USD',
                  imageUrl: null,
                  unitOfMeasure: 'Each',
                  stockBalances: [{ onHandQty: '5', reservedQty: '0', repairResvQty: '0', onlineResvQty: '0' }],
                },
                {
                  id: 'v-etb',
                  sku: 'PHX-ETB',
                  attributes: {},
                  retailPrice: '500',
                  onlinePrice: '65000',
                  priceCurrency: 'USD',
                  imageUrl: null,
                  unitOfMeasure: 'Each',
                  stockBalances: [{ onHandQty: '5', reservedQty: '0', repairResvQty: '0', onlineResvQty: '0' }],
                },
              ],
            },
          ]),
        },
      };
      const svc = new StorefrontCatalogService(prisma as never, { get: jest.fn() } as never);
      const res = await svc.listProducts({ page: 1, limit: 12 });
      expect(res.data).toHaveLength(1);
      expect(res.data[0].currency).toBe('ETB');
      expect(res.data[0].minPrice).toBe('65000.00');
      expect(res.data[0].variantCount).toBe(1);
    });

    it('blocks adding a USD variant without ETB onlinePrice to the shopping cart', async () => {
      const prisma = {
        setting: { findUnique: jest.fn().mockResolvedValue({ value: 'true' }) },
        productVariant: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'v-usd',
            sku: 'PHX-USD',
            retailPrice: '500',
            onlinePrice: null,
            priceCurrency: 'USD',
            isActive: true,
            isPublishedOnline: true,
            product: { isActive: true, isPublished: true, name: 'Phone X' },
          }),
        },
      };
      const cart = new StoreCartService(prisma as never);
      await expect(cart.addOrUpdateItem('v-usd', '1')).rejects.toThrow(BadRequestException);
    });

    it('rejects Chapa initiation for non-ETB order/payment records', async () => {
      const config = {
        get: jest.fn((key: string) =>
          key === 'app.onlineStore.chapaSecretKey' ? 'test-secret' : undefined,
        ),
      } as unknown as ConfigService;
      const prisma = {
        setting: { findUnique: jest.fn().mockResolvedValue({ value: 'true' }) },
        onlineOrder: {
          findFirst: jest.fn().mockResolvedValue({
            orderNumber: 'ONL-9',
            trackingCode: 'ABC',
            currency: 'USD',
            paymentStatus: 'UNPAID',
            total: new Decimal(100),
            customer: { name: 'Test', email: 't@example.com' },
            payments: [{ providerTxRef: 'tx-1', currency: 'USD', amount: new Decimal(100) }],
          }),
        },
      };
      const svc = new StoreOrdersService(prisma as never, config, { log: jest.fn() } as never);
      await expect(svc.initiateChapaPayment('ONL-9', 'ABC')).rejects.toThrow(BadRequestException);
    });

    it('rejects checkout if onlineCurrency setting is misconfigured to non-ETB', async () => {
      const prisma = {
        onlineOrder: { findUnique: jest.fn().mockResolvedValue(null) },
        setting: {
          findMany: jest.fn().mockResolvedValue([
            { key: 'onlineStoreEnabled', value: 'true' },
            { key: 'onlineCurrency', value: 'USD' },
          ]),
        },
      };
      const svc = new StoreOrdersService(prisma as never, { get: jest.fn(() => 'test') } as never, { log: jest.fn() } as never);
      await expect(
        svc.checkout(
          { deliveryMethod: 'STORE_PICKUP', paymentMethod: 'CASH_ON_DELIVERY', guestName: 'A', guestPhone: '+251911000000' },
          'idem-non-etb-1234',
        ),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('SalesService cross-currency protection', () => {
    it('rejects payment currency mismatch against sale currency', async () => {
      const prisma = {
        productVariant: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'v-1', sku: 'S-1', retailPrice: '100', priceCurrency: 'ETB', product: { name: 'Item' }, barcodes: [] },
          ]),
        },
      };
      const svc = new SalesService(prisma as never, { log: jest.fn() } as never);
      await expect(
        svc.create(
          {
            branchId: 'b-1',
            warehouseId: 'w-1',
            currency: 'ETB',
            items: [{ variantId: 'v-1', quantity: '1' }],
            payments: [{ method: 'CASH', amount: '100', currency: 'USD' }],
          },
          manager,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('blocks selling a USD variant in an ETB sale without explicit unitPrice and sales:price-override', async () => {
      const prisma = {
        productVariant: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'v-1', sku: 'S-USD', retailPrice: '100', priceCurrency: 'USD', product: { name: 'USD Item' }, barcodes: [] },
          ]),
        },
      };
      const svc = new SalesService(prisma as never, { log: jest.fn() } as never);
      await expect(
        svc.create(
          {
            branchId: 'b-1',
            warehouseId: 'w-1',
            currency: 'ETB',
            items: [{ variantId: 'v-1', quantity: '1' }],
            payments: [{ method: 'CASH', amount: '100', currency: 'ETB' }],
          },
          manager,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        svc.create(
          {
            branchId: 'b-1',
            warehouseId: 'w-1',
            currency: 'ETB',
            items: [{ variantId: 'v-1', quantity: '1', unitPrice: '13000' }],
            payments: [{ method: 'CASH', amount: '13000', currency: 'ETB' }],
          },
          manager,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
