/**
 * EIMS M9 — Read-Only Direct PostgreSQL Workflow Verification (eims_acceptance_test ONLY)
 *
 * Verifies real persisted database rows created by Playwright browser workflows:
 *   - Strictly guarded by assertSafeTestDatabaseUrl() + live SELECT current_database().
 *   - Purely READ-ONLY (SELECT queries only; zero writes, zero DDL, zero secrets printed).
 */
import { assertSafeTestDatabaseUrl, createTestPrismaClient } from './test-db';

async function main() {
  const dbUrl = process.env.DATABASE_URL ?? '';
  const expectedDb = assertSafeTestDatabaseUrl(dbUrl);

  const prisma = createTestPrismaClient(dbUrl);
  try {
    await prisma.$connect();
    const id = await prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
    const actualDb = (id[0]?.db ?? '').trim();
    if (!actualDb || actualDb.toLowerCase() !== expectedDb.toLowerCase() || !actualDb.toLowerCase().endsWith('_test')) {
      throw new Error(`ABORT: Connected database "${actualDb}" does not match disposable "${expectedDb}".`);
    }

    const [
      salesCompleted,
      salePayments,
      ordersFulfilled,
      wholesalePaid,
      repairCollected,
      repairPaid,
      posReceived,
      supplierInvPaid,
      supplierRetApproved,
      movementsPos,
      movementsWhl,
      movementsRpr,
      movementsPo,
      movementsRet,
    ] = await Promise.all([
      prisma.sale.count({ where: { status: 'COMPLETED' } }),
      prisma.salePayment.count(),
      prisma.salesOrder.count({ where: { status: 'FULFILLED' } }),
      prisma.wholesaleInvoice.count({ where: { status: 'PAID' } }),
      prisma.repairJob.count({ where: { status: 'COLLECTED' } }),
      prisma.repairInvoice.count({ where: { status: 'PAID' } }),
      prisma.purchaseOrder.count({ where: { status: 'RECEIVED' } }),
      prisma.supplierInvoice.count({ where: { status: 'PAID' } }),
      prisma.supplierReturn.count({ where: { status: 'APPROVED' } }),
      prisma.stockMovement.count({ where: { movementType: 'RETAIL_SALE' } }),
      prisma.stockMovement.count({ where: { movementType: 'WHOLESALE_SALE' } }),
      prisma.stockMovement.count({ where: { movementType: 'REPAIR_PARTS_CONSUMPTION' } }),
      prisma.stockMovement.count({ where: { movementType: 'PURCHASE_RECEIPT' } }),
      prisma.stockMovement.count({ where: { movementType: 'SUPPLIER_RETURN' } }),
    ]);

    const checks: Array<[string, number, number]> = [
      ['sales.COMPLETED', salesCompleted, 2],
      ['sale_payments', salePayments, 2],
      ['sales_orders.FULFILLED', ordersFulfilled, 2],
      ['wholesale_invoices.PAID', wholesalePaid, 2],
      ['repair_jobs.COLLECTED', repairCollected, 2],
      ['repair_invoices.PAID', repairPaid, 2],
      ['purchase_orders.RECEIVED', posReceived, 2],
      ['supplier_invoices.PAID', supplierInvPaid, 2],
      ['supplier_returns.APPROVED', supplierRetApproved, 2],
      ['stock_movements.RETAIL_SALE', movementsPos, 2],
      ['stock_movements.WHOLESALE_SALE', movementsWhl, 2],
      ['stock_movements.REPAIR_PARTS_CONSUMPTION', movementsRpr, 2],
      ['stock_movements.PURCHASE_RECEIPT', movementsPo, 2],
      ['stock_movements.SUPPLIER_RETURN', movementsRet, 2],
    ];

    console.log(`M9_DB_VERIFY_TARGET: ${actualDb} (read-only)`);
    let failed = 0;
    for (const [label, count, min] of checks) {
      const ok = count >= min;
      if (!ok) failed += 1;
      console.log(`  [${ok ? 'OK' : 'FAIL'}] ${label}=${count} (expected >= ${min})`);
    }
    if (failed > 0) {
      throw new Error(`M9 direct PostgreSQL verification failed (${failed} check(s) below minimum).`);
    }
    console.log('M9_DB_VERIFY_PASS: All 14 persisted workflow checks verified on eims_acceptance_test.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
