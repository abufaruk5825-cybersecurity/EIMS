import { BadRequestException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { createHmac } from 'crypto';
import { CustomerJwtStrategy, CustomerPayload } from './customer-jwt.strategy';
import { StorefrontCatalogService } from './storefront-catalog.service';
import { StoreCartService } from './store-cart.service';
import { StoreOrdersController } from './store-orders.controller';
import { StoreOrdersService } from './store-orders.service';
import { isOnlineStoreEnabledValue } from './store-enabled.util';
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
        setting: { findUnique: jest.fn().mockResolvedValue({ value: 'true' }) },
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

    it('rejects Chapa webhook when rawBody is missing or empty (never falls back to JSON.stringify)', () => {
      const { service } = makeService();
      const controller = new StoreOrdersController(service);
      const fakeReqMissing = { headers: {} } as never;
      const fakeReqEmpty = { headers: {}, rawBody: Buffer.alloc(0) } as never;
      expect(() =>
        controller.chapaWebhook(fakeReqMissing, 'sig', undefined, { tx_ref: 'ONL-1' }),
      ).toThrow(BadRequestException);
      expect(() =>
        controller.chapaWebhook(fakeReqEmpty, 'sig', undefined, { tx_ref: 'ONL-1' }),
      ).toThrow(BadRequestException);
    });

    it('handles Chapa verify timeout safely without marking payment paid', async () => {
      const raw = JSON.stringify({ tx_ref: 'ONL-1-TO' });
      const validSig = createHmac('sha256', 'chapa-webhook-test').update(raw).digest('hex');
      const tx = {
        onlinePayment: { updateMany: jest.fn() },
        onlineOrder: { updateMany: jest.fn(), update: jest.fn() },
        onlineOrderStatusHistory: { create: jest.fn() },
      };
      const { service } = makeService({
        prisma: {
          onlinePayment: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'pay-1',
              orderId: 'ord-1',
              providerTxRef: 'ONL-1-TO',
              status: 'UNPAID',
              providerEventId: null,
              amount: '1500.00',
              currency: 'ETB',
              order: { id: 'ord-1', status: 'PENDING_PAYMENT' },
            }),
          },
          $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
        },
      });
      const timeoutErr = new Error('timed out');
      timeoutErr.name = 'TimeoutError';
      jest.spyOn(global, 'fetch').mockRejectedValueOnce(timeoutErr);

      await expect(service.handleChapaWebhook(raw, validSig, { tx_ref: 'ONL-1-TO' })).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(tx.onlinePayment.updateMany).not.toHaveBeenCalled();
    });

    it('handles Chapa non-JSON 502 response safely', async () => {
      const raw = JSON.stringify({ tx_ref: 'ONL-1-BADJSON' });
      const validSig = createHmac('sha256', 'chapa-webhook-test').update(raw).digest('hex');
      const { service } = makeService({
        prisma: {
          onlinePayment: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'pay-1',
              orderId: 'ord-1',
              providerTxRef: 'ONL-1-BADJSON',
              status: 'UNPAID',
              providerEventId: null,
              amount: '1500.00',
              currency: 'ETB',
              order: { id: 'ord-1', status: 'PENDING_PAYMENT' },
            }),
          },
        },
      });
      jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: false,
        status: 502,
        text: jest.fn().mockResolvedValue('<html>Bad Gateway</html>'),
      } as unknown as Response);

      await expect(service.handleChapaWebhook(raw, validSig, { tx_ref: 'ONL-1-BADJSON' })).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it.each([
      ['mismatched tx_ref', { status: 'success', tx_ref: 'OTHER-REF', amount: '1500.00', currency: 'ETB' }],
      ['mismatched currency', { status: 'success', tx_ref: 'ONL-1-CHK', amount: '1500.00', currency: 'USD' }],
      ['mismatched amount', { status: 'success', tx_ref: 'ONL-1-CHK', amount: '1499.99', currency: 'ETB' }],
    ])('rejects Chapa webhook with %s', async (_label, verifiedData) => {
      const raw = JSON.stringify({ tx_ref: 'ONL-1-CHK' });
      const validSig = createHmac('sha256', 'chapa-webhook-test').update(raw).digest('hex');
      const tx = { onlinePayment: { updateMany: jest.fn() } };
      const { service } = makeService({
        prisma: {
          onlinePayment: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'pay-1',
              orderId: 'ord-1',
              providerTxRef: 'ONL-1-CHK',
              status: 'UNPAID',
              providerEventId: null,
              amount: '1500.00',
              currency: 'ETB',
              order: { id: 'ord-1', status: 'PENDING_PAYMENT' },
            }),
          },
          $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
        },
      });
      jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: jest.fn().mockResolvedValue(JSON.stringify({ status: 'success', data: verifiedData })),
      } as unknown as Response);

      await expect(service.handleChapaWebhook(raw, validSig, { tx_ref: 'ONL-1-CHK' })).rejects.toThrow(
        BadRequestException,
      );
      expect(tx.onlinePayment.updateMany).not.toHaveBeenCalled();
    });

    it('handles concurrent duplicate Chapa webhooks atomically (single status history entry)', async () => {
      const raw = JSON.stringify({ id: 'evt-1', tx_ref: 'ONL-1-CONC' });
      const validSig = createHmac('sha256', 'chapa-webhook-test').update(raw).digest('hex');
      let claimed = false;
      const statusHistoryCreate = jest.fn().mockResolvedValue({ id: 'hist-1' });
      const tx = {
        onlinePayment: {
          updateMany: jest.fn(async () => {
            if (claimed) return { count: 0 };
            claimed = true;
            return { count: 1 };
          }),
        },
        onlineOrder: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          update: jest.fn(),
        },
        onlineOrderStatusHistory: { create: statusHistoryCreate },
      };
      const { service } = makeService({
        prisma: {
          onlinePayment: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'pay-1',
              orderId: 'ord-1',
              providerTxRef: 'ONL-1-CONC',
              status: 'UNPAID',
              providerEventId: null,
              amount: '1500.00',
              currency: 'ETB',
              order: { id: 'ord-1', status: 'PENDING_PAYMENT' },
            }),
          },
          $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
        },
      });
      jest.spyOn(global, 'fetch').mockImplementation(async () => ({
        ok: true,
        status: 200,
        text: jest.fn().mockResolvedValue(
          JSON.stringify({
            status: 'success',
            data: { status: 'success', tx_ref: 'ONL-1-CONC', amount: '1500.00', currency: 'ETB' },
          }),
        ),
      }) as unknown as Response);

      const [r1, r2] = await Promise.all([
        service.handleChapaWebhook(raw, validSig, { id: 'evt-1', tx_ref: 'ONL-1-CONC' }),
        service.handleChapaWebhook(raw, validSig, { id: 'evt-1', tx_ref: 'ONL-1-CONC' }),
      ]);

      expect([r1, r2]).toContainEqual({ ok: true, status: 'PAID' });
      expect([r1, r2]).toContainEqual({ ok: true, idempotent: true });
      expect(statusHistoryCreate).toHaveBeenCalledTimes(1);
    });

    it('records audit status history when a late verified Chapa payment arrives on a cancelled order', async () => {
      const payload = { id: 'evt-late', tx_ref: 'ONL-9-LATE' };
      const raw = JSON.stringify(payload);
      const sig = createHmac('sha256', 'chapa-webhook-test').update(raw).digest('hex');

      const orderUpdate = jest.fn().mockResolvedValue({ status: 'CANCELLED' });
      const statusHistoryCreate = jest.fn().mockResolvedValue({});
      const tx = {
        onlinePayment: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        onlineOrder: {
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
          update: orderUpdate,
        },
        onlineOrderStatusHistory: { create: statusHistoryCreate },
      };
      const { service } = makeService({
        prisma: {
          onlinePayment: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'pay-late',
              orderId: 'ord-cancelled',
              providerTxRef: 'ONL-9-LATE',
              status: 'UNPAID',
              providerEventId: null,
              amount: '2500.00',
              currency: 'ETB',
              order: { id: 'ord-cancelled', status: 'CANCELLED' },
            }),
          },
          $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
        },
      });
      jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: jest.fn().mockResolvedValue(
          JSON.stringify({
            status: 'success',
            data: { status: 'success', tx_ref: 'ONL-9-LATE', amount: '2500.00', currency: 'ETB' },
          }),
        ),
      } as unknown as Response);

      const res = await service.handleChapaWebhook(raw, sig, payload);
      expect(res).toEqual({ ok: true, status: 'PAID' });
      expect(orderUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ord-cancelled' },
          data: { paymentStatus: 'PAID', reservationExpiresAt: null },
        }),
      );
      expect(statusHistoryCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            orderId: 'ord-cancelled',
            fromStatus: 'CANCELLED',
            toStatus: 'CANCELLED',
            actorType: 'SYSTEM',
            note: expect.stringContaining('manual reconciliation/refund review'),
          }),
        }),
      );
    });

    it('rejects initiateChapaPayment when Online Store is disabled or Chapa times out', async () => {
      const { service: disabledSvc } = makeService({
        prisma: { setting: { findUnique: jest.fn().mockResolvedValue(null) } },
      });
      await expect(disabledSvc.initiateChapaPayment('ONL-1', 'CODE')).rejects.toThrow(
        ServiceUnavailableException,
      );

      const { service: timeoutSvc } = makeService({
        prisma: {
          setting: { findUnique: jest.fn().mockResolvedValue({ value: 'true' }) },
          onlineOrder: {
            findFirst: jest.fn().mockResolvedValue({
              orderNumber: 'ONL-1',
              trackingCode: 'CODE',
              paymentStatus: 'UNPAID',
              currency: 'ETB',
              total: '1000.00',
              customer: { name: 'Abebe Kebede', email: 'a@example.com', phone: '+251911000000' },
              payments: [{ providerTxRef: 'ONL-1-TX', currency: 'ETB' }],
            }),
          },
        },
      });
      const timeoutErr = new Error('timed out');
      timeoutErr.name = 'TimeoutError';
      jest.spyOn(global, 'fetch').mockRejectedValueOnce(timeoutErr);

      await expect(timeoutSvc.initiateChapaPayment('ONL-1', 'CODE')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('Online Store fail-closed enforcement (P1-B)', () => {
    it.each([
      ['true', true],
      [' TRUE ', true],
      ['false', false],
      ['FALSE', false],
      ['', false],
      ['0', false],
      ['1', false],
      ['yes', false],
      [undefined, false],
      [null, false],
      [true, false],
    ])('isOnlineStoreEnabledValue(%p) === %p', (raw, expected) => {
      expect(isOnlineStoreEnabledValue(raw)).toBe(expected);
    });

    it.each([
      ['missing row', null],
      ['empty string', { value: '' }],
      ['FALSE', { value: 'FALSE' }],
      ['0', { value: '0' }],
    ])('blocks catalog listing, product detail, and cart writes when setting is %s', async (_label, settingRow) => {
      const prisma = {
        setting: {
          findUnique: jest.fn().mockResolvedValue(settingRow),
          findMany: jest.fn().mockResolvedValue(settingRow ? [{ key: 'onlineStoreEnabled', value: settingRow.value }] : []),
        },
        category: { findMany: jest.fn().mockResolvedValue([]) },
        brand: { findMany: jest.fn().mockResolvedValue([]) },
        warehouse: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        product: { findMany: jest.fn(), findFirst: jest.fn() },
        onlineCart: { findUnique: jest.fn() },
      } as never;
      const cfg = { get: jest.fn() } as unknown as ConfigService;

      const catalog = new StorefrontCatalogService(prisma, cfg);
      const cart = new StoreCartService(prisma);

      const meta = await catalog.getMeta();
      expect(meta.store.enabled).toBe(false);
      await expect(catalog.listProducts({})).rejects.toThrow(ServiceUnavailableException);
      await expect(catalog.getProductDetail('sample')).rejects.toThrow(ServiceUnavailableException);
      await expect(cart.addOrUpdateItem('var-1', '1')).rejects.toThrow(ServiceUnavailableException);
      await expect(cart.getCart()).resolves.toEqual({
        items: [],
        itemCount: 0,
        subtotal: '0.00',
        hasStockIssues: false,
      });
    });

    it('fails closed on settings database errors across metadata, catalog, cart, and checkout', async () => {
      const dbErr = new Error('connection refused');
      const prisma = {
        setting: {
          findUnique: jest.fn().mockRejectedValue(dbErr),
          findMany: jest.fn().mockRejectedValue(dbErr),
        },
        category: { findMany: jest.fn().mockResolvedValue([]) },
        brand: { findMany: jest.fn().mockResolvedValue([]) },
        warehouse: { count: jest.fn().mockResolvedValue(0) },
        onlineOrder: { findUnique: jest.fn().mockResolvedValue(null) },
      } as never;
      const cfg = { get: jest.fn() } as unknown as ConfigService;
      const audit = { log: jest.fn() } as never;

      const catalog = new StorefrontCatalogService(prisma, cfg);
      const cart = new StoreCartService(prisma);
      const orders = new StoreOrdersService(prisma, cfg, audit);

      const meta = await catalog.getMeta();
      expect(meta.store.enabled).toBe(false);
      await expect(catalog.listProducts({})).rejects.toThrow(ServiceUnavailableException);
      await expect(cart.addOrUpdateItem('var-1', '1')).rejects.toThrow(ServiceUnavailableException);
      await expect(
        orders.checkout(
          { deliveryMethod: 'STORE_PICKUP', paymentMethod: 'CASH_ON_DELIVERY', items: [{ variantId: 'v1', quantity: '1' }] },
          'idem-key-123456',
        ),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
