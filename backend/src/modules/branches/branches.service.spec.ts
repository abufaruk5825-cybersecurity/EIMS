/**
 * Phase 8 — Areas 1, 7: Branches and warehouses service tests.
 */
import { Test } from '@nestjs/testing';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { BranchesService } from './branches.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'admin-1', email: 'admin@eims.local' } as never;

describe('BranchesService', () => {
  let service: BranchesService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      branch: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
      },
      warehouse: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        BranchesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = moduleRef.get(BranchesService);
  });

  it('creates a branch and writes an audit log', async () => {
    prisma.branch.create.mockResolvedValue({ id: 'b-1', name: 'Main Branch' });
    const result = await service.createBranch({ name: 'Main Branch' }, actor);
    expect(result.id).toBe('b-1');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BRANCH_CREATED' }),
    );
  });

  it('throws when updating a non-existent branch', async () => {
    prisma.branch.findUnique.mockResolvedValue(null);
    await expect(service.updateBranch('missing', { name: 'X' }, actor)).rejects.toThrow(NotFoundException);
  });

  it('refuses to create a warehouse for a non-existent branch', async () => {
    prisma.branch.findUnique.mockResolvedValue(null);
    await expect(
      service.createWarehouse({ branchId: 'missing', name: 'WH' }, actor),
    ).rejects.toThrow(BadRequestException);
  });

  it('clears other default flags when creating a default warehouse', async () => {
    prisma.branch.findUnique.mockResolvedValue({ id: 'b-1' });
    prisma.$transaction.mockImplementation(
      async (fn: (tx: unknown) => unknown) =>
        await fn({
          warehouse: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            create: jest.fn().mockResolvedValue({ id: 'wh-new', name: 'Main WH', isDefault: true }),
          },
        }),
    );

    const result = await service.createWarehouse(
      { branchId: 'b-1', name: 'Main WH', isDefault: true },
      actor,
    );
    expect(result.isDefault).toBe(true);
  });

  it('refuses to archive the default warehouse', async () => {
    prisma.warehouse.findUnique.mockResolvedValue({
      id: 'wh-1', name: 'Main WH', isDefault: true,
    });
    await expect(service.archiveWarehouse('wh-1', actor)).rejects.toThrow(BadRequestException);
  });

  it('allows archiving a non-default warehouse', async () => {
    prisma.warehouse.findUnique.mockResolvedValue({
      id: 'wh-2', name: 'Secondary WH', isDefault: false,
    });
    prisma.warehouse.update.mockResolvedValue({ id: 'wh-2', isActive: false });

    const result = await service.archiveWarehouse('wh-2', actor);
    expect(result.isActive).toBe(false);
  });

  it('scopes branch and warehouse reads for non-global users', async () => {
    const branchUser = {
      sub: 'u-bm',
      email: 'bm@eims.local',
      isGlobalScope: false,
      assignedBranchIds: ['b-1'],
    } as never;

    await service.findAllBranches(false, branchUser);
    expect(prisma.branch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['b-1'] } }),
      }),
    );

    await expect(service.findAllWarehouses('b-2', branchUser)).rejects.toThrow(
      ForbiddenException,
    );

    const noBranchUser = {
      sub: 'u-none',
      email: 'none@eims.local',
      isGlobalScope: false,
      assignedBranchIds: [],
    } as never;
    expect(await service.findAllBranches(false, noBranchUser)).toEqual([]);
    expect(await service.findAllWarehouses(undefined, noBranchUser)).toEqual([]);

    // AUD-10: findOneBranch blocks unassigned branch access without leaking existence
    await expect(service.findOneBranch('b-2', branchUser)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.branch.findUnique).not.toHaveBeenCalled();

    prisma.branch.findUnique.mockResolvedValueOnce({ id: 'b-1', name: 'Main Branch', warehouses: [] });
    expect((await service.findOneBranch('b-1', branchUser)).id).toBe('b-1');

    const globalUser = {
      sub: 'u-global',
      email: 'owner@eims.local',
      isGlobalScope: true,
      assignedBranchIds: [],
    } as never;
    prisma.branch.findUnique.mockResolvedValueOnce({ id: 'b-2', name: 'Other Branch', warehouses: [] });
    expect((await service.findOneBranch('b-2', globalUser)).id).toBe('b-2');
  });
});
