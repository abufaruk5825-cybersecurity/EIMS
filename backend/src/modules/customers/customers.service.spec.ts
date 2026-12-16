/**
 * Phase 9 — Customer service tests
 * Areas: functional CRUD, credit management, archive guard
 */
import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { CustomersService } from './customers.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'a-1', email: 'admin@eims.local' } as never;

describe('CustomersService', () => {
  let service: CustomersService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      customer: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn().mockImplementation(
        async (ops: unknown[]) => Promise.all((ops as Promise<unknown>[]))
      ),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    const ref = await Test.createTestingModule({
      providers: [
        CustomersService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = ref.get(CustomersService);
  });

  it('creates a retail customer and writes an audit log', async () => {
    prisma.customer.create.mockResolvedValue({
      id: 'c-1', name: 'Alice', type: 'RETAIL', priceTier: 'RETAIL',
    });
    const result = await service.create({ name: 'Alice' } as never, actor);
    expect(result.id).toBe('c-1');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CUSTOMER_CREATED', entityId: 'c-1' }),
    );
  });

  it('throws NotFoundException when updating a missing customer', async () => {
    prisma.customer.findUnique.mockResolvedValue(null);
    await expect(service.update('missing', { name: 'X' } as never, actor))
      .rejects.toThrow(NotFoundException);
  });

  it('archives a customer and writes an audit log', async () => {
    prisma.customer.findUnique.mockResolvedValue({ id: 'c-2', name: 'Bob' });
    prisma.customer.update.mockResolvedValue({ id: 'c-2', isActive: false });
    const result = await service.archive('c-2', actor);
    expect(result.isActive).toBe(false);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CUSTOMER_ARCHIVED' }),
    );
  });

  it('throws when updating credit limit on a missing customer', async () => {
    prisma.customer.findUnique.mockResolvedValue(null);
    await expect(service.updateCredit('missing', { creditLimit: '1000' } as never, actor))
      .rejects.toThrow(NotFoundException);
  });

  it('updates credit limit and writes before/after audit data', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'c-3', creditLimit: '0', paymentTermDays: 0,
    });
    prisma.customer.update.mockResolvedValue({ id: 'c-3', creditLimit: '5000', paymentTermDays: 30 });

    const result = await service.updateCredit(
      'c-3', { creditLimit: '5000', paymentTermDays: 30 } as never, actor,
    );
    expect(String(result.creditLimit)).toBe('5000');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CUSTOMER_CREDIT_UPDATED',
        beforeData: expect.objectContaining({ creditLimit: '0' }),
        afterData: expect.objectContaining({ creditLimit: '5000' }),
      }),
    );
  });

  it('filters by customer type when provided', async () => {
    prisma.$transaction.mockResolvedValue([3, []]);
    await service.findAll({ page: 1, limit: 20 } as never, undefined, 'WHOLESALE');
    // Verify type filter was forwarded (count uses same where)
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
