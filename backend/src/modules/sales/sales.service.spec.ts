import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { SalesService } from './sales.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'cashier-1', email: 'cashier@eims.local', assignedBranchIds: ['b-1'], isGlobalScope: true } as never;

// Reusable variant factory
const makeVariant = (overrides: Record<string, unknown> = {}) => ({
  id: 'v-1',
  sku: 'SKU-001',
  retailPrice: { toString: () => '349.00' },
  wholesalePrice: { toString: () => '299.00' },
  costPrice: { toString: () => '220.00' },
  isActive: true,
  product: { name: 'Galaxy A55' },
  barcodes: [{ barcode: '8806094876376', isPrimary: true }],
  ...overrides,
});

describe('SalesService', () => {
  let service: SalesService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      productVariant: { findMany: jest.fn() },
      sale: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
      },
      saleItem: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      salePayment: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      saleReturn: {
        create: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      saleReturnItem: { create: jest.fn() },
      stockMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mv-1' }),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      stockBalance: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
      },
      $transaction: jest.fn(),
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        SalesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = moduleRef.get(SalesService);
  });

  describe('create', () => {
    it('rejects if any variant is not found or inactive', async () => {
      prisma.productVariant.findMany.mockResolvedValue([]); // no variants
      await expect(
        service.create(
          {
            branchId: 'b-1',
            warehouseId: 'wh-1',
            items: [{ variantId: 'v-missing', quantity: '1' }],
            payments: [{ method: 'CASH', amount: '349.00' }],
          } as never,
          actor,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('performs atomic sale with stock, items, and payments in one transaction', async () => {
      prisma.productVariant.findMany.mockResolvedValue([makeVariant()]);

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            $queryRaw: jest
              .fn()
              .mockResolvedValueOnce([{ id: 'seq-1', value: '100' }]) // seq counter
              .mockResolvedValueOnce([
                // availability query
                {
                  onHandQty: { toString: () => '10' },
                  reservedQty: { toString: () => '0' },
                  repairResvQty: { toString: () => '0' },
                },
              ]),
            $executeRaw: jest.fn().mockResolvedValue(1),
            sale: {
              create: jest.fn().mockResolvedValue({
                id: 'sale-1',
                receiptNumber: 'RET-000101',
                total: { toString: () => '349.00' },
              }),
            },
            saleItem: { createMany: jest.fn() },
            salePayment: { createMany: jest.fn() },
            stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-1' }) },
            stockBalance: { upsert: jest.fn() },
          }),
      );

      // findOne called after create
      prisma.sale.findUnique.mockResolvedValue({
        id: 'sale-1',
        receiptNumber: 'RET-000101',
        items: [],
        payments: [],
        returns: [],
        customer: null,
        cashier: { id: 'cashier-1', firstName: 'C', lastName: 'D' },
        branch: { id: 'b-1', name: 'Main' },
      });

      const result = await service.create(
        {
          branchId: 'b-1',
          warehouseId: 'wh-1',
          items: [{ variantId: 'v-1', quantity: '1' }],
          payments: [{ method: 'CASH', amount: '349.00' }],
        } as never,
        actor,
      );

      expect(result.receiptNumber).toBe('RET-000101');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'SALE_CREATED' }),
      );
    });

    it('rejects when payment total is less than sale total', async () => {
      prisma.productVariant.findMany.mockResolvedValue([makeVariant()]);

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            $queryRaw: jest
              .fn()
              .mockResolvedValueOnce([{ id: 'seq-1', value: '100' }])
              .mockResolvedValueOnce([
                {
                  onHandQty: { toString: () => '10' },
                  reservedQty: { toString: () => '0' },
                  repairResvQty: { toString: () => '0' },
                },
              ]),
            $executeRaw: jest.fn(),
          }),
      );

      await expect(
        service.create(
          {
            branchId: 'b-1',
            warehouseId: 'wh-1',
            items: [{ variantId: 'v-1', quantity: '1' }],
            payments: [{ method: 'CASH', amount: '100.00' }], // 100 < 349
          } as never,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects discount above role threshold without sales:discount-override', async () => {
      prisma.productVariant.findMany.mockResolvedValue([makeVariant()]);
      await expect(
        service.create(
          {
            branchId: 'b-1',
            warehouseId: 'wh-1',
            items: [{ variantId: 'v-1', quantity: '1', discountPct: '25.00' }],
            payments: [{ method: 'CASH', amount: '261.75' }],
          } as never,
          { sub: 'cashier-1', email: 'c@eims.local', permissions: ['sales:create'] } as never,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects unit price override without sales:price-override', async () => {
      prisma.productVariant.findMany.mockResolvedValue([makeVariant()]);
      await expect(
        service.create(
          {
            branchId: 'b-1',
            warehouseId: 'wh-1',
            items: [{ variantId: 'v-1', quantity: '1', unitPrice: '200.00' }],
            payments: [{ method: 'CASH', amount: '200.00' }],
          } as never,
          { sub: 'cashier-1', email: 'c@eims.local', permissions: ['sales:create'] } as never,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('void', () => {
    it('rejects void of an already-voided sale', async () => {
      prisma.sale.findUnique.mockResolvedValue({
        id: 'sale-1',
        status: 'VOIDED',
        items: [],
      });
      await expect(
        service.void('sale-1', { reason: 'test' }, actor),
      ).rejects.toThrow(ConflictException);
    });

    it('requires a movement record to determine the warehouse', async () => {
      prisma.sale.findUnique.mockResolvedValue({
        id: 'sale-1',
        status: 'COMPLETED',
        items: [{ variantId: 'v-1', quantity: { toString: () => '1' } }],
      });
      prisma.stockMovement.findFirst.mockResolvedValue(null);

      await expect(
        service.void('sale-1', { reason: 'test' }, actor),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('createReturn', () => {
    it('prevents return of items not in the original sale', async () => {
      prisma.sale.findUnique.mockResolvedValue({
        id: 'sale-1',
        status: 'COMPLETED',
        items: [
          {
            variantId: 'v-1',
            quantity: { toString: () => '2' },
            unitPriceSnapshot: { toString: () => '100' },
            discountPct: { toString: () => '0' },
          },
        ],
      });
      prisma.stockMovement.findFirst.mockResolvedValue({ warehouseId: 'wh-1' });

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            $queryRaw: jest.fn(),
            $executeRaw: jest.fn(),
            saleReturn: { create: jest.fn().mockResolvedValue({ id: 'ret-1' }), update: jest.fn() },
            saleReturnItem: { create: jest.fn() },
            stockMovement: { create: jest.fn() },
          }),
      );

      await expect(
        service.createReturn(
          {
            saleId: 'sale-1',
            reason: 'Fault',
            items: [
              { variantId: 'v-not-in-sale', quantity: '1', condition: 'RESALEABLE' },
            ],
          } as never,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('prevents returning more than was originally sold', async () => {
      prisma.sale.findUnique.mockResolvedValue({
        id: 'sale-1',
        status: 'COMPLETED',
        items: [
          {
            variantId: 'v-1',
            quantity: { toString: () => '2' },
            unitPriceSnapshot: { toString: () => '100' },
            discountPct: { toString: () => '0' },
          },
        ],
      });
      prisma.stockMovement.findFirst.mockResolvedValue({ warehouseId: 'wh-1' });

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            $queryRaw: jest.fn(),
            $executeRaw: jest.fn(),
            saleReturn: { create: jest.fn().mockResolvedValue({ id: 'ret-1' }), update: jest.fn() },
            saleReturnItem: { create: jest.fn() },
            stockMovement: { create: jest.fn() },
          }),
      );

      await expect(
        service.createReturn(
          {
            saleId: 'sale-1',
            reason: 'Fault',
            items: [{ variantId: 'v-1', quantity: '5', condition: 'RESALEABLE' }], // 5 > 2
          } as never,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
