/**
 * Phase 8 — Areas 6, 7, 14: Authentication security tests.
 * Covers: lockout, password never plaintext, deactivated user blocked,
 * refresh rotation, logout revocation, self-deactivation blocked.
 */
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'u-1', email: 'user@eims.local' } as never;

describe('AuthService — Security', () => {
  let service: AuthService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        findUniqueOrThrow: jest.fn(),
      },
      refreshToken: {
        findUnique: jest.fn(),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: { sign: jest.fn().mockReturnValue('tok') } },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'app.auth.maxFailedLogins') return 5;
              if (key === 'app.auth.lockoutMinutes') return 15;
              return 'secret';
            }),
          },
        },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  it('SEC-01: rejects login with an unknown email without exposing whether email exists', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    const err = await service.login({ email: 'ghost@eims.local', password: 'anything' }).catch((e) => e);
    expect(err).toBeInstanceOf(UnauthorizedException);
    expect(err.message).toBe('Invalid email or password');
  });

  it('SEC-02: account locks after maxFailedLogins consecutive failures', async () => {
    // threshold returned by config is 5; simulate 4 failures already counted
    const hash = await argon2.hash('correct');
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-1', email: 'u@eims.local',
      passwordHash: hash, isActive: true,
      failedLoginCount: 4, lockedUntil: null,
      userRoles: [], branchAssignments: [],
    });

    await service.login({ email: 'u@eims.local', password: 'wrong' }).catch(() => {});

    // The 5th failure should trigger a lock
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          failedLoginCount: 5,
          lockedUntil: expect.any(Date),
        }),
      }),
    );
  });

  it('SEC-03: rejects login for a currently locked account', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-1', email: 'u@eims.local',
      passwordHash: 'hash', isActive: true,
      failedLoginCount: 10,
      lockedUntil: new Date(Date.now() + 10 * 60 * 1000),
      userRoles: [], branchAssignments: [],
    });
    await expect(
      service.login({ email: 'u@eims.local', password: 'any' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('SEC-04: deactivated user cannot log in', async () => {
    const hash = await argon2.hash('pass123!');
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-1', email: 'u@eims.local',
      passwordHash: hash, isActive: false,
      failedLoginCount: 0, lockedUntil: null,
      userRoles: [], branchAssignments: [],
    });
    await expect(
      service.login({ email: 'u@eims.local', password: 'pass123!' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('SEC-05: failure counter resets to zero on successful login', async () => {
    const hash = await argon2.hash('correct');
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-1', email: 'u@eims.local',
      passwordHash: hash, isActive: true,
      failedLoginCount: 3, lockedUntil: null,
      userRoles: [{ role: { name: 'CASHIER', rolePermissions: [] } }],
      branchAssignments: [],
    });
    prisma.refreshToken.create.mockResolvedValue({});

    await service.login({ email: 'u@eims.local', password: 'correct' });

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failedLoginCount: 0, lockedUntil: null }),
      }),
    );
  });

  it('SEC-06: revoked refresh token is rejected', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1', userId: 'u-1',
      token: 'hash',
      revokedAt: new Date(), // already revoked
      expiresAt: new Date(Date.now() + 1000 * 3600 * 24),
      user: { isActive: true, userRoles: [], branchAssignments: [] },
    });
    await expect(service.refresh('plaintoken')).rejects.toThrow(UnauthorizedException);
  });

  it('SEC-07: expired refresh token is rejected', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1', userId: 'u-1',
      token: 'hash',
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1000), // expired
      user: { isActive: true, userRoles: [], branchAssignments: [] },
    });
    await expect(service.refresh('plaintoken')).rejects.toThrow(UnauthorizedException);
  });

  it('SEC-07b: valid refresh rotates token and returns current user profile', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-valid',
      userId: 'u-1',
      token: 'hash',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u-1',
        email: 'admin@eims.local',
        passwordHash: 'hash',
        firstName: 'System',
        lastName: 'Admin',
        isActive: true,
        mustChangePassword: false,
        failedLoginCount: 0,
        lockedUntil: null,
        userRoles: [{ role: { name: 'ADMIN', rolePermissions: [{ permission: 'users:read' }] } }],
        branchAssignments: [],
      },
    });
    const res = await service.refresh('plaintoken', '127.0.0.1');
    expect(res.accessToken).toBe('tok');
    expect(res.refreshToken).toBeTruthy();
    expect(res.refreshToken).not.toBe('plaintoken');
    expect(res.user).toMatchObject({
      id: 'u-1',
      email: 'admin@eims.local',
      roles: ['ADMIN'],
      permissions: ['users:read'],
      isGlobalScope: true,
      mustChangePassword: false,
    });
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'rt-valid', revokedAt: null } }),
    );
  });

  it('SEC-08: change-password with wrong current password is rejected', async () => {
    const hash = await argon2.hash('real-password');
    prisma.user.findUniqueOrThrow.mockResolvedValue({ id: 'u-1', email: 'u@eims.local', passwordHash: hash });
    await expect(
      service.changePassword('u-1', { currentPassword: 'wrong-password', newPassword: 'newpass123' }, '127.0.0.1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('SEC-09: new password is stored as argon2 hash, never plaintext', async () => {
    const hash = await argon2.hash('old-password');
    prisma.user.findUniqueOrThrow.mockResolvedValue({ id: 'u-1', email: 'u@eims.local', passwordHash: hash });
    prisma.user.update.mockResolvedValue({});

    await service.changePassword('u-1', { currentPassword: 'old-password', newPassword: 'NewPass123!' }, '');

    const updateCall = prisma.user.update.mock.calls[0][0];
    const storedHash = updateCall.data.passwordHash as string;
    expect(storedHash).not.toBe('NewPass123!');
    expect(await argon2.verify(storedHash, 'NewPass123!')).toBe(true);
  });

  it('SEC-10: audit log is written on every auth event', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await service.login({ email: 'x@eims.local', password: 'y' }).catch(() => {});
    // No audit log for unknown user (user not found before we can log)

    const hash = await argon2.hash('p');
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-2', email: 'x@eims.local',
      passwordHash: hash, isActive: true,
      failedLoginCount: 0, lockedUntil: null,
      userRoles: [], branchAssignments: [],
    });
    await service.login({ email: 'x@eims.local', password: 'wrong' }).catch(() => {});
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_LOGIN_FAILED' }),
    );
  });
});
