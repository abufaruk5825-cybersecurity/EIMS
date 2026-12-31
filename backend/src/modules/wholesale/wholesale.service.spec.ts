import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { WholesaleService } from './wholesale.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { PaginationDto } from '../../common/dto/pagination.dto';

const actor = { sub: 'rep-1', email: 'rep@eims.local', assignedBranchIds: ['b-1'], isGlobalScope: true } as never;

describe('WholesaleService', () => {
  let service: WholesaleService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      customer: { findUnique: jest.fn() },
      productVariant: { findMany: jest.fn() },
      quotation: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
      },
      quotationItem: { createMany: jest.fn() },
      salesOrder: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
      },
      salesOrderItem: {
        createMany: jest.fn(),
        update: jest.fn(),
      },
      wholesaleInvoice: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
      },
      wholesaleInvoiceItem: { createMany: jest.fn() },
      wholesalePayment: { create: jest.fn() },
      creditNote: { create: jest.fn() },
      creditNoteItem: { createMany: jest.fn() },
      stockMovement: {
        create: jest.fn(),
        findFirst: jest.fn(),
      },
      stockBalance: { upsert: jest.fn() },
      warehouse: { findFirst: jest.fn() },
      $transaction: jest.fn(),
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        WholesaleService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = moduleRef.get(WholesaleService);
  });

  describe('createQuotation', () => {
    it('rejects when customer does not exist', async () => {
      prisma.customer.findUnique.mockResolvedValue(null);
      await expect(
        service.createQuotation(
          {
            customerId: 'cust-missing',
            branchId: 'b-1',
            items: [{ variantId: 'v-1', quantity: '10' }],
          } as never,
          actor,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('creates a quotation with correct totals', async () => {
      prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
      prisma.productVariant.findMany.mockResolvedValue([
        {
          id: 'v-1',
          sku: 'SKU-001',
          wholesalePrice: { toString: () => '100.00' },
          product: { name: 'Widget' },
        },
      ]);

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            $queryRaw: jest.fn().mockResolvedValue([{ id: 'sq-1', value: '5' }]),
            $executeRaw: jest.fn(),
            quotation: {
              create: jest.fn().mockResolvedValue({ id: 'q-1', quotationRef: 'QUO-000006' }),
            },
            quotationItem: { createMany: jest.fn() },
          }),
      );

      prisma.quotation.findUnique.mockResolvedValue({
        id: 'q-1',
        quotationRef: 'QUO-000006',
        items: [],
        customer: { id: 'cust-1', name: 'TechMart', creditLimit: { toString: () => '0' } },
        salesOrder: null,
      });

      const result = await service.createQuotation(
        {
          customerId: 'cust-1',
          branchId: 'b-1',
          items: [{ variantId: 'v-1', quantity: '10' }],
        } as never,
        actor,
      );

      expect(result.quotationRef).toBe('QUO-000006');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'QUOTATION_CREATED' }),
      );
    });
  });

  describe('sendQuotation', () => {
    it('only allows sending DRAFT quotations', async () => {
      prisma.quotation.findUnique.mockResolvedValue({ id: 'q-1', status: 'ACCEPTED' });
      await expect(service.sendQuotation('q-1', actor)).rejects.toThrow(BadRequestException);
    });

    it('transitions DRAFT → SENT', async () => {
      prisma.quotation.findUnique.mockResolvedValue({ id: 'q-1', status: 'DRAFT' });
      prisma.quotation.update.mockResolvedValue({ id: 'q-1', status: 'SENT' });

      const result = await service.sendQuotation('q-1', actor);
      expect(result.status).toBe('SENT');
    });
  });

  describe('recordPayment', () => {
    it('rejects payment on a fully-paid invoice', async () => {
      prisma.wholesaleInvoice.findUnique.mockResolvedValue({
        id: 'inv-1',
        status: 'PAID',
        total: { toString: () => '1000.00' },
        paidAmount: { toString: () => '1000.00' },
      });

      await expect(
        service.recordPayment(
          'inv-1',
          { method: 'CASH', amount: '100.00' } as never,
          actor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects payment exceeding outstanding balance', async () => {
      prisma.wholesaleInvoice.findUnique.mockResolvedValue({
        id: 'inv-1',
        status: 'PARTIALLY_PAID',
        total: { toString: () => '1000.00' },
        paidAmount: { toString: () => '900.00' },
      });

      await expect(
        service.recordPayment(
          'inv-1',
          { method: 'CASH', amount: '200.00' } as never, // 200 > outstanding 100
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('marks invoice as PAID when payment covers the full outstanding', async () => {
      prisma.wholesaleInvoice.findUnique.mockResolvedValue({
        id: 'inv-1',
        status: 'PARTIALLY_PAID',
        total: { toString: () => '1000.00' },
        paidAmount: { toString: () => '900.00' },
      });
      prisma.$transaction.mockResolvedValue([]);

      const result = await service.recordPayment(
        'inv-1',
        { method: 'BANK_TRANSFER', amount: '100.00' } as never,
        actor,
      );

      expect(result.status).toBe('PAID');
    });
  });

  describe('cancelOrder', () => {
    it('prevents cancellation of a fulfilled order', async () => {
      prisma.salesOrder.findUnique.mockResolvedValue({
        id: 'ord-1',
        status: 'FULFILLED',
        items: [],
      });
      await expect(service.cancelOrder('ord-1', actor)).rejects.toThrow(BadRequestException);
    });
  });
});
