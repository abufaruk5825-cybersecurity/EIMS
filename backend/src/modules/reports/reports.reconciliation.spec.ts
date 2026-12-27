/**
 * Phase 9 — Report reconciliation tests (Area 9: financial reconciliation)
 * Verifies that report formulas match the documented specifications and that
 * calculated totals cross-check correctly.
 */
import { Test } from '@nestjs/testing';
import { ReportsService } from './reports.service';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

describe('ReportsService — Financial Reconciliation', () => {
  let service: ReportsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      sale: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue({ _sum: { total: null }, _count: { id: 0 } }) },
      wholesaleInvoice: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue({ _sum: { total: null, paidAmount: null }, _count: { id: 0 } }) },
      repairJob: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      repairInvoice: { findMany: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue({ _sum: { total: null }, _count: { id: 0 } }) },
      repairJobPart: { findMany: jest.fn().mockResolvedValue([]) },
      purchaseOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      stockBalance: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      stockMovement: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      customer: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      supplier: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      supplierInvoice: { findMany: jest.fn().mockResolvedValue([]) },
      auditLog: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      productVariant: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn(),
      $queryRaw: jest.fn().mockResolvedValue([{ count: BigInt(0) }]),
    };
    const ref = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = ref.get(ReportsService);
  });

  describe('RECON-FIN-01: retail summary totals cross-check', () => {
    it('summary.totalRevenue equals sum of individual sale.total values', async () => {
      prisma.$transaction.mockResolvedValue([
        3,
        [
          { id: 's1', receiptNumber: 'RET-001', completedAt: new Date(), subtotal: '300', discountTotal: '30', total: '270.0000',
            customer: null, cashier: { firstName: 'C', lastName: 'D' }, branch: { name: 'M' }, payments: [],
            items: [{ lineTotal: '270.0000', quantity: '1', variant: { costPrice: '200', product: { name: 'P', categoryId: 'c1' } } }] },
          { id: 's2', receiptNumber: 'RET-002', completedAt: new Date(), subtotal: '100', discountTotal: '0', total: '100.0000',
            customer: null, cashier: { firstName: 'A', lastName: 'B' }, branch: { name: 'M' }, payments: [],
            items: [{ lineTotal: '100.0000', quantity: '1', variant: { costPrice: '70', product: { name: 'Q', categoryId: 'c1' } } }] },
          { id: 's3', receiptNumber: 'RET-003', completedAt: new Date(), subtotal: '50', discountTotal: '5', total: '45.0000',
            customer: null, cashier: { firstName: 'X', lastName: 'Y' }, branch: { name: 'M' }, payments: [],
            items: [{ lineTotal: '45.0000', quantity: '1', variant: { costPrice: '30', product: { name: 'R', categoryId: 'c1' } } }] },
        ],
      ]);

      const report = await service.salesReport({});
      const sumOfItems = report.data.reduce(
        (s, r) => s.plus(r.total), new Decimal(0),
      );
      expect(report.summary.totalRevenue).toBe(sumOfItems.toFixed(4));
      expect(report.summary.totalRevenue).toBe('415.0000');
    });
  });

  describe('RECON-FIN-02: payment balance net position', () => {
    it('net position = receivables − payables', async () => {
      prisma.wholesaleInvoice.findMany.mockResolvedValue([
        { invoiceNumber: 'INV-1', total: '5000.0000', paidAmount: '2000.0000',
          dueDate: new Date(), status: 'PARTIALLY_PAID',
          order: { customer: { name: 'TechMart' } }, payments: [] },
      ]);
      prisma.supplierInvoice.findMany.mockResolvedValue([
        { invoiceRef: 'S-1', amount: '3000.0000', paidAmount: '0.0000',
          dueDate: new Date(), status: 'UNPAID',
          supplier: { name: 'Sunrise' }, payments: [] },
      ]);

      const result = await service.paymentBalancesReport();
      // Receivable outstanding: 5000 − 2000 = 3000
      // Payable outstanding: 3000 − 0 = 3000
      // Net: 3000 − 3000 = 0
      expect(result.receivables.totalOutstanding).toBe('3000.0000');
      expect(result.payables.totalOutstanding).toBe('3000.0000');
      expect(result.netPosition).toBe('0.0000');
    });
  });

  describe('RECON-FIN-03: profitability report labels estimate correctly', () => {
    it('disclaimer is always present and mentions OD-005', async () => {
      prisma.sale.findMany.mockResolvedValue([]);
      prisma.wholesaleInvoice.findMany.mockResolvedValue([]);
      prisma.repairInvoice.findMany.mockResolvedValue([]);
      prisma.repairJobPart.findMany.mockResolvedValue([]);

      const result = await service.profitabilityReport();
      expect(result.disclaimer).toContain('OD-005');
      expect(result.disclaimer.toLowerCase()).toContain('estimate');
    });
  });

  describe('RECON-FIN-04: inventory valuation summary', () => {
    it('totalCostValuation = sum of all individual costValuation lines', async () => {
      prisma.$transaction.mockResolvedValue([
        2,
        [
          { variantId: 'v1', onHandQty: '10', reservedQty: '0', repairResvQty: '0',
            damagedQty: '0', quarantineQty: '0', inTransitQty: '0', writtenOffQty: '0',
            variant: { id: 'v1', sku: 'A', costPrice: '100', retailPrice: '150',
              wholesalePrice: '120', reorderPoint: 2, attributes: {},
              product: { name: 'P', category: { name: 'C' }, brand: { name: 'B' } } },
            warehouse: { name: 'W', branch: { name: 'BN' } } },
          { variantId: 'v2', onHandQty: '5', reservedQty: '0', repairResvQty: '0',
            damagedQty: '0', quarantineQty: '0', inTransitQty: '0', writtenOffQty: '0',
            variant: { id: 'v2', sku: 'B', costPrice: '200', retailPrice: '300',
              wholesalePrice: '250', reorderPoint: 1, attributes: {},
              product: { name: 'Q', category: { name: 'D' }, brand: { name: 'E' } } },
            warehouse: { name: 'W', branch: { name: 'BN' } } },
        ],
      ]);

      const report = await service.inventoryValuationReport({});
      const sumFromItems = report.data.reduce(
        (s, e) => s.plus(e.costValuation), new Decimal(0),
      );
      expect(report.summary.totalCostValuation).toBe(sumFromItems.toFixed(4));
      // v1: 10×100 = 1000, v2: 5×200 = 1000 → total 2000
      expect(report.summary.totalCostValuation).toBe('2000.0000');
    });
  });
});
