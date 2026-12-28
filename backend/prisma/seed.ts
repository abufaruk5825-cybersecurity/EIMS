/**
 * EIMS Database Seed Script (Development / Controlled Bootstrap)
 *
 * Safe defaults:
 *   1. System roles (12): additive-only permission seeding via
 *      `createMany({ skipDuplicates: true })` inside a transaction.
 *      Existing permission grants are never deleted unless
 *      SEED_SYNC_PERMISSIONS=true is explicitly set.
 *   2. Default settings: inserted only if missing (existing values and
 *      sequence counters are never overwritten).
 *   3. Initial ADMIN user: skipped in production (NODE_ENV=production) and
 *      skipped whenever INITIAL_ADMIN_EMAIL / INITIAL_ADMIN_PASSWORD are
 *      not provided. Never uses a hardcoded password and never logs passwords.
 *
 * Usage:
 *   npm run db:seed
 *
 * Never executes automatically against production data.
 */

import * as path from 'path';
import * as dotenv from 'dotenv';

// Load .env from the backend root directory
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client';
import {
  bootstrapInitialAdmin,
  seedSystemRoles,
} from '../src/modules/roles/seed-safety.util';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool, { schema: 'public', disposeExternalPool: true });
const prisma = new PrismaClient({ adapter });

// ── Default settings (unchanged; currency policy pending approval) ─────────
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
  seq_online_order:      { value: '0',    dataType: 'number' },
  onlineOrderPrefix:     { value: 'ONL',  dataType: 'string' },
  onlineStoreEnabled:    { value: 'false', dataType: 'boolean' },
  onlineReservationMinutes: { value: '30', dataType: 'number' },
  onlineBankTransferExpiryHours: { value: '24', dataType: 'number' },
  onlineDefaultDeliveryFee: { value: '0', dataType: 'number' },
  onlineCurrency:        { value: 'ETB',  dataType: 'string' },
};

async function main() {
  const syncPermissions = process.env.SEED_SYNC_PERMISSIONS === 'true';
  console.log(
    `🌱 EIMS seed starting (permission mode: ${syncPermissions ? 'FULL SYNC [explicit opt-in]' : 'PRESERVE EXISTING [safe default]'})...\n`,
  );

  // ── 1. System roles ───────────────────────────────────────────────────
  console.log('Seeding system roles...');
  const roleResult = await seedSystemRoles(prisma, { syncPermissions });
  console.log(
    `  ✓ ${roleResult.rolesProcessed} system roles processed (created: ${roleResult.rolesCreated}, preserved: ${roleResult.rolesPreserved}, synced: ${roleResult.rolesSynced})`,
  );

  // ── 2. Default settings (insert-if-missing only) ──────────────────────
  console.log('\nSeeding default settings...');
  let created = 0;
  for (const [key, { value, dataType }] of Object.entries(DEFAULT_SETTINGS)) {
    const existing = await prisma.setting.findUnique({ where: { key } });
    if (!existing) {
      await prisma.setting.create({ data: { key, value, dataType } });
      created++;
    }
  }
  console.log(
    `  ✓ ${created} settings created (${Object.keys(DEFAULT_SETTINGS).length - created} already existed)`,
  );

  // ── 3. Initial admin user (opt-in via env vars, non-production only) ──
  console.log('\nChecking initial admin user...');
  const adminResult = await bootstrapInitialAdmin(prisma, process.env);
  console.log(`  ${adminResult.created ? '✓' : 'ℹ'}  ${adminResult.reason}`);

  console.log('\n✅ Seed complete.\n');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
