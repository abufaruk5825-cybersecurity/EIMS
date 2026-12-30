/**
 * Phase 9 — Retail workflow end-to-end service tests (Area 8, 13)
 * Covers the complete retail sale → void → return payment flow.
 */
import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SalesService } from './sales.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const cashier = { sub: 'cashier-1', email: 'cashier@eims.local', assignedBranchIds: ['b-1'], isGlobalScope: true } as never;
const manager = { sub: 'manager-1', email: 'manager@eims.local', assignedBranchIds: ['b-1'], isGlobalScope: true } as never;

describe('SalesService — Retail Workflow', () => {
  let service: SalesService;
  let prisma: any;
  let audit: { log: jest.Mock };

  const makeVariant = (overrides: Record<string, unknown> = {}) => ({
    id: 'v-1', sku: 'SKU-001', isActive: true,
    retailPrice: { toString: () => '349.00' },
    wholesalePrice: { toString: () => '299.00' },
    costPrice: { toString: () => '220.00' },
    product: { name: 'Galaxy A55' },
    barcodes: [],
    ...overrides,
  });

  beforeEach(async () => {
    prisma = {
      productVariant: { findMany: jest.fn() },
      sale: {
        findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0), create: jest.fn(), update: jest.fn(),
      },
      saleItem: { createMany: jest.fn() },
      salePayment: { createMany: jest.fn() },
      saleReturn: { create: jest.fn(), update: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
      saleReturnItem: { create: jest.fn() },
      stockMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mv-1' }),
        findFirst: jest.fn().mockResolvedValue({ warehouseId: 'wh-1' }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      stockBalance: { findUnique: jest.fn(), upsert: jest.fn() },
      $transaction: jest.fn(),
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    const ref = await Test.createTestingModule({
      providers: [
        SalesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = ref.get(SalesService);
  });

  describe('WFLOW-RET-01: complete sale', () => {
    it('rejects a sale with no items', async () => {
      prisma.productVariant.findMany.mockResolvedValue([]);
      await expect(
        service.create(
          { branchId: 'b-1', warehouseId: 'wh-1', items: [{ variantId: 'v-missing', quantity: '1' }], payments: [{ method: 'CASH', amount: '1' }] } as never,
          cashier,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects when quantity is zero or negative', async () => {
      prisma.productVariant.findMany.mockResolvedValue([makeVariant()]);
      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
        await fn({
          $queryRaw: jest.fn().mockResolvedValue([{ id: 'sq-1', value: '1' }]),
          $executeRaw: jest.fn(),
        }),
      );

      await expect(
        service.create(
          {
            branchId: 'b-1', warehouseId: 'wh-1',
            items: [{ variantId: 'v-1', quantity: '0' }],
            payments: [{ method: 'CASH', amount: '0' }],
          } as never,
          cashier,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects when available stock is insufficient', async () => {
      prisma.productVariant.findMany.mockResolvedValue([makeVariant()]);
      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
        await fn({
          $queryRaw: jest.fn()
            .mockResolvedValueOnce([{ id: 'sq-1', value: '1' }]) // sequence
            .mockResolvedValueOnce([{                             // availability — only 2 available
              onHandQty: { toString: () => '2' },
              reservedQty: { toString: () => '0' },
              repairResvQty: { toString: () => '0' },
            }]),
          $executeRaw: jest.fn(),
        }),
      );

      await expect(
        service.create(
          {
            branchId: 'b-1', warehouseId: 'wh-1',
            items: [{ variantId: 'v-1', quantity: '5' }],  // 5 > 2
            payments: [{ method: 'CASH', amount: '1745.00' }],
          } as never,
          cashier,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('WFLOW-RET-02: void', () => {
    it('writes a reversal movement and updates status to VOIDED', async () => {
      prisma.sale.findUnique.mockResolvedValue({
        id: 'sale-1', status: 'COMPLETED',
        items: [{ variantId: 'v-1', quantity: { toString: () => '2' } }],
      });
      prisma.stockMovement.findFirst.mockResolvedValue({ warehouseId: 'wh-1' });
      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
        await fn({
          sale: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
          stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-rev' }) },
          $queryRaw: jest.fn(),
          $executeRaw: jest.fn(),
        }),
      );

      const result = await service.void('sale-1', { reason: 'Customer changed mind' }, manager);
      expect(result.status).toBe('VOIDED');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'SALE_VOIDED' }),
      );
    });
  });

  describe('WFLOW-RET-03: return and refund', () => {
    it('routes resaleable returns to ON_HAND', async () => {
      prisma.sale.findUnique.mockResolvedValue({
        id: 'sale-1', status: 'COMPLETED',
        items: [{
          variantId: 'v-1',
          quantity: { toString: () => '2' },
          unitPriceSnapshot: { toString: () => '349.00' },
          discountPct: { toString: () => '0' },
        }],
      });
      prisma.stockMovement.findFirst.mockResolvedValue({ warehouseId: 'wh-1' });

      let capturedReturnItems: Array<{ condition: string; destinationState: string }> = [];
      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
        await fn({
          $queryRaw: jest.fn(),
          $executeRaw: jest.fn(),
          saleReturn: {
            create: jest.fn().mockResolvedValue({ id: 'ret-1' }),
            update: jest.fn(),
          },
          saleReturnItem: {
            create: jest.fn().mockImplementation(async (args: { data: { condition: string; destinationState: string } }) => {
              capturedReturnItems.push(args.data);
              return { id: 'ri-1' };
            }),
          },
          stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-ret' }) },
        }),
      );

      await service.createReturn(
        {
          saleId: 'sale-1',
          reason: 'Faulty',
          items: [{ variantId: 'v-1', quantity: '1', condition: 'RESALEABLE' }],
        } as never,
        manager,
      );

      expect(capturedReturnItems[0].destinationState).toBe('ON_HAND');
    });

    it('routes damaged returns to DAMAGED state', async () => {
      prisma.sale.findUnique.mockResolvedValue({
        id: 'sale-2', status: 'COMPLETED',
        items: [{
          variantId: 'v-1',
          quantity: { toString: () => '1' },
          unitPriceSnapshot: { toString: () => '100.00' },
          discountPct: { toString: () => '0' },
        }],
      });
      prisma.stockMovement.findFirst.mockResolvedValue({ warehouseId: 'wh-1' });

      let capturedCondition = '';
      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
        await fn({
          $queryRaw: jest.fn(),
          $executeRaw: jest.fn(),
          saleReturn: { create: jest.fn().mockResolvedValue({ id: 'ret-2' }), update: jest.fn() },
          saleReturnItem: {
            create: jest.fn().mockImplementation(async (args: { data: { destinationState: string } }) => {
              capturedCondition = args.data.destinationState;
              return {};
            }),
          },
          stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-dam' }) },
        }),
      );

      await service.createReturn(
        {
          saleId: 'sale-2', reason: 'Broken',
          items: [{ variantId: 'v-1', quantity: '1', condition: 'DAMAGED' }],
        } as never,
        manager,
      );

      expect(capturedCondition).toBe('DAMAGED');
    });
  });
});
