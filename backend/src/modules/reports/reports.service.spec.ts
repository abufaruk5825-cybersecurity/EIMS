import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ReportsService } from './reports.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ROLE_CATALOG } from '../roles/role-catalog';

/** Build a minimal aggregate mock */
const makeAggregate = (total: string, count = 0) => ({
  _sum: { total, paidAmount: '0' },
  _count: { id: count },
});

describe('ReportsService', () => {
  let service: ReportsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      sale: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue(makeAggregate('0')),
      },
      wholesaleInvoice: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue(makeAggregate('0')),
      },
      repairJob: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      repairInvoice: {
        findMany: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue(makeAggregate('0')),
      },
      repairJobPart: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      purchaseOrder: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      stockBalance: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      stockMovement: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      customer: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      supplier: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      supplierInvoice: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      auditLog: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      productVariant: {
        count: jest.fn().mockResolvedValue(0),
      },
      warehouse: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(),
      $queryRaw: jest.fn().mockResolvedValue([{ count: BigInt(0) }]),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(ReportsService);
  });

  describe('salesReport', () => {
    it('returns empty data when no sales exist', async () => {
      prisma.$transaction.mockResolvedValue([0, []]);
      const result = await service.salesReport({});
      expect(result.data).toEqual([]);
      expect(result.summary.saleCount).toBe(0);
      expect(result.summary.totalRevenue).toBe('0.0000');
    });

    it('calculates grossMarginEstimate per sale', async () => {
      prisma.$transaction.mockResolvedValue([
        1,
        [
          {
            id: 's-1',
            receiptNumber: 'RET-000001',
            completedAt: new Date(),
            subtotal: '349.0000',
            discountTotal: '0.0000',
            total: '349.0000',
            customer: null,
            cashier: { firstName: 'C', lastName: 'D' },
            branch: { name: 'Main' },
            payments: [{ method: 'CASH', amount: '349.0000' }],
            items: [
              {
                lineTotal: '349.0000',
                quantity: '1.0000',
                variant: {
                  costPrice: '220.0000',
                  product: { name: 'Galaxy', categoryId: 'cat-1' },
                },
              },
            ],
          },
        ],
      ]);

      const result = await service.salesReport({});
      expect(result.data).toHaveLength(1);
      // margin = 349 − 220 = 129
      expect(result.data[0].grossMarginEstimate).toBe('129.0000');
      expect(result.summary.grossMarginEstimate).toBe('129.0000');
    });
  });

  describe('inventoryValuationReport', () => {
    it('computes cost and retail valuation correctly', async () => {
      prisma.$transaction.mockResolvedValue([
        1,
        [
          {
            variantId: 'v-1',
            onHandQty: '10.0000',
            reservedQty: '2.0000',
            repairResvQty: '1.0000',
            damagedQty: '0.0000',
            quarantineQty: '0.0000',
            inTransitQty: '0.0000',
            writtenOffQty: '0.0000',
            variant: {
              id: 'v-1',
              sku: 'SKU-001',
              costPrice: '220.0000',
              retailPrice: '349.0000',
              wholesalePrice: '299.0000',
              reorderPoint: 5,
              attributes: {},
              product: {
                name: 'Galaxy A55',
                category: { name: 'Mobile Phones' },
                brand: { name: 'Samsung' },
              },
            },
            warehouse: {
              name: 'Main Store',
              branch: { name: 'Main Branch' },
            },
          },
        ],
      ]);

      const result = await service.inventoryValuationReport({});
      const item = result.data[0];
      // available = 10 − 2 − 1 = 7
      expect(item.available).toBe('7.0000');
      // cost valuation = 10 × 220 = 2200
      expect(item.costValuation).toBe('2200.0000');
      // retail valuation = 10 × 349 = 3490
      expect(item.retailValuation).toBe('3490.0000');
      // 7 available > reorderPoint 5 → not low stock
      expect(item.isLowStock).toBe(false);
      expect(result.summary.totalCostValuation).toBe('2200.0000');
    });

    it('flags items as low stock when available <= reorderPoint', async () => {
      prisma.$transaction.mockResolvedValue([
        1,
        [
          {
            variantId: 'v-2',
            onHandQty: '3.0000',
            reservedQty: '0.0000',
            repairResvQty: '0.0000',
            damagedQty: '0.0000',
            quarantineQty: '0.0000',
            inTransitQty: '0.0000',
            writtenOffQty: '0.0000',
            variant: {
              id: 'v-2',
              sku: 'SKU-002',
              costPrice: '100.0000',
              retailPrice: '150.0000',
              wholesalePrice: '120.0000',
              reorderPoint: 5, // 3 available <= 5 → low stock
              attributes: {},
              product: {
                name: 'Battery',
                category: { name: 'Parts' },
                brand: { name: 'Generic' },
              },
            },
            warehouse: {
              name: 'Workshop',
              branch: { name: 'Main Branch' },
            },
          },
        ],
      ]);

      const result = await service.inventoryValuationReport({});
      expect(result.data[0].isLowStock).toBe(true);
      expect(result.summary.lowStockCount).toBe(1);
    });
  });

  describe('dashboardSummary', () => {
    it('returns all KPI fields with real query results', async () => {
      prisma.sale.aggregate.mockResolvedValue({ _sum: { total: '12480.0000' }, _count: { id: 36 } });
      prisma.wholesaleInvoice.aggregate
        .mockResolvedValueOnce({ _sum: { total: '38900.0000' }, _count: { id: 8 } })
        .mockResolvedValueOnce({ _sum: { total: '4200.0000', paidAmount: '0' }, _count: { id: 3 } });
      prisma.repairInvoice.aggregate.mockResolvedValue({ _sum: { total: '2150.0000' }, _count: { id: 12 } });
      prisma.repairJob.count.mockResolvedValue(5);
      prisma.$queryRaw.mockResolvedValue([{ count: BigInt(7) }]);
      prisma.productVariant.count.mockResolvedValue(148);
      prisma.customer.count.mockResolvedValue(62);

      const result = await service.dashboardSummary();

      expect(result.kpis.retailRevenue).toBe('12480.0000');
      expect(result.kpis.wholesaleRevenue).toBe('38900.0000');
      expect(result.kpis.repairRevenue).toBe('2150.0000');
      expect(result.kpis.openRepairJobs).toBe(5);
      expect(result.kpis.lowStockItemCount).toBe(7);
      expect(result.kpis.activeProductVariants).toBe(148);
      expect(result.kpis.activeCustomers).toBe(62);
      // totalRevenue = 12480 + 38900 + 2150 = 53530
      expect(result.kpis.totalRevenue).toBe('53530.0000');
    });

    it('scopes INVENTORY_CONTROLLER to inventory/catalog KPIs only (no revenue leak)', async () => {
      prisma.$queryRaw.mockResolvedValue([{ count: BigInt(4) }]);
      prisma.productVariant.count.mockResolvedValue(22);

      const actor = {
        sub: 'u-inv',
        email: 'inv@eims.local',
        roles: ['INVENTORY_CONTROLLER'],
        permissions: ROLE_CATALOG.INVENTORY_CONTROLLER,
        assignedBranchIds: ['branch-a'],
        isGlobalScope: false,
      } as never;

      const result = await service.dashboardSummary(undefined, undefined, undefined, actor);

      expect(result.scope).toEqual({ type: 'branch', branchIds: ['branch-a'] });
      expect(result.kpis).toEqual({ lowStockItemCount: 4, activeProductVariants: 22 });
      expect(result.kpis).not.toHaveProperty('retailRevenue');
      expect(result.kpis).not.toHaveProperty('wholesaleRevenue');
      expect(result.kpis).not.toHaveProperty('repairRevenue');
      expect(result.kpis).not.toHaveProperty('totalRevenue');
      expect(result.kpis).not.toHaveProperty('overdueInvoiceCount');
      expect(prisma.sale.aggregate).not.toHaveBeenCalled();
      expect(prisma.wholesaleInvoice.aggregate).not.toHaveBeenCalled();
      expect(prisma.repairInvoice.aggregate).not.toHaveBeenCalled();
    });

    it('scopes REPORT_VIEWER (reports:read only) to empty KPI set without leaking revenue', async () => {
      const actor = {
        sub: 'u-rv',
        email: 'viewer@eims.local',
        roles: ['REPORT_VIEWER'],
        permissions: ROLE_CATALOG.REPORT_VIEWER,
        assignedBranchIds: ['branch-a'],
        isGlobalScope: false,
      } as never;

      const result = await service.dashboardSummary(undefined, undefined, undefined, actor);
      expect(result.visibleKpis).toEqual([]);
      expect(result.kpis).toEqual({});
      expect(prisma.sale.aggregate).not.toHaveBeenCalled();
    });

    it('enforces branch scope for BRANCH_MANAGER and rejects unauthorized branchId with 403', async () => {
      const manager = {
        sub: 'u-mgr',
        email: 'mgr@eims.local',
        roles: ['BRANCH_MANAGER'],
        permissions: ROLE_CATALOG.BRANCH_MANAGER,
        assignedBranchIds: ['branch-a'],
        isGlobalScope: false,
      } as never;

      await expect(
        service.dashboardSummary('branch-b', undefined, undefined, manager),
      ).rejects.toThrow(ForbiddenException);

      await service.dashboardSummary(undefined, '2026-12-01', '2026-12-25', manager);

      expect(prisma.sale.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ branchId: 'branch-a' }),
        }),
      );
      expect(prisma.wholesaleInvoice.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ order: { branchId: 'branch-a' } }),
        }),
      );
      expect(prisma.repairInvoice.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ repairJob: { branchId: 'branch-a' } }),
        }),
      );
    });

    it('grants ADMIN wildcard global access across all KPIs', async () => {
      const admin = {
        sub: 'u-admin',
        email: 'admin@eims.local',
        roles: ['ADMIN'],
        permissions: ROLE_CATALOG.ADMIN,
        assignedBranchIds: [],
        isGlobalScope: true,
      } as never;

      const result = await service.dashboardSummary(undefined, undefined, undefined, admin);
      expect(result.scope).toEqual({ type: 'global', branchIds: 'all' });
      expect(result.visibleKpis).toEqual(
        expect.arrayContaining([
          'retailRevenue',
          'wholesaleRevenue',
          'repairRevenue',
          'openRepairJobs',
          'totalRevenue',
          'lowStockItemCount',
          'overdueInvoiceCount',
          'activeProductVariants',
          'activeCustomers',
        ]),
      );
    });
  });

  describe('paymentBalancesReport', () => {
    it('computes net position correctly', async () => {
      prisma.wholesaleInvoice.findMany.mockResolvedValue([
        {
          invoiceNumber: 'INV-000001',
          total: '5000.0000',
          paidAmount: '2000.0000',
          dueDate: new Date('2026-12-01'),
          status: 'PARTIALLY_PAID',
          order: { customer: { name: 'TechMart' } },
          payments: [],
        },
      ]);
      prisma.supplierInvoice.findMany.mockResolvedValue([
        {
          invoiceRef: 'SUPP-001',
          amount: '3000.0000',
          paidAmount: '1000.0000',
          dueDate: new Date('2026-12-15'),
          status: 'PARTIAL',
          supplier: { name: 'Sunrise' },
          payments: [],
        },
      ]);

      const result = await service.paymentBalancesReport();
      // receivable outstanding = 5000 − 2000 = 3000
      expect(result.receivables.totalOutstanding).toBe('3000.0000');
      // payable outstanding = 3000 − 1000 = 2000
      expect(result.payables.totalOutstanding).toBe('2000.0000');
      // net = 3000 − 2000 = 1000
      expect(result.netPosition).toBe('1000.0000');
    });
  });

  describe('auditReport', () => {
    it('returns audit entries with pagination meta', async () => {
      prisma.$transaction.mockResolvedValue([
        2,
        [
          { id: 'al-1', actorEmail: 'a@eims.local', action: 'SALE_CREATED', entityType: 'sale', entityId: 's-1', afterData: null, ipAddress: null, createdAt: new Date() },
          { id: 'al-2', actorEmail: 'b@eims.local', action: 'PRODUCT_EDITED', entityType: 'product', entityId: 'p-1', afterData: null, ipAddress: null, createdAt: new Date() },
        ],
      ]);

      const result = await service.auditReport({ page: 1, limit: 50 });
      expect(result.data).toHaveLength(2);
      expect(result.meta.total).toBe(2);
      expect(result.note).toContain('append-only');
    });
  });

  describe('branch isolation (AUD-09)', () => {
    const branchActor = {
      sub: 'bm-1',
      email: 'bm@eims.local',
      firstName: 'Branch',
      lastName: 'Manager',
      roles: ['BRANCH_MANAGER'],
      permissions: ['reports:read', 'reports:finance'],
      assignedBranchIds: ['b-1'],
      isGlobalScope: false,
    };
    const globalActor = {
      ...branchActor,
      sub: 'owner-1',
      roles: ['BUSINESS_OWNER'],
      assignedBranchIds: [],
      isGlobalScope: true,
    };

    it('rejects cross-branch report queries for branch-scoped actors', async () => {
      await expect(service.salesReport({ branchId: 'b-2' }, branchActor)).rejects.toThrow(ForbiddenException);
      await expect(service.wholesaleReport({ branchId: 'b-2' }, branchActor)).rejects.toThrow(ForbiddenException);
      await expect(service.repairReport({ branchId: 'b-2' }, branchActor)).rejects.toThrow(ForbiddenException);
      await expect(service.purchaseReport({ branchId: 'b-2' }, branchActor)).rejects.toThrow(ForbiddenException);
      await expect(service.profitabilityReport(undefined, undefined, 'b-2', branchActor)).rejects.toThrow(ForbiddenException);
      await expect(service.paymentBalancesReport(undefined, undefined, 'b-2', branchActor)).rejects.toThrow(ForbiddenException);
    });

    it('rejects inventory and stock movement reports for warehouses in another branch', async () => {
      prisma.warehouse.findUnique.mockResolvedValue({ branchId: 'b-2' });
      await expect(service.inventoryValuationReport({ warehouseId: 'wh-2' }, branchActor)).rejects.toThrow(ForbiddenException);
      await expect(service.stockMovementReport({ warehouseId: 'wh-2' }, branchActor)).rejects.toThrow(ForbiddenException);
    });

    it('scopes omitted branchId and warehouseId filters to assigned branches', async () => {
      prisma.$transaction.mockResolvedValue([0, []]);
      await service.salesReport({}, branchActor);
      expect(prisma.sale.count).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ branchId: 'b-1' }) }),
      );

      await service.inventoryValuationReport({}, branchActor);
      expect(prisma.stockBalance.count).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ warehouse: { branchId: 'b-1' } }) }),
      );

      await service.stockMovementReport({}, branchActor);
      expect(prisma.stockMovement.count).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ warehouse: { branchId: 'b-1' } }) }),
      );

      await service.profitabilityReport(undefined, undefined, undefined, branchActor);
      expect(prisma.sale.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ branchId: 'b-1' }) }),
      );
      expect(prisma.wholesaleInvoice.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ order: { branchId: 'b-1' } }) }),
      );
    });

    it('scopes customerReport and supplierReport aggregates to assigned branches', async () => {
      prisma.$transaction.mockResolvedValueOnce([1, [{
        id: 'c-1',
        name: 'Acme',
        type: 'RETAIL',
        phone: null,
        email: null,
        creditLimit: '0',
        paymentTermDays: 0,
        creditLimits: [],
        _count: { sales: 0, salesOrders: 0, repairJobs: 0 },
      }]]);
      await service.customerReport({}, branchActor);
      expect(prisma.sale.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ branchId: 'b-1' }) }),
      );
      expect(prisma.wholesaleInvoice.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ order: { branchId: 'b-1' } }) }),
      );

      prisma.$transaction.mockResolvedValueOnce([1, [{
        id: 's-1',
        name: 'Sup',
        phone: null,
        email: null,
        paymentTermDays: 30,
        _count: { purchaseOrders: 0, supplierInvoices: 0 },
      }]]);
      await service.supplierReport({}, branchActor);
      expect(prisma.supplierInvoice.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ purchaseOrder: { branchId: 'b-1' } }) }),
      );
    });

    it('allows global-scope actors to query any branch', async () => {
      prisma.$transaction.mockResolvedValue([0, []]);
      await service.salesReport({ branchId: 'b-2' }, globalActor);
      expect(prisma.sale.count).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ branchId: 'b-2' }) }),
      );
    });
  });
});
