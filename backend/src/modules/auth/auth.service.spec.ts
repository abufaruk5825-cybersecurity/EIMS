import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException, ForbiddenException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { LoginDto } from './dto/login.dto';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    refreshToken: {
      findUnique: jest.Mock;
      update: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
    };
  };
  let jwt: { sign: jest.Mock };
  let audit: { log: jest.Mock };
  let config: { get: jest.Mock };

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn() },
      refreshToken: {
        findUnique: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
    };
    jwt = { sign: jest.fn().mockReturnValue('signed-token') };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    config = {
      get: jest.fn((key: string, def?: unknown) => def ?? 'test-secret'),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: config },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  const buildUser = (overrides: Record<string, unknown> = {}) => ({
    id: 'user-1',
    email: 'admin@eims.local',
    passwordHash: '',
    firstName: 'Admin',
    lastName: 'User',
    isActive: true,
    failedLoginCount: 0,
    lockedUntil: null,
    userRoles: [
      {
        role: {
          name: 'ADMIN',
          rolePermissions: [{ permission: 'users:read' }],
        },
      },
    ],
    branchAssignments: [{ branchId: 'branch-1' }],
    ...overrides,
  });

  it('rejects login when the user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      service.login({ email: 'nope@eims.local', password: 'whatever' } as LoginDto),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects login with a locked account', async () => {
    prisma.user.findUnique.mockResolvedValue(
      buildUser({ lockedUntil: new Date(Date.now() + 60_000) }),
    );
    await expect(
      service.login({ email: 'admin@eims.local', password: 'x'.repeat(8) }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('increments failure count on wrong password', async () => {
    const hash = await argon2.hash('correct-password');
    prisma.user.findUnique.mockResolvedValue(buildUser({ passwordHash: hash }));
    prisma.user.update.mockResolvedValue({});

    await expect(
      service.login({ email: 'admin@eims.local', password: 'wrong-password' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: expect.objectContaining({ failedLoginCount: 1 }),
      }),
    );
  });

  it('returns tokens and permissions on successful login', async () => {
    const hash = await argon2.hash('correct-password');
    prisma.user.findUnique.mockResolvedValue(buildUser({ passwordHash: hash }));
    prisma.user.update.mockResolvedValue({});
    prisma.refreshToken.create.mockResolvedValue({});

    const result = await service.login({
      email: 'admin@eims.local',
      password: 'correct-password',
    });

    expect(result.accessToken).toBe('signed-token');
    expect(result.user.permissions).toContain('users:read');
    expect(result.user.roles).toContain('ADMIN');
    expect(result.user.isGlobalScope).toBe(true);
    expect(result.user.mustChangePassword).toBe(false);
  });

  it('returns mustChangePassword=true when user must change password on first login', async () => {
    const hash = await argon2.hash('temp-password');
    prisma.user.findUnique.mockResolvedValue(
      buildUser({ passwordHash: hash, mustChangePassword: true }),
    );
    prisma.user.update.mockResolvedValue({});
    prisma.refreshToken.create.mockResolvedValue({});

    const result = await service.login({
      email: 'admin@eims.local',
      password: 'temp-password',
    });

    expect(result.user.mustChangePassword).toBe(true);
  });
});
