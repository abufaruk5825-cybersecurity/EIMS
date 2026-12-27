import * as argon2 from 'argon2';
import { PrismaClient } from '../../generated/prisma/client';
import { ALL_PERMISSIONS, ROLE_CATALOG } from './role-catalog';

/**
 * Resolves explicit permission strings for a system role from ROLE_CATALOG.
 * Expands ADMIN's wildcard '*' to ALL_PERMISSIONS so DB rows stay explicit
 * without unexpectedly granting future permissions not in the catalog.
 */
export function resolveRolePermissions(roleName: string): string[] {
  const configured = ROLE_CATALOG[roleName] ?? [];
  if (configured.includes('*')) {
    return [...ALL_PERMISSIONS];
  }
  return [...new Set(configured)];
}

export interface SeedRolesOptions {
  syncPermissions?: boolean;
}

export interface SeedRolesResult {
  mode: 'preserve-existing' | 'sync';
  rolesProcessed: number;
  rolesCreated: number;
  rolesPreserved: number;
  rolesSynced: number;
}

/**
 * Seeds system roles safely:
 * - Default mode (`syncPermissions = false`):
 *   - Brand-new system roles are created with their ROLE_CATALOG baseline permissions.
 *   - Existing system roles are left completely untouched (NO inserts, NO deletes)
 *     so custom grants AND intentional administrator permission revocations are
 *     NEVER overwritten or silently restored.
 * - Explicit opt-in sync mode (`SEED_SYNC_PERMISSIONS=true`):
 *   - Atomically replaces permissions with ROLE_CATALOG inside a transaction.
 */
export async function seedSystemRoles(
  client: PrismaClient,
  options: SeedRolesOptions = {},
): Promise<SeedRolesResult> {
  const syncPermissions = options.syncPermissions === true;
  const roleNames = Object.keys(ROLE_CATALOG);
  let rolesCreated = 0;
  let rolesPreserved = 0;
  let rolesSynced = 0;

  for (const name of roleNames) {
    const permissions = resolveRolePermissions(name);
    await client.$transaction(async (tx) => {
      const existing = await tx.role.findUnique({ where: { name } });

      if (!existing) {
        const role = await tx.role.create({
          data: { name, description: `System role: ${name}`, isSystem: true },
        });
        if (permissions.length > 0) {
          await tx.rolePermission.createMany({
            data: permissions.map((p) => ({ roleId: role.id, permission: p })),
            skipDuplicates: true,
          });
        }
        rolesCreated++;
        return;
      }

      if (syncPermissions) {
        // Explicit opt-in full sync (SEED_SYNC_PERMISSIONS=true) — atomic inside transaction
        await tx.role.update({
          where: { id: existing.id },
          data: { description: `System role: ${name}`, isSystem: true },
        });
        await tx.rolePermission.deleteMany({ where: { roleId: existing.id } });
        if (permissions.length > 0) {
          await tx.rolePermission.createMany({
            data: permissions.map((p) => ({ roleId: existing.id, permission: p })),
            skipDuplicates: true,
          });
        }
        rolesSynced++;
      } else {
        // Preserve existing system role grants AND intentional revocations
        rolesPreserved++;
      }
    });
  }

  return {
    mode: syncPermissions ? 'sync' : 'preserve-existing',
    rolesProcessed: roleNames.length,
    rolesCreated,
    rolesPreserved,
    rolesSynced,
  };
}

export interface BootstrapAdminResult {
  created: boolean;
  reason: string;
}

export async function bootstrapInitialAdmin(
  client: PrismaClient,
  env: NodeJS.ProcessEnv = process.env,
): Promise<BootstrapAdminResult> {
  if (env.NODE_ENV === 'production') {
    return {
      created: false,
      reason: 'Skipped because NODE_ENV=production. Provision production admins outside seed.ts.',
    };
  }

  const adminEmail = env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const initialPassword = env.INITIAL_ADMIN_PASSWORD;

  if (!adminEmail || !initialPassword) {
    return {
      created: false,
      reason:
        'Skipped because INITIAL_ADMIN_EMAIL and/or INITIAL_ADMIN_PASSWORD are not set in environment.',
    };
  }

  if (initialPassword.trim().length < 12) {
    throw new Error('INITIAL_ADMIN_PASSWORD must be at least 12 characters long.');
  }

  const existingAdmin = await client.user.findUnique({ where: { email: adminEmail } });
  if (existingAdmin) {
    return {
      created: false,
      reason: `Admin account already exists (${adminEmail}) — preserved without changes.`,
    };
  }

  const passwordHash = await argon2.hash(initialPassword);

  await client.$transaction(async (tx) => {
    const adminUser = await tx.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        firstName: 'System',
        lastName: 'Administrator',
        isActive: true,
        mustChangePassword: true,
      },
    });

    const adminRole = await tx.role.findUnique({ where: { name: 'ADMIN' } });
    if (adminRole) {
      await tx.userRole.create({
        data: { userId: adminUser.id, roleId: adminRole.id },
      });
    }
  });

  // Security: never print or log the password
  return {
    created: true,
    reason: `Created initial admin account (${adminEmail}) with mustChangePassword=true.`,
  };
}
