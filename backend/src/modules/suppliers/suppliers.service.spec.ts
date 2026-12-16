/**
 * Phase 9 — Supplier service tests
 */
import { Test } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { SuppliersService } from './suppliers.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'a-1', email: 'admin@eims.local' } as never;

describe('SuppliersService', () => {
  let service: SuppliersService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      supplier: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn().mockImplementation(async (ops: unknown[]) =>
        Promise.all((ops as Promise<unknown>[])),
      ),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    const ref = await Test.createTestingModule({
      providers: [
        SuppliersService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = ref.get(SuppliersService);
  });

  it('creates a supplier and writes an audit log', async () => {
    prisma.supplier.findFirst.mockResolvedValue(null);
    prisma.supplier.create.mockResolvedValue({ id: 's-1', name: 'Sunrise Electronics' });
    const result = await service.create({ name: 'Sunrise Electronics' } as never, actor);
    expect(result.id).toBe('s-1');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SUPPLIER_CREATED' }),
    );
  });

  it('rejects duplicate supplier name', async () => {
    prisma.supplier.findFirst.mockResolvedValue({ id: 'existing' });
    await expect(
      service.create({ name: 'Sunrise Electronics' } as never, actor),
    ).rejects.toThrow(ConflictException);
  });

  it('throws when updating a missing supplier', async () => {
    prisma.supplier.findUnique.mockResolvedValue(null);
    await expect(service.update('missing', { name: 'X' } as never, actor))
      .rejects.toThrow(NotFoundException);
  });

  it('detects duplicate name on update and rejects', async () => {
    prisma.supplier.findUnique.mockResolvedValue({ id: 's-1', name: 'Old Name' });
    prisma.supplier.findFirst.mockResolvedValue({ id: 's-99' }); // another supplier has the name
    await expect(
      service.update('s-1', { name: 'Existing Name' } as never, actor),
    ).rejects.toThrow(ConflictException);
  });

  it('archives a supplier and writes an audit log', async () => {
    prisma.supplier.findUnique.mockResolvedValue({ id: 's-2', name: 'TechCorp' });
    prisma.supplier.update.mockResolvedValue({ id: 's-2', isActive: false });
    const result = await service.archive('s-2', actor);
    expect(result.isActive).toBe(false);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SUPPLIER_ARCHIVED' }),
    );
  });
});
