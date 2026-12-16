import { Test } from '@nestjs/testing';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { RolesService } from './roles.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'actor-1', email: 'admin@eims.local' } as never;

describe('RolesService', () => {
  let service: RolesService;
  // Broad mock container — individual delegates are jest.Mocks
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      role: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      rolePermission: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = moduleRef.get(RolesService);
  });

  it('rejects duplicate role names', async () => {
    prisma.role.findUnique.mockResolvedValue({ id: 'r1', name: 'CASHIER' });
    await expect(
      service.create(
        { name: 'cashier', permissions: ['sales:create'] } as never,
        actor,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects unknown permission strings', async () => {
    prisma.role.findUnique.mockResolvedValue(null);
    await expect(
      service.create(
        { name: 'NEWROLE', permissions: ['not:a:permission'] } as never,
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates role and permissions in one transaction', async () => {
    prisma.role.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(
      async (fn: (tx: Record<string, Record<string, jest.Mock>>) => unknown) =>
        await fn({
          role: {
            create: jest.fn().mockResolvedValue({ id: 'r-new', name: 'NEWROLE' }),
          },
          rolePermission: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
        }),
    );

    const role = await service.create(
      { name: 'newrole', permissions: ['sales:create'] } as never,
      actor,
    );
    expect(role).toMatchObject({ id: 'r-new', name: 'NEWROLE' });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ROLE_CREATED' }),
    );
  });

  it('refuses to modify the ADMIN role', async () => {
    prisma.role.findUnique.mockResolvedValue({ id: 'r-admin', name: 'ADMIN' });
    await expect(
      service.update('r-admin', { permissions: ['sales:create'] } as never, actor),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses to delete system roles', async () => {
    prisma.role.findUnique.mockResolvedValue({
      id: 'r-sys',
      name: 'CASHIER',
      isSystem: true,
      _count: { userRoles: 0 },
    });
    await expect(service.remove('r-sys', actor)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuses to delete roles still assigned to users', async () => {
    prisma.role.findUnique.mockResolvedValue({
      id: 'r-used',
      name: 'CUSTOM',
      isSystem: false,
      _count: { userRoles: 2 },
    });
    await expect(service.remove('r-used', actor)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws on missing role', async () => {
    prisma.role.findUnique.mockResolvedValue(null);
    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
  });

  it('maps listed roles with sorted permission arrays', async () => {
    prisma.role.findMany.mockResolvedValue([
      {
        id: 'r1',
        name: 'CASHIER',
        description: null,
        isSystem: true,
        createdAt: new Date(),
        rolePermissions: [{ permission: 'sales:create' }, { permission: 'products:read' }],
      },
    ]);
    const roles = await service.findAll();
    expect(roles[0].permissions).toEqual(['products:read', 'sales:create']);
  });
});
