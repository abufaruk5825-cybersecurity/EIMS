/**
 * EIMS Development Seed Script
 *
 * Creates:
 *   1. All 12 system roles with their approved permission sets
 *   2. Default system settings (currency, prefixes, sequence counters)
 *   3. One initial ADMIN user (credentials printed to console — change immediately)
 *
 * Usage:
 *   npx ts-node --project tsconfig.json prisma/seed.ts
 *
 * Run ONCE after the first migration. Safe to re-run (idempotent).
 * Never run against production with real customer data.
 */

import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

// ── Permission catalog (matches role-catalog.ts) ──────────────────────────
const ROLE_PERMISSIONS: Record<string, string[]> = {
  ADMIN: [
    'users:read','users:create','users:edit','users:assign-roles',
    'products:read','products:read-cost','products:create','products:edit','products:archive',
    'price-lists:read','price-lists:edit',
    'customers:read','customers:create','customers:edit','customers:credit',
    'suppliers:read','suppliers:create','suppliers:edit',
    'inventory:read','inventory:adjust','inventory:approve','inventory:count','inventory:transfer','inventory:write-off',
    'purchasing:read','purchasing:create','purchasing:approve','purchasing:receive','purchasing:return',
    'sales:create','sales:read','sales:discount-override','sales:price-override','sales:void','sales:return',
    'wholesale:read','wholesale:create','wholesale:edit','wholesale:invoice','wholesale:pay','wholesale:credit','wholesale:credit-approve',
    'repair:read','repair:create','repair:edit','repair:diagnose','repair:parts','repair:status','repair:invoice','repair:pay','repair:close',
    'finance:read','finance:pay',
    'reports:read','reports:finance','reports:audit','reports:export',
    'settings:read','settings:edit',
    'branches:read','branches:create','branches:edit',
    'roles:read','roles:create','roles:edit','roles:delete',
  ],
  BUSINESS_OWNER: [
    'products:read','products:read-cost','customers:read','customers:credit',
    'suppliers:read','inventory:read','inventory:approve',
    'purchasing:read','purchasing:approve',
    'sales:read','sales:discount-override','sales:price-override',
    'wholesale:read','wholesale:credit','wholesale:credit-approve',
    'repair:read',
    'reports:read','reports:finance','reports:audit','reports:export',
  ],
  BRANCH_MANAGER: [
    'products:read','products:read-cost','products:edit','products:archive',
    'price-lists:read','price-lists:edit',
    'customers:read','customers:create','customers:edit','customers:credit',
    'suppliers:read',
    'inventory:read','inventory:adjust','inventory:approve','inventory:count','inventory:transfer','inventory:write-off',
    'purchasing:read','purchasing:approve','purchasing:receive','purchasing:return',
    'sales:create','sales:read','sales:discount-override','sales:price-override','sales:void','sales:return',
    'wholesale:read','wholesale:create','wholesale:edit','wholesale:invoice','wholesale:credit','wholesale:credit-approve',
    'repair:read','repair:create','repair:edit','repair:status','repair:invoice','repair:pay','repair:close',
    'reports:read','reports:finance','reports:export',
  ],
  INVENTORY_CONTROLLER: [
    'products:read','suppliers:read',
    'inventory:read','inventory:adjust','inventory:count','inventory:transfer',
    'purchasing:read','purchasing:receive','reports:read',
  ],
  PURCHASING_OFFICER: [
    'products:read','products:read-cost','products:create','products:edit',
    'price-lists:read','price-lists:edit',
    'suppliers:read','suppliers:create','suppliers:edit',
    'purchasing:read','purchasing:create','purchasing:receive','purchasing:return',
    'inventory:read','reports:read',
  ],
  CASHIER: [
    'products:read','customers:read','customers:create',
    'inventory:read','sales:create','sales:read',
  ],
  WHOLESALE_REP: [
    'products:read','customers:read','customers:create',
    'inventory:read',
    'wholesale:read','wholesale:create','wholesale:edit','wholesale:invoice','wholesale:pay',
    'sales:read','reports:read',
  ],
  TECHNICIAN: [
    'products:read','customers:read','inventory:read',
    'repair:read','repair:diagnose','repair:parts','repair:status',
  ],
  SERVICE_DESK: [
    'products:read','customers:read','customers:create',
    'inventory:read',
    'repair:read','repair:create','repair:edit','repair:status','repair:invoice','repair:pay','repair:close',
  ],
  ACCOUNTANT: [
    'products:read','products:read-cost','price-lists:read','price-lists:edit',
    'customers:read','customers:credit','suppliers:read','suppliers:edit',
    'inventory:read','purchasing:read','sales:read',
    'wholesale:read','wholesale:pay','wholesale:credit','wholesale:credit-approve',
    'repair:read',
    'reports:read','reports:finance','reports:export',
  ],
  AUDITOR: [
    'products:read','customers:read','suppliers:read','inventory:read',
    'purchasing:read','sales:read','wholesale:read','repair:read',
    'reports:read','reports:audit',
  ],
  REPORT_VIEWER: ['reports:read'],
};

// ── Default settings ──────────────────────────────────────────────────────
const DEFAULT_SETTINGS: Record<string, { value: string; dataType: string }> = {
  currency:              { value: 'USD',  dataType: 'string' },
  currencySymbol:        { value: '$',    dataType: 'string' },
  timezone:              { value: 'UTC',  dataType: 'string' },
  taxMode:               { value: 'EXCLUSIVE', dataType: 'string' },
  discountThreshold:     { value: '10',   dataType: 'number' },
  invoicePrefix:         { value: 'INV',  dataType: 'string' },
  receiptPrefix:         { value: 'RET',  dataType: 'string' },
  quotationPrefix:       { value: 'QUO',  dataType: 'string' },
  orderPrefix:           { value: 'ORD',  dataType: 'string' },
  repairPrefix:          { value: 'RPR',  dataType: 'string' },
  repairInvoicePrefix:   { value: 'RPI',  dataType: 'string' },
  poPrefix:              { value: 'PO',   dataType: 'string' },
  maxFailedLogins:       { value: '5',    dataType: 'number' },
  lockoutMinutes:        { value: '15',   dataType: 'number' },
  seq_retail_receipt:    { value: '0',    dataType: 'number' },
  seq_wholesale_quote:   { value: '0',    dataType: 'number' },
  seq_wholesale_order:   { value: '0',    dataType: 'number' },
  seq_wholesale_inv:     { value: '0',    dataType: 'number' },
  seq_repair_job:        { value: '0',    dataType: 'number' },
  seq_repair_inv:        { value: '0',    dataType: 'number' },
  seq_purchase_order:    { value: '0',    dataType: 'number' },
};

async function main() {
  console.log('🌱 EIMS seed starting...\n');

  // ── 1. System roles ───────────────────────────────────────────────────
  console.log('Creating system roles...');
  for (const [name, permissions] of Object.entries(ROLE_PERMISSIONS)) {
    const role = await prisma.role.upsert({
      where: { name },
      create: { name, description: `System role: ${name}`, isSystem: true },
      update: { description: `System role: ${name}`, isSystem: true },
    });

    // Replace permission set (delete + re-create for idempotency)
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    if (permissions.length > 0) {
      await prisma.rolePermission.createMany({
        data: permissions.map((p) => ({ roleId: role.id, permission: p })),
      });
    }
    console.log(`  ✓ ${name} (${permissions.length} permissions)`);
  }

  // ── 2. Default settings ───────────────────────────────────────────────
  console.log('\nSeeding default settings...');
  let created = 0;
  for (const [key, { value, dataType }] of Object.entries(DEFAULT_SETTINGS)) {
    const existing = await prisma.setting.findUnique({ where: { key } });
    if (!existing) {
      await prisma.setting.create({ data: { key, value, dataType } });
      created++;
    }
  }
  console.log(`  ✓ ${created} settings created (${Object.keys(DEFAULT_SETTINGS).length - created} already existed)`);

  // ── 3. Initial admin user ─────────────────────────────────────────────
  console.log('\nCreating initial admin user...');
  const adminEmail = 'admin@eims.local';
  const tempPassword = 'Admin@EIMS2026!';

  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (existingAdmin) {
    console.log(`  ℹ  Admin user already exists (${adminEmail}) — skipping`);
  } else {
    const passwordHash = await argon2.hash(tempPassword);
    const adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        firstName: 'System',
        lastName: 'Administrator',
        isActive: true,
        mustChangePassword: true,   // force password change on first login
      },
    });

    // Assign ADMIN role
    const adminRole = await prisma.role.findUnique({ where: { name: 'ADMIN' } });
    if (adminRole) {
      await prisma.userRole.create({
        data: { userId: adminUser.id, roleId: adminRole.id },
      });
    }

    console.log('');
    console.log('  ╔══════════════════════════════════════════════════╗');
    console.log('  ║           INITIAL ADMIN CREDENTIALS              ║');
    console.log('  ║  Email:    admin@eims.local                      ║');
    console.log(`  ║  Password: ${tempPassword}                ║`);
    console.log('  ║                                                  ║');
    console.log('  ║  ⚠  mustChangePassword = true                   ║');
    console.log('  ║     Change this password immediately after       ║');
    console.log('  ║     your first login.                            ║');
    console.log('  ║                                                  ║');
    console.log('  ║  NEVER use this account in production.           ║');
    console.log('  ╚══════════════════════════════════════════════════╝');
    console.log('');
  }

  console.log('\n✅ Seed complete.\n');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
