import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PurchasingService } from './purchasing.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'po-1', email: 'buyer@eims.local', assignedBranchIds: ['b-1'], isGlobalScope: true } as never;

describe('PurchasingService', () => {
  let service: PurchasingService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      supplier: { findUnique: jest.fn() },
      branch: { findUnique: jest.fn() },
      warehouse: { findUnique: jest.fn() },
      productVariant: { findMany: jest.fn() },
      purchaseOrder: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const ref = await Test.createTestingModule({
      providers: [
        PurchasingService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = ref.get(PurchasingService);
  });

  it('lists purchase orders with computed totalAmount', async () => {
    prisma.$transaction.mockResolvedValue([
      1,
      [
        {
          id: 'po-1',
          poNumber: 'PO-000001',
          status: 'DRAFT',
          expectedDate: null,
          notes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          supplier: { id: 's-1', name: 'Sunrise' },
          branch: { id: 'b-1', name: 'Main' },
          items: [{ orderedQty: '5', receivedQty: '0', agreedCost: '100' }],
          _count: { items: 1, receipts: 0 },
        },
      ],
    ]);

    const res = await service.findAll({ page: 1, limit: 20 } as never);
    expect(res.data).toHaveLength(1);
    expect(res.data[0].totalAmount).toBe('500.0000');
  });

  it('rejects create when supplier does not exist', async () => {
    prisma.supplier.findUnique.mockResolvedValue(null);
    prisma.branch.findUnique.mockResolvedValue({ id: 'b-1' });
    await expect(
      service.create(
        {
          supplierId: 'missing',
          branchId: 'b-1',
          items: [{ variantId: 'v-1', orderedQty: '2', agreedCost: '10' }],
        },
        actor,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('creates a draft PO with generated reference', async () => {
    prisma.supplier.findUnique.mockResolvedValue({ id: 's-1' });
    prisma.branch.findUnique.mockResolvedValue({ id: 'b-1' });
    prisma.productVariant.findMany.mockResolvedValue([{ id: 'v-1' }]);
    prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
      fn({
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'seq-1', value: '0' }]),
        $executeRaw: jest.fn().mockResolvedValue(1),
        purchaseOrder: {
          create: jest.fn().mockResolvedValue({ id: 'po-1', poNumber: 'PO-000001' }),
        },
        purchaseOrderItem: { createMany: jest.fn() },
      }),
    );
    prisma.purchaseOrder.findUnique.mockResolvedValue({
      id: 'po-1',
      poNumber: 'PO-000001',
      status: 'DRAFT',
      items: [],
      receipts: [],
    });

    const po = await service.create(
      {
        supplierId: 's-1',
        branchId: 'b-1',
        items: [{ variantId: 'v-1', orderedQty: '10', agreedCost: '50' }],
      },
      actor,
    );
    expect(po.poNumber).toBe('PO-000001');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PO_CREATED' }),
    );
  });

  it('rejects receiving on a DRAFT purchase order', async () => {
    prisma.purchaseOrder.findUnique.mockResolvedValue({
      id: 'po-1',
      status: 'DRAFT',
      items: [],
    });
    prisma.warehouse.findUnique.mockResolvedValue({ id: 'wh-1' });

    await expect(
      service.receive(
        'po-1',
        { warehouseId: 'wh-1', items: [{ variantId: 'v-1', acceptedQty: '1' }] },
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('receives goods, posts stock movement, and marks PO RECEIVED', async () => {
    prisma.purchaseOrder.findUnique.mockResolvedValue({
      id: 'po-1',
      poNumber: 'PO-000001',
      status: 'APPROVED',
      items: [
        {
          id: 'poi-1',
          variantId: 'v-1',
          orderedQty: '5',
          receivedQty: '0',
          agreedCost: '100',
        },
      ],
    });
    prisma.warehouse.findUnique.mockResolvedValue({ id: 'wh-1' });

    const mvCreate = jest.fn().mockResolvedValue({ id: 'mv-1' });
    prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
      fn({
        purchaseReceipt: { create: jest.fn().mockResolvedValue({ id: 'rc-1' }) },
        purchaseReceiptItem: { create: jest.fn() },
        purchaseOrderItem: { update: jest.fn() },
        purchaseOrder: { update: jest.fn() },
        stockMovement: { create: mvCreate },
        $executeRaw: jest.fn().mockResolvedValue(1),
      }),
    );

    const res = await service.receive(
      'po-1',
      { warehouseId: 'wh-1', items: [{ variantId: 'v-1', acceptedQty: '5' }] },
      actor,
    );
    expect(res.poStatus).toBe('RECEIVED');
    expect(mvCreate).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PO_RECEIVED' }),
    );
  });

  it('blocks cancelling an already-cancelled PO', async () => {
    prisma.purchaseOrder.findUnique.mockResolvedValue({
      id: 'po-1',
      status: 'CANCELLED',
    });
    await expect(service.cancel('po-1', actor)).rejects.toThrow(ConflictException);
  });
});
