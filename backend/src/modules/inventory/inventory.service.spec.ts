import { Test } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'actor-1', email: 'admin@eims.local', isGlobalScope: true, assignedBranchIds: [] } as never;

describe('InventoryService', () => {
  let service: InventoryService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      productVariant: { findUnique: jest.fn() },
      warehouse: { findUnique: jest.fn() },
      stockBalance: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        upsert: jest.fn(),
        updateMany: jest.fn(),
      },
      stockMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mv-1' }),
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      stockCount: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
      },
      stockCountItem: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        InventoryService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = moduleRef.get(InventoryService);
  });

  describe('createAdjustment', () => {
    it('rejects if variant does not exist', async () => {
      prisma.productVariant.findUnique.mockResolvedValue(null);
      prisma.warehouse.findUnique.mockResolvedValue({ id: 'wh-1' });
      await expect(
        service.createAdjustment(
          { variantId: 'v-missing', warehouseId: 'wh-1', quantity: '5', reasonCode: 'TEST' },
          actor,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects if warehouse does not exist', async () => {
      prisma.productVariant.findUnique.mockResolvedValue({ id: 'v-1' });
      prisma.warehouse.findUnique.mockResolvedValue(null);
      await expect(
        service.createAdjustment(
          { variantId: 'v-1', warehouseId: 'wh-missing', quantity: '5', reasonCode: 'TEST' },
          actor,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('blocks negative adjustment that would result in negative stock', async () => {
      prisma.productVariant.findUnique.mockResolvedValue({ id: 'v-1' });
      prisma.warehouse.findUnique.mockResolvedValue({ id: 'wh-1' });
      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            stockBalance: {
              findUnique: jest.fn().mockResolvedValue({
                onHandQty: '3.0000',
                reservedQty: '0.0000',
                repairResvQty: '0.0000',
              }),
              upsert: jest.fn(),
            },
            stockMovement: { create: jest.fn() },
          }),
      );
      await expect(
        service.createAdjustment(
          { variantId: 'v-1', warehouseId: 'wh-1', quantity: '-5', reasonCode: 'TEST' },
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows a positive adjustment when no existing balance', async () => {
      prisma.productVariant.findUnique.mockResolvedValue({ id: 'v-1' });
      prisma.warehouse.findUnique.mockResolvedValue({ id: 'wh-1' });
      prisma.stockBalance.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-new' }) },
            stockBalance: { upsert: jest.fn().mockResolvedValue({}) },
          }),
      );

      const result = await service.createAdjustment(
        { variantId: 'v-1', warehouseId: 'wh-1', quantity: '10', reasonCode: 'OPENING' },
        actor,
      );

      expect(result).toMatchObject({ id: 'mv-new' });
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'STOCK_ADJUSTMENT' }),
      );
    });

    it('allows exactly zeroing out a stock balance', async () => {
      prisma.productVariant.findUnique.mockResolvedValue({ id: 'v-1' });
      prisma.warehouse.findUnique.mockResolvedValue({ id: 'wh-1' });
      prisma.stockBalance.findUnique.mockResolvedValue({
        onHandQty: '5.0000',
        reservedQty: '0.0000',
        repairResvQty: '0.0000',
      });
      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-zero' }) },
            stockBalance: {
              findUnique: jest.fn().mockResolvedValue({
                onHandQty: '5.0000',
                reservedQty: '0.0000',
                repairResvQty: '0.0000',
              }),
              upsert: jest.fn().mockResolvedValue({}),
            },
          }),
      );

      await expect(
        service.createAdjustment(
          { variantId: 'v-1', warehouseId: 'wh-1', quantity: '-5', reasonCode: 'WRITE_DOWN' },
          actor,
        ),
      ).resolves.toMatchObject({ id: 'mv-zero' });
    });
  });

  describe('startStockCount', () => {
    it('rejects if warehouse is missing', async () => {
      prisma.warehouse.findUnique.mockResolvedValue(null);
      await expect(
        service.startStockCount({ warehouseId: 'wh-missing' }, actor),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects a second active count for the same warehouse', async () => {
      prisma.warehouse.findUnique.mockResolvedValue({ id: 'wh-1' });
      prisma.stockCount.findFirst.mockResolvedValue({ id: 'sc-active', status: 'IN_PROGRESS' });
      await expect(
        service.startStockCount({ warehouseId: 'wh-1' }, actor),
      ).rejects.toThrow(ConflictException);
    });

    it('creates a count with expected quantities from current balances', async () => {
      prisma.warehouse.findUnique.mockResolvedValue({ id: 'wh-1' });
      prisma.stockCount.findFirst.mockResolvedValue(null);
      prisma.stockBalance.findMany.mockResolvedValue([
        { variantId: 'v-1', onHandQty: '10.0000' },
        { variantId: 'v-2', onHandQty: '5.0000' },
      ]);
      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            stockCount: {
              create: jest.fn().mockResolvedValue({ id: 'sc-new' }),
            },
            stockCountItem: {
              createMany: jest.fn().mockResolvedValue({ count: 2 }),
            },
          }),
      );

      const result = await service.startStockCount({ warehouseId: 'wh-1' }, actor);
      expect(result).toMatchObject({ id: 'sc-new' });
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'STOCK_COUNT_STARTED' }),
      );
    });
  });

  describe('approveCount', () => {
    it('refuses to approve a count that is not pending approval', async () => {
      prisma.stockCount.findUnique.mockResolvedValue({
        id: 'sc-1',
        status: 'IN_PROGRESS',
        items: [],
      });
      await expect(service.approveCount('sc-1', actor)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('applies COUNT_ADJUSTMENT movements for non-zero variances', async () => {
      prisma.stockCount.findUnique.mockResolvedValue({
        id: 'sc-1',
        warehouseId: 'wh-1',
        status: 'PENDING_APPROVAL',
        items: [
          { id: 'sci-1', variantId: 'v-1', expectedQty: '10', countedQty: '8', varianceQty: '-2.0000' },
          { id: 'sci-2', variantId: 'v-2', expectedQty: '5', countedQty: '5', varianceQty: '0.0000' },
        ],
      });
      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            stockCount: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
            stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-adj' }) },
            stockBalance: { upsert: jest.fn() },
            stockCountItem: { update: jest.fn() },
          }),
      );

      const result = await service.approveCount('sc-1', actor);
      expect(result).toMatchObject({ id: 'sc-1', status: 'APPROVED', adjustedItems: 1 });
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'STOCK_COUNT_APPROVED' }),
      );
    });
  });
});
