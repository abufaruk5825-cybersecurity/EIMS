/**
 * EIMS M9 — Safe Playwright Test-Account Bootstrap (Disposable *_test DB ONLY)
 *
 * Strictly guarded by assertSafeTestDatabaseUrl() AND live SELECT current_database().
 * NEVER run against eims_dev or production.
 *
 * Usage (Windows PowerShell 5.1, with session DATABASE_URL targeting eims_acceptance_test):
 *   $env:E2E_ADMIN_EMAIL="e2e-admin@test.local"
 *   $env:E2E_ADMIN_PASSWORD="<strong-test-only-password>"
 *   $env:E2E_CASHIER_EMAIL="e2e-cashier@test.local"      # optional
 *   $env:E2E_CASHIER_PASSWORD="<strong-test-only-password>" # optional
 *   npx ts-node test/helpers/seed-e2e-users.ts
 */
import * as argon2 from 'argon2';
import { resolveRolePermissions } from '../../src/modules/roles/seed-safety.util';
import { assertSafeTestDatabaseUrl, createTestPrismaClient } from './test-db';

async function main() {
  const dbUrl = process.env.DATABASE_URL ?? '';
  const expectedDb = assertSafeTestDatabaseUrl(dbUrl);

  const adminEmail = (process.env.E2E_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? '';
  if (!adminEmail || adminPassword.length < 12) {
    throw new Error(
      'ABORT: Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD (>= 12 chars) in the environment.',
    );
  }

  const cashierEmail = (process.env.E2E_CASHIER_EMAIL ?? '').trim().toLowerCase();
  const cashierPassword = process.env.E2E_CASHIER_PASSWORD ?? '';
  if (cashierEmail && cashierPassword.length < 12) {
    throw new Error('ABORT: E2E_CASHIER_PASSWORD must be >= 12 chars when E2E_CASHIER_EMAIL is set.');
  }

  const prisma = createTestPrismaClient(dbUrl);
  try {
    await prisma.$connect();
    const id = await prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
    const actualDb = (id[0]?.db ?? '').trim();
    if (!actualDb || actualDb.toLowerCase() !== expectedDb.toLowerCase() || !actualDb.toLowerCase().endsWith('_test')) {
      throw new Error(`ABORT: Connected database "${actualDb}" does not match disposable "${expectedDb}".`);
    }

    // Ensure ADMIN and CASHIER roles exist with approved explicit permissions (never literal '*')
    for (const roleName of ['ADMIN', 'CASHIER'] as const) {
      const role = await prisma.role.upsert({
        where: { name: roleName },
        update: {},
        create: { name: roleName, description: `${roleName} (M9 E2E test role)`, isSystem: true },
      });
      const perms = resolveRolePermissions(roleName);
      if (roleName === 'ADMIN') {
        // Remove stale literal '*' row left by an earlier buggy E2E seed on disposable *_test DB only
        await prisma.rolePermission.deleteMany({
          where: { roleId: role.id, permission: '*' },
        });
      }
      if (perms.length > 0) {
        await prisma.rolePermission.createMany({
          data: perms.map((permission) => ({ roleId: role.id, permission })),
          skipDuplicates: true,
        });
      }
    }

    // Ensure one branch & default warehouse exist for operational tests
    let branch = await prisma.branch.findFirst({ where: { name: 'E2E TEST BRANCH' } });
    if (!branch) {
      branch = await prisma.branch.create({ data: { name: 'E2E TEST BRANCH' } });
    }
    const existingWh = await prisma.warehouse.findFirst({ where: { branchId: branch.id, isDefault: true } });
    if (!existingWh) {
      await prisma.warehouse.create({ data: { branchId: branch.id, name: 'E2E MAIN WH', isDefault: true } });
    }

    // Ensure sequence counters exist (do not overwrite existing values)
    const seqKeys = [
      'seq_retail_receipt',
      'seq_wholesale_quote',
      'seq_wholesale_order',
      'seq_wholesale_inv',
      'seq_repair_job',
      'seq_repair_inv',
      'seq_purchase_order',
      'seq_online_order',
    ];
    await prisma.setting.createMany({
      data: seqKeys.map((key) => ({ key, value: '0', dataType: 'number' })),
      skipDuplicates: true,
    });

    const upsertTestUser = async (email: string, password: string, firstName: string, roleName: 'ADMIN' | 'CASHIER') => {
      const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
      const user = await prisma.user.upsert({
        where: { email },
        update: { passwordHash, isActive: true, mustChangePassword: false },
        create: { email, passwordHash, firstName, lastName: 'E2E', isActive: true, mustChangePassword: false },
      });
      const role = await prisma.role.findUniqueOrThrow({ where: { name: roleName } });
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId: role.id } },
        update: {},
        create: { userId: user.id, roleId: role.id },
      });
      if (roleName === 'CASHIER') {
        const assignment = await prisma.userBranchAssignment.findFirst({
          where: { userId: user.id, branchId: branch!.id },
        });
        if (!assignment) {
          await prisma.userBranchAssignment.create({ data: { userId: user.id, branchId: branch!.id } });
        }
      }
    };

    await upsertTestUser(adminEmail, adminPassword, 'Admin', 'ADMIN');
    if (cashierEmail) {
      await upsertTestUser(cashierEmail, cashierPassword, 'Cashier', 'CASHIER');
    }

    console.log(`M9_E2E_USERS_READY:db=${actualDb}:admin=1:cashier=${cashierEmail ? 1 : 0}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
