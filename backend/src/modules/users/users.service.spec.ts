import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CreateUserDto } from './dto/create-user.dto';

const actor = {
  sub: 'actor-1',
  email: 'admin@eims.local',
} as never;

describe('UsersService', () => {
  let service: UsersService;
  // Broad mock container — individual delegates are jest.Mocks
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        create: jest.fn(),
      },
      role: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'role-1', name: 'CASHIER' },
          { id: 'role-2', name: 'MANAGER' },
        ]),
      },
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      userRole: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(1),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = moduleRef.get(UsersService);
  });

  it('rejects duplicate email on create', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'existing' });
    await expect(
      service.create(
        {
          email: 'A@EIMS.local',
          password: 'longpassword',
          firstName: 'A',
          lastName: 'B',
        } as CreateUserDto,
        actor,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects unknown role names on create', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      service.create(
        {
          email: 'new@eims.local',
          password: 'longpassword',
          firstName: 'A',
          lastName: 'B',
          roleNames: ['CASHIER', 'GHOST_ROLE'],
        } as CreateUserDto,
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates the user with hashed password and roles in one transaction', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(async (fn: unknown) => {
      // Simulated tx client
      const tx = {
        user: {
          create: jest.fn().mockResolvedValue({
            id: 'u-1',
            email: 'new@eims.local',
            firstName: 'A',
            lastName: 'B',
            phone: null,
            isActive: true,
            mustChangePassword: true,
            lastLoginAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            userRoles: [],
          }),
        },
        userRole: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
      };
      return typeof fn === 'function' ? await (fn as (t: unknown) => unknown)(tx) : fn;
    });

    const result = await service.create(
      {
        email: 'new@eims.local',
        password: 'longpassword',
        firstName: 'A',
        lastName: 'B',
        roleNames: ['CASHIER', 'MANAGER'],
      } as CreateUserDto,
      actor,
    );

    expect(result.id).toBe('u-1');
    expect(result.roles).toEqual(['CASHIER', 'MANAGER']);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'USER_CREATED' }),
    );
  });

  it('hashes the password with argon2 before storage', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    const createMock = jest.fn().mockResolvedValue({
      id: 'u-2',
      userRoles: [],
    });
    prisma.$transaction.mockImplementation(
      async (fn: (tx: unknown) => unknown) =>
        await fn({ user: { create: createMock }, userRole: { createMany: jest.fn() } }),
    );

    await service.create(
      {
        email: 'x@eims.local',
        password: 'superpassword',
        firstName: 'X',
        lastName: 'Y',
      } as CreateUserDto,
      actor,
    );

    const storedHash = createMock.mock.calls[0][0].data.passwordHash as string;
    expect(await argon2.verify(storedHash, 'superpassword')).toBe(true);
  });

  it('throws when the target user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
  });

  it('refuses self-deactivation', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'actor-1' });
    await expect(service.deactivate('actor-1', actor)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('deactivates and revokes refresh tokens together', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u-9', email: 't@eims.local' });
    prisma.$transaction.mockResolvedValue([]);

    const result = await service.deactivate('u-9', actor);

    expect(result).toEqual({ id: 'u-9', isActive: false });
    // Session revocation is issued alongside deactivation in the same batch
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'u-9', revokedAt: null }),
        data: expect.objectContaining({ revokedAt: expect.any(Date) }),
      }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'USER_DEACTIVATED' }),
    );
  });

  it('lists users with pagination meta', async () => {
    prisma.$transaction.mockResolvedValue([3, []]);
    const result = await service.findAll({ page: 1, limit: 20 } as PaginationDto);
    expect(result.meta).toMatchObject({ total: 3, totalPages: 1 });
  });

  it('prevents deactivating the last active ADMIN account (AUD-12)', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'last-admin',
      email: 'admin2@eims.local',
      userRoles: [{ role: { name: 'ADMIN' } }],
    });
    prisma.userRole.count.mockResolvedValue(0);

    await expect(service.deactivate('last-admin', actor)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('prevents stripping ADMIN role from the last active ADMIN account (AUD-12)', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'last-admin', email: 'admin2@eims.local' });
    prisma.role.findMany.mockResolvedValue([{ id: 'role-1', name: 'CASHIER' }]);
    prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
      const tx = {
        userRole: {
          findMany: jest.fn().mockResolvedValue([{ roleId: 'role-admin' }]),
          count: jest.fn().mockResolvedValue(0),
          deleteMany: jest.fn(),
          createMany: jest.fn(),
        },
        role: {
          findFirst: jest.fn().mockResolvedValue({ id: 'role-admin' }),
        },
        user: { findUnique: jest.fn() },
      };
      return fn(tx);
    });

    await expect(
      service.assignRoles('last-admin', ['CASHIER'], actor),
    ).rejects.toThrow(BadRequestException);
  });
});
