import { BadRequestException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { createHmac } from 'crypto';
import { CustomerJwtStrategy, CustomerPayload } from './customer-jwt.strategy';
import { StorefrontCatalogService } from './storefront-catalog.service';
import { StoreOrdersService } from './store-orders.service';
import * as seqUtil from '../../common/utils/sequence.util';

describe('Online Storefront Security & Integrity', () => {
  describe('CustomerJwtStrategy (auth realm isolation)', () => {
    const config = {
      get: jest.fn((key: string) =>
        key === 'app.customerJwt.accessSecret' ? 'customer-test-secret-key-min-16' : undefined,
      ),
    } as unknown as ConfigService;

    const strategy = new CustomerJwtStrategy(config);

    it('accepts a valid customer token with aud=eims-customer and typ=customer', () => {
      const payload: CustomerPayload = {
        sub: 'cust-acc-1',
        customerId: 'cust-1',
        email: 'buyer@example.com',
        firstName: 'Abebe',
        lastName: 'Kebede',
        aud: 'eims-customer',
        typ: 'customer',
      };
      expect(strategy.validate(payload)).toEqual(payload);
    });

    it('rejects a staff JWT missing customer audience/type', () => {
      const staffPayload = {
        sub: 'staff-user-1',
        email: 'admin@eims.local',
        roles: ['ADMIN'],
        permissions: ['*'],
      } as unknown as CustomerPayload;
      expect(() => strategy.validate(staffPayload)).toThrow(UnauthorizedException);
    });

    it('rejects a token with mismatched audience', () => {
      const wrongAud = {
        sub: 'cust-acc-1',
        customerId: 'cust-1',
        email: 'buyer@example.com',
        firstName: 'A',
        lastName: 'B',
        aud: 'eims-staff',
        typ: 'customer',
      } as unknown as CustomerPayload;
      expect(() => strategy.validate(wrongAud)).toThrow(UnauthorizedException);
    });
  });

  describe('StorefrontCatalogService (public data exposure)', () => {
    it('never queries costPrice or wholesalePrice on public catalog listing', async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const prisma = {
        warehouse: { findMany: jest.fn().mockResolvedValue([{ id: 'wh-online' }]) },
        product: { findMany },
      } as never;

      const cfg = { get: jest.fn() } as unknown as ConfigService;
      const svc = new StorefrontCatalogService(prisma, cfg);
      await svc.listProducts({ page: 1, limit: 12 });

      expect(findMany).toHaveBeenCalledTimes(1);
      const args = findMany.mock.calls[0][0];
      expect(args.where.isPublished).toBe(true);
      expect(args.where.isActive).toBe(true);
      const variantSelect = args.select.variants.select;
      expect(variantSelect.costPrice).toBeUndefined();
      expect(variantSelect.wholesalePrice).toBeUndefined();
      expect(variantSelect.retailPrice).toBe(true);
      expect(variantSelect.onlinePrice).toBe(true);
    });
  });

  describe('StoreOrdersService (checkout, reservation, fulfillment, Chapa)', () => {
    const makeService = (overrides: { prisma?: Record<string, unknown>; configMap?: Record<string, string> } = {}) => {
      const defaultConfig: Record<string, string> = {
        'app.nodeEnv': 'test',
        'app.onlineStore.chapaSecretKey': 'chapa-secret-test',
        'app.onlineStore.chapaWebhookSecret': 'chapa-webhook-test',
        'app.onlineStore.chapaBaseUrl': 'https://api.chapa.co/v1',
        'app.onlineStore.publicUrl': 'http://localhost:5173',
        ...(overrides.configMap ?? {}),
      };
      const config = {
        get: jest.fn((key: string) => defaultConfig[key]),
      } as unknown as ConfigService;
      const audit = { log: jest.fn().mockResolvedValue(undefined) };
      const prisma = overrides.prisma ?? {};
      return {
        service: new StoreOrdersService(prisma as never, config, audit as never),
        audit,
      };
    };

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('replays existing order when Idempotency-Key already exists', async () => {
      const existingOrder = { id: 'ord-1', orderNumber: 'ONL-0001', total: '2500.0000' };
      const findUnique = jest.fn().mockResolvedValue(existingOrder);
      const transaction = jest.fn();
      const { service } = makeService({
        prisma: {
          onlineOrder: { findUnique },
          $transaction: transaction,
        },
      });

      const res = await service.checkout(
        {
          deliveryMethod: 'STORE_PICKUP',
          paymentMethod: 'CASH_ON_DELIVERY',
          guestName: 'Test Buyer',
          guestPhone: '+251911000000',
        },
        'idem-key-123456',
      );
      expect(res).toBe(existingOrder);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('rejects checkout when available online stock is insufficient', async () => {
      jest.spyOn(seqUtil, 'nextRef').mockResolvedValue('ONL-0002');
      jest.spyOn(seqUtil, 'availableToSellForUpdate').mockResolvedValue(new Decimal(1));

      const tx = {
        onlineOrder: { create: jest.fn() },
        onlineOrderItem: { createMany: jest.fn() },
        onlineOrderStatusHistory: { create: jest.fn() },
        onlinePayment: { create: jest.fn() },
        stockMovement: { create: jest.fn() },
      };

      const prisma = {
        onlineOrder: { findUnique: jest.fn().mockResolvedValue(null) },
        setting: {
          findMany: jest.fn().mockResolvedValue([{ key: 'onlineStoreEnabled', value: 'true' }]),
        },
        warehouse: {
          findFirst: jest.fn().mockResolvedValue({ id: 'wh-1', branchId: 'br-1', name: 'Main Online' }),
        },
        productVariant: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'var-1',
              sku: 'SKU-1',
              attributes: {},
              retailPrice: '1000',
              onlinePrice: null,
              imageUrl: null,
              isActive: true,
              isPublishedOnline: true,
              product: { name: 'Laptop', imageUrl: null, isActive: true, isPublished: true },
            },
          ]),
        },
        customer: { create: jest.fn().mockResolvedValue({ id: 'cust-1' }) },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };

      const { service } = makeService({ prisma });
      await expect(
        service.checkout(
          {
            deliveryMethod: 'STORE_PICKUP',
            paymentMethod: 'CASH_ON_DELIVERY',
            guestName: 'Buyer',
            guestPhone: '+251911000000',
            items: [{ variantId: 'var-1', quantity: '3' }],
          },
          'idem-key-oversell',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(tx.onlineOrder.create).not.toHaveBeenCalled();
    });

    it('rejects checkout when onlineStoreEnabled is false', async () => {
      const prisma = {
        onlineOrder: { findUnique: jest.fn().mockResolvedValue(null) },
        setting: {
          findMany: jest.fn().mockResolvedValue([{ key: 'onlineStoreEnabled', value: 'false' }]),
        },
      };
      const { service } = makeService({ prisma });
      await expect(
        service.checkout(
          {
            deliveryMethod: 'STORE_PICKUP',
            paymentMethod: 'CASH_ON_DELIVERY',
            guestName: 'Buyer',
            guestPhone: '+251911000000',
          },
          'idem-key-paused',
        ),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('releases onlineResvQty on cancellation when stock was not yet deducted', async () => {
      const applyDeltaSpy = jest.spyOn(seqUtil, 'applyStockDelta').mockResolvedValue(undefined);
      const tx = {
        onlineOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        stockMovement: { create: jest.fn().mockResolvedValue({}) },
        onlineOrderStatusHistory: { create: jest.fn().mockResolvedValue({}) },
      };
      const prisma = {
        onlineOrder: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'ord-1',
            status: 'PENDING_PAYMENT',
            warehouseId: 'wh-1',
            stockDeductedAt: null,
            items: [{ variantId: 'var-1', quantity: '2' }],
          }),
          findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'ord-1', status: 'CANCELLED' }),
        },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };

      const { service } = makeService({ prisma });
      const res = await service.cancelAndReleaseReservation('ord-1', 'SYSTEM', null, 'Expired');
      expect(res.status).toBe('CANCELLED');
      expect(applyDeltaSpy).toHaveBeenCalledWith(tx, 'var-1', 'wh-1', { onlineResvQty: -2 });
    });

    it('deducts onHandQty and onlineResvQty exactly once when moving to OUT_FOR_DELIVERY', async () => {
      const applyDeltaSpy = jest.spyOn(seqUtil, 'applyStockDelta').mockResolvedValue(undefined);
      const tx = {
        stockMovement: { create: jest.fn().mockResolvedValue({}) },
        onlineOrder: { update: jest.fn().mockResolvedValue({}) },
        onlinePayment: { updateMany: jest.fn().mockResolvedValue({}) },
        onlineOrderStatusHistory: { create: jest.fn().mockResolvedValue({}) },
      };
      const prisma = {
        onlineOrder: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce({
              id: 'ord-2',
              status: 'PROCESSING',
              paymentMethod: 'BANK_TRANSFER',
              paymentStatus: 'PAID',
              warehouseId: 'wh-1',
              stockDeductedAt: null,
              items: [{ variantId: 'var-1', quantity: '3' }],
            })
            .mockResolvedValueOnce({ id: 'ord-2', status: 'OUT_FOR_DELIVERY' }),
        },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const { service } = makeService({ prisma });
      await service.adminUpdateStatus(
        'ord-2',
        { status: 'OUT_FOR_DELIVERY', note: 'Dispatched' },
        {
          sub: 'staff-1',
          email: 'mgr@eims.local',
          firstName: 'Branch',
          lastName: 'Manager',
          roles: ['BRANCH_MANAGER'],
          permissions: ['online-orders:manage'],
          assignedBranchIds: [],
          isGlobalScope: true,
        },
      );
      expect(applyDeltaSpy).toHaveBeenCalledWith(tx, 'var-1', 'wh-1', { onHandQty: -3, onlineResvQty: -3 });
      expect(tx.onlineOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'OUT_FOR_DELIVERY', stockDeductedAt: expect.any(Date) }),
        }),
      );
    });

    it('rejects Chapa webhook with missing or invalid HMAC signature', async () => {
      const { service } = makeService();
      const raw = JSON.stringify({ tx_ref: 'ONL-1-ABCD' });
      await expect(service.handleChapaWebhook(raw, undefined, { tx_ref: 'ONL-1-ABCD' })).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.handleChapaWebhook(raw, 'bad-signature', { tx_ref: 'ONL-1-ABCD' })).rejects.toThrow(
        BadRequestException,
      );

      // Matching signature proceeds past HMAC check (fails only on missing payment lookup)
      const validSig = createHmac('sha256', 'chapa-webhook-test').update(raw).digest('hex');
      const { service: svc2 } = makeService({
        prisma: { onlinePayment: { findUnique: jest.fn().mockResolvedValue(null) } },
      });
      await expect(svc2.handleChapaWebhook(raw, validSig, { tx_ref: 'ONL-1-ABCD' })).rejects.toThrow(
        'Payment not found',
      );
    });
  });
});
