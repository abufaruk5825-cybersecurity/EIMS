/**
 * Phase 9 — Wholesale credit management tests
 * Areas: credit limit enforcement, payment recording, credit note integrity
 */
import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WholesaleService } from './wholesale.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'rep-1', email: 'rep@eims.local', assignedBranchIds: ['b-1'], isGlobalScope: true } as never;

describe('WholesaleService — Credit and Payment', () => {
  let service: WholesaleService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      customer: { findUnique: jest.fn() },
      productVariant: { findMany: jest.fn().mockResolvedValue([]) },
      quotation: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0), create: jest.fn(), update: jest.fn() },
      quotationItem: { createMany: jest.fn() },
      salesOrder: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0), create: jest.fn(), update: jest.fn() },
      salesOrderItem: { createMany: jest.fn(), update: jest.fn() },
      wholesaleInvoice: {
        findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0), create: jest.fn(), update: jest.fn(),
        aggregate: jest.fn().mockResolvedValue({ _sum: { total: null, paidAmount: null }, _count: { id: 0 } }),
      },
      wholesaleInvoiceItem: { createMany: jest.fn() },
      wholesalePayment: { create: jest.fn() },
      creditNote: { create: jest.fn() },
      creditNoteItem: { createMany: jest.fn() },
      stockMovement: { create: jest.fn(), findFirst: jest.fn() },
      warehouse: { findFirst: jest.fn() },
      $transaction: jest.fn(),
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    const ref = await Test.createTestingModule({
      providers: [
        WholesaleService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = ref.get(WholesaleService);
  });

  describe('credit limit enforcement', () => {
    it('blocks order conversion when customer exceeds credit limit', async () => {
      prisma.quotation.findUnique.mockResolvedValue({
        id: 'q-1', status: 'SENT', salesOrder: null,
        customerId: 'c-1', branchId: 'b-1',
        total: '15000.0000',
        items: [],
        customer: { id: 'c-1', name: 'TechMart', creditLimit: '10000.0000', paymentTermDays: 30 },
      });
      // Outstanding balance already at 8000 → 8000 + 15000 > 10000
      prisma.wholesaleInvoice.findMany.mockResolvedValue([
        { total: '8000.0000', paidAmount: '0.0000' },
      ]);

      await expect(service.convertToOrder('q-1', {}, actor))
        .rejects.toThrow(BadRequestException);
    });

    it('allows conversion when customer has no credit limit (limit = 0)', async () => {
      prisma.quotation.findUnique.mockResolvedValue({
        id: 'q-2', status: 'SENT', salesOrder: null,
        customerId: 'c-2', branchId: 'b-1',
        total: '50000.0000', items: [],
        customer: { id: 'c-2', name: 'GadgetHub', creditLimit: '0.0000', paymentTermDays: 0 },
      });
      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            $queryRaw: jest.fn().mockResolvedValue([{ id: 'sq-1', value: '5' }]),
            $executeRaw: jest.fn(),
            salesOrder: { create: jest.fn().mockResolvedValue({ id: 'ord-1', orderRef: 'ORD-000006' }) },
            salesOrderItem: { createMany: jest.fn() },
            warehouse: { findFirst: jest.fn().mockResolvedValue(null) }, // no warehouse → no reservation
            quotation: { update: jest.fn() },
          }),
      );
      prisma.salesOrder.findUnique.mockResolvedValue({
        id: 'ord-1', orderRef: 'ORD-000006', items: [],
        customer: { id: 'c-2', name: 'GadgetHub' },
        invoices: [], quotation: null,
      });

      const result = await service.convertToOrder('q-2', {}, actor);
      expect(result.orderRef).toBe('ORD-000006');
    });
  });

  describe('payment recording', () => {
    it('marks invoice as PARTIALLY_PAID when partial payment received', async () => {
      prisma.wholesaleInvoice.findUnique.mockResolvedValue({
        id: 'inv-1', status: 'ISSUED',
        total: '1000.0000', paidAmount: '0.0000',
      });
      prisma.$transaction.mockResolvedValue([]);

      const result = await service.recordPayment(
        'inv-1', { method: 'CASH', amount: '400.00' } as never, actor,
      );
      expect(result.status).toBe('PARTIALLY_PAID');
      expect(result.paidAmount).toBe('400.0000');
    });

    it('marks invoice as PAID when final payment received', async () => {
      prisma.wholesaleInvoice.findUnique.mockResolvedValue({
        id: 'inv-2', status: 'PARTIALLY_PAID',
        total: '500.0000', paidAmount: '300.0000',
      });
      prisma.$transaction.mockResolvedValue([]);

      const result = await service.recordPayment(
        'inv-2', { method: 'BANK_TRANSFER', amount: '200.00' } as never, actor,
      );
      expect(result.status).toBe('PAID');
      expect(result.paidAmount).toBe('500.0000');
    });
  });

  describe('credit note', () => {
    it('rejects credit note for a variant not on the original invoice', async () => {
      prisma.wholesaleInvoice.findUnique.mockResolvedValue({
        id: 'inv-3', status: 'PAID',
        items: [{ variantId: 'v-1', productNameSnapshot: 'P', unitPriceSnapshot: '100.0000' }],
      });

      // Configure $transaction to actually run the callback so the validation executes
      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            $queryRaw: jest.fn().mockResolvedValue([{ id: 'sq-1', value: '1' }]),
            $executeRaw: jest.fn(),
            creditNote: { create: jest.fn() },
            creditNoteItem: { createMany: jest.fn() },
          }),
      );

      await expect(
        service.issueCreditNote(
          'inv-3',
          { reason: 'Wrong item', items: [{ variantId: 'v-NOT-ON-INVOICE', quantity: '1' }] } as never,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException for a missing invoice', async () => {
      prisma.wholesaleInvoice.findUnique.mockResolvedValue(null);
      await expect(
        service.issueCreditNote('missing', { reason: 'x', items: [] } as never, actor),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
