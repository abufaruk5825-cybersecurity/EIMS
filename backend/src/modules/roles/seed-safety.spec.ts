import { ALL_PERMISSIONS, ROLE_CATALOG } from './role-catalog';
import {
  bootstrapInitialAdmin,
  resolveRolePermissions,
  seedSystemRoles,
} from './seed-safety.util';

describe('seed.ts safety guarantees', () => {
  it('expands ADMIN wildcard to explicit ALL_PERMISSIONS (no literal "*" stored in DB)', () => {
    const adminPerms = resolveRolePermissions('ADMIN');
    expect(adminPerms).not.toContain('*');
    expect(adminPerms.sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it('seedSystemRoles preserves existing system roles untouched (never restores revoked permissions)', async () => {
    const findUnique = jest.fn().mockResolvedValue({ id: 'role-existing' });
    const create = jest.fn();
    const update = jest.fn();
    const deleteMany = jest.fn();
    const createMany = jest.fn();
    const tx = {
      role: { findUnique, create, update },
      rolePermission: { deleteMany, createMany },
    };
    const client = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    const result = await seedSystemRoles(client as never);
    expect(result.mode).toBe('preserve-existing');
    expect(result.rolesProcessed).toBe(Object.keys(ROLE_CATALOG).length);
    expect(result.rolesCreated).toBe(0);
    expect(result.rolesPreserved).toBe(Object.keys(ROLE_CATALOG).length);
    expect(deleteMany).not.toHaveBeenCalled();
    expect(createMany).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('seedSystemRoles creates baseline permissions only for brand-new system roles', async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    const create = jest.fn().mockResolvedValue({ id: 'role-new' });
    const deleteMany = jest.fn();
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      role: { findUnique, create, update: jest.fn() },
      rolePermission: { deleteMany, createMany },
    };
    const client = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    const result = await seedSystemRoles(client as never);
    expect(result.mode).toBe('preserve-existing');
    expect(result.rolesCreated).toBe(Object.keys(ROLE_CATALOG).length);
    expect(result.rolesPreserved).toBe(0);
    expect(deleteMany).not.toHaveBeenCalled();
    expect(createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
  });

  it('seedSystemRoles executes deleteMany + createMany atomically only when syncPermissions=true', async () => {
    const findUnique = jest.fn().mockResolvedValue({ id: 'role-1' });
    const update = jest.fn().mockResolvedValue({ id: 'role-1' });
    const deleteMany = jest.fn().mockResolvedValue({ count: 1 });
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      role: { findUnique, create: jest.fn(), update },
      rolePermission: { deleteMany, createMany },
    };
    const client = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    const result = await seedSystemRoles(client as never, { syncPermissions: true });
    expect(result.mode).toBe('sync');
    expect(result.rolesSynced).toBe(Object.keys(ROLE_CATALOG).length);
    expect(deleteMany).toHaveBeenCalledTimes(Object.keys(ROLE_CATALOG).length);
    expect(createMany).toHaveBeenCalledTimes(Object.keys(ROLE_CATALOG).length);
  });

  it('bootstrapInitialAdmin skips in production', async () => {
    const findUnique = jest.fn();
    const res = await bootstrapInitialAdmin(
      { user: { findUnique } } as never,
      {
        NODE_ENV: 'production',
        INITIAL_ADMIN_EMAIL: 'prod@example.com',
        INITIAL_ADMIN_PASSWORD: 'StrongPassword!123',
      },
    );
    expect(res.created).toBe(false);
    expect(res.reason).toContain('NODE_ENV=production');
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('bootstrapInitialAdmin skips when credentials are absent (no hardcoded default)', async () => {
    const findUnique = jest.fn();
    const res = await bootstrapInitialAdmin(
      { user: { findUnique } } as never,
      { NODE_ENV: 'development' },
    );
    expect(res.created).toBe(false);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('bootstrapInitialAdmin preserves existing admin account without modification', async () => {
    const create = jest.fn();
    const res = await bootstrapInitialAdmin(
      { user: { findUnique: jest.fn().mockResolvedValue({ id: 'u-1' }), create } } as never,
      {
        NODE_ENV: 'development',
        INITIAL_ADMIN_EMAIL: 'admin@eims.local',
        INITIAL_ADMIN_PASSWORD: 'StrongPassword!123',
      },
    );
    expect(res.created).toBe(false);
    expect(res.reason).toContain('preserved');
    expect(create).not.toHaveBeenCalled();
  });

  it('bootstrapInitialAdmin rejects weak passwords without leaking them in the error', async () => {
    const weak = 'short123';
    await expect(
      bootstrapInitialAdmin(
        { user: { findUnique: jest.fn() } } as never,
        {
          NODE_ENV: 'development',
          INITIAL_ADMIN_EMAIL: 'admin@eims.local',
          INITIAL_ADMIN_PASSWORD: weak,
        },
      ),
    ).rejects.toThrow('at least 12 characters');
  });

  it('bootstrapInitialAdmin creates new admin with Argon2 hash, mustChangePassword=true, and never returns password', async () => {
    const secret = 'VeryStrong#Bootstrap2026!';
    const userCreate = jest.fn().mockResolvedValue({ id: 'u-new' });
    const roleFindUnique = jest.fn().mockResolvedValue({ id: 'r-admin' });
    const userRoleCreate = jest.fn().mockResolvedValue({});
    const tx = {
      user: { create: userCreate },
      role: { findUnique: roleFindUnique },
      userRole: { create: userRoleCreate },
    };
    const client = {
      user: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    const res = await bootstrapInitialAdmin(client as never, {
      NODE_ENV: 'development',
      INITIAL_ADMIN_EMAIL: 'Admin@Example.com',
      INITIAL_ADMIN_PASSWORD: secret,
    });
    expect(res.created).toBe(true);
    expect(res.reason).not.toContain(secret);
    const saved = userCreate.mock.calls[0][0].data;
    expect(saved.email).toBe('admin@example.com');
    expect(saved.mustChangePassword).toBe(true);
    expect(saved.passwordHash).toContain('$argon2');
    expect(saved.passwordHash).not.toBe(secret);
    expect(userRoleCreate).toHaveBeenCalledWith({
      data: { userId: 'u-new', roleId: 'r-admin' },
    });
  });
});
