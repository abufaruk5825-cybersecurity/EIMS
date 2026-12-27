/**
 * EIMS M8 — Real PostgreSQL Integration & Concurrency Acceptance Tests
 *
 * REQUIRES: Disposable PostgreSQL 18 database ending in "_test"
 * (recommended: eims_acceptance_test) with all 6 Prisma migrations deployed.
 * NEVER run against eims_dev or production — assertSafeTestDatabaseUrl() aborts automatically.
 *
 * Execute locally:
 *   $env:DATABASE_URL="postgresql://eims_app:<PW>@localhost:5432/eims_acceptance_test"
 *   npm run test:e2e
 */
import { Prisma, PrismaClient } from '../src/generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { AuditService } from '../src/audit/audit.service';
import { InventoryService } from '../src/modules/inventory/inventory.service';
import { PurchasingService } from '../src/modules/purchasing/purchasing.service';
import { ReportsService } from '../src/modules/reports/reports.service';
import { SalesService } from '../src/modules/sales/sales.service';
import { WholesaleService } from '../src/modules/wholesale/wholesale.service';
import { UserPayload } from '../src/common/types/user-payload.type';
import {
  assertSafeTestDatabaseUrl,
  createTestPrismaClient,
  resetTestDatabase,
} from './helpers/test-db';

const dbUrl = process.env.DATABASE_URL ?? '';
const isSafeDb = (() => {
  try {
    assertSafeTestDatabaseUrl(dbUrl);
    return true;
  } catch {
    return false;
  }
})();

const describeDb = isSafeDb ? describe : describe.skip;

describeDb('EIMS Real PostgreSQL Acceptance Suite (eims_acceptance_test)', () => {
  let prisma: PrismaClient;
  let sales: SalesService;
  let wholesale: WholesaleService;
  let inventory: InventoryService;
  let purchasing: PurchasingService;
  let reports: ReportsService;

  let branchId = '';
  let whMainId = '';
  let whSubId = '';
  let supplierId = '';
  let customerId = '';
  let etbVariantId = '';
  let usdVariantId = '';
  let legacyVariantId = '';
  let adminActor: UserPayload;

  beforeAll(async () => {
    prisma = createTestPrismaClient(dbUrl);
    await prisma.$connect();
    const audit = new AuditService(prisma as never);
    sales = new SalesService(prisma as never, audit);
    wholesale = new WholesaleService(prisma as never, audit);
    inventory = new InventoryService(prisma as never, audit);
    purchasing = new PurchasingService(prisma as never, audit);
    reports = new ReportsService(prisma as never);
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma, dbUrl);

    // Seed minimal synthetic acceptance fixtures
    const user = await prisma.user.create({
      data: {
        email: 'acc-admin@test.local',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$test$test',
        firstName: 'Test',
        lastName: 'Admin',
        isActive: true,
      },
    });
    const branch = await prisma.branch.create({ data: { name: 'TEST BRANCH' } });
    branchId = branch.id;
    const whMain = await prisma.warehouse.create({ data: { branchId, name: 'MAIN TEST WH', isDefault: true } });
    const whSub = await prisma.warehouse.create({ data: { branchId, name: 'SUB TEST WH' } });
    whMainId = whMain.id;
    whSubId = whSub.id;

    const cat = await prisma.category.create({ data: { name: 'Test Phones' } });
    const brand = await prisma.brand.create({ data: { name: 'TestBrand' } });
    const prod = await prisma.product.create({
      data: { categoryId: cat.id, brandId: brand.id, name: 'Acceptance Phone' },
    });

    const vEtb = await prisma.productVariant.create({
      data: { productId: prod.id, sku: 'ACC-ETB-1', attributes: {}, retailPrice: '10000', wholesalePrice: '9000', costPrice: '6000', priceCurrency: 'ETB', costCurrency: 'ETB' },
    });
    const vUsd = await prisma.productVariant.create({
      data: { productId: prod.id, sku: 'ACC-USD-1', attributes: {}, retailPrice: '200', wholesalePrice: '180', costPrice: '120', priceCurrency: 'USD', costCurrency: 'USD' },
    });
    const vLeg = await prisma.productVariant.create({
      data: { productId: prod.id, sku: 'ACC-LEG-1', attributes: {}, retailPrice: '500', wholesalePrice: '450', costPrice: '300' },
    });
    etbVariantId = vEtb.id;
    usdVariantId = vUsd.id;
    legacyVariantId = vLeg.id;

    const sup = await prisma.supplier.create({ data: { name: 'TEST SUPPLIER' } });
    supplierId = sup.id;
    const cust = await prisma.customer.create({ data: { name: 'TEST DUAL CORP', type: 'BOTH', priceTier: 'WHOLESALE' } });
    customerId = cust.id;
    await prisma.customerCreditLimit.createMany({
      data: [
        { customerId, currency: 'ETB', creditLimit: '20000', paymentTermDays: 30 },
        { customerId, currency: 'USD', creditLimit: '200', paymentTermDays: 15 },
      ],
    });

    await prisma.setting.createMany({
      data: [
        { key: 'seq_retail_receipt', value: '0', dataType: 'number' },
        { key: 'seq_wholesale_quote', value: '0', dataType: 'number' },
        { key: 'seq_wholesale_order', value: '0', dataType: 'number' },
        { key: 'seq_wholesale_inv', value: '0', dataType: 'number' },
        { key: 'seq_repair_job', value: '0', dataType: 'number' },
        { key: 'seq_repair_inv', value: '0', dataType: 'number' },
        { key: 'seq_purchase_order', value: '0', dataType: 'number' },
        { key: 'seq_online_order', value: '0', dataType: 'number' },
      ],
    });

    await prisma.stockBalance.createMany({
      data: [
        { variantId: etbVariantId, warehouseId: whMainId, onHandQty: '10' },
        { variantId: usdVariantId, warehouseId: whMainId, onHandQty: '10' },
        { variantId: legacyVariantId, warehouseId: whMainId, onHandQty: '10' },
      ],
    });

    adminActor = {
      sub: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: ['ADMIN'],
      permissions: ['*'],
      assignedBranchIds: [branchId],
      isGlobalScope: true,
    };
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  it('enforces PostgreSQL CHECK (currency = ETB) on online_orders, online_payments, and online_refunds', async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO online_orders (id, "orderNumber", "trackingCode", "customerId", "branchId", "warehouseId", "idempotencyKey", "paymentMethod", subtotal, total, currency, "updatedAt")
        VALUES ('oo-bad', 'ONL-BAD', 'TRK-BAD', ${customerId}, ${branchId}, ${whMainId}, 'idem-bad-1234', 'CHAPA', 100, 100, 'USD', NOW())
      `,
    ).rejects.toThrow();

    await prisma.onlineOrder.create({
      data: {
        id: 'oo-ok',
        orderNumber: 'ONL-OK',
        trackingCode: 'TRK-OK',
        customerId,
        branchId,
        warehouseId: whMainId,
        idempotencyKey: 'idem-ok-12345',
        paymentMethod: 'CHAPA',
        subtotal: '100',
        total: '100',
        currency: 'ETB',
      },
    });

    await expect(
      prisma.$executeRaw`
        INSERT INTO online_payments (id, "orderId", provider, "providerTxRef", amount, currency, "updatedAt")
        VALUES ('op-bad', 'oo-ok', 'CHAPA', 'REF-BAD', 100, 'USD', NOW())
      `,
    ).rejects.toThrow();

    await expect(
      prisma.$executeRaw`
        INSERT INTO online_refunds (id, "orderId", amount, currency, reason)
        VALUES ('or-bad', 'oo-ok', 50, 'USD', 'Invalid currency refund')
      `,
    ).rejects.toThrow();
  });

  it('prevents concurrent overselling across two simultaneous POS sales using FOR UPDATE locks', async () => {
    await prisma.stockBalance.update({
      where: { variantId_warehouseId: { variantId: etbVariantId, warehouseId: whMainId } },
      data: { onHandQty: '1' },
    });

    const attempt = () =>
      sales.create(
        {
          branchId,
          warehouseId: whMainId,
          currency: 'ETB',
          items: [{ variantId: etbVariantId, quantity: '1' }],
          payments: [{ method: 'CASH', amount: '10000', currency: 'ETB' }],
        },
        adminActor,
      );

    const results = await Promise.allSettled([attempt(), attempt()]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const bal = await prisma.stockBalance.findUniqueOrThrow({
      where: { variantId_warehouseId: { variantId: etbVariantId, warehouseId: whMainId } },
    });
    expect(new Decimal(String(bal.onHandQty)).toNumber()).toBe(0);
  });

  it('blocks unclassified legacy variants in typed sales and preserves historical cost snapshots after price edits', async () => {
    await expect(
      sales.create(
        {
          branchId,
          warehouseId: whMainId,
          currency: 'ETB',
          items: [{ variantId: legacyVariantId, quantity: '1' }],
          payments: [{ method: 'CASH', amount: '500', currency: 'ETB' }],
        },
        adminActor,
      ),
    ).rejects.toThrow(/Unclassified/i);

    const created = await sales.create(
      {
        branchId,
        warehouseId: whMainId,
        currency: 'ETB',
        items: [{ variantId: etbVariantId, quantity: '1' }],
        payments: [{ method: 'CASH', amount: '10000', currency: 'ETB' }],
      },
      adminActor,
    );

    // Mutate catalog costPrice AFTER sale completion
    await prisma.productVariant.update({ where: { id: etbVariantId }, data: { costPrice: '9999' } });

    const saleItem = await prisma.saleItem.findFirstOrThrow({ where: { saleId: created!.id } });
    expect(new Decimal(String(saleItem.unitCostSnapshot)).toFixed(2)).toBe('6000.00');
    expect(saleItem.costCurrency).toBe('ETB');
  });

  it('conserves exact inventory across warehouse stock transfer dispatch and shortage receipt', async () => {
    const tr = await inventory.createTransfer(
      { fromWarehouseId: whMainId, toWarehouseId: whSubId, items: [{ variantId: etbVariantId, requestedQty: '4' }] },
      adminActor,
    );
    await inventory.confirmTransfer(tr.id, adminActor);
    await inventory.dispatchTransfer(tr.id, {}, adminActor);
    await inventory.receiveTransfer(
      tr.id,
      { items: [{ variantId: etbVariantId, receivedQty: '3', discrepancyNotes: '1 short' }] },
      adminActor,
    );

    const balances = await prisma.stockBalance.findMany({ where: { variantId: etbVariantId } });
    const totalPhysical = balances.reduce(
      (s, b) => s.plus(String(b.onHandQty)).plus(String(b.inTransitQty)).plus(String(b.quarantineQty)),
      new Decimal(0),
    );
    expect(totalPhysical.toNumber()).toBe(10); // Exact conservation: 6 main + 3 sub onHand + 1 sub quarantine
  });

  it('executes full purchasing AP lifecycle in USD with mismatch rejection and supplier return stock deduction', async () => {
    const po = await purchasing.create(
      { supplierId, branchId, currency: 'USD', items: [{ variantId: usdVariantId, orderedQty: '5', agreedCost: '120' }] },
      adminActor,
    );
    await purchasing.approve(po.id, adminActor);
    await purchasing.receive(po.id, { warehouseId: whMainId, items: [{ variantId: usdVariantId, acceptedQty: '5' }] }, adminActor);

    const inv = await purchasing.createInvoice(
      { supplierId, poId: po.id, invoiceRef: 'SUP-USD-1', amount: '600' },
      adminActor,
    );
    expect(inv.currency).toBe('USD');

    await expect(
      purchasing.recordInvoicePayment(inv.id, { amount: '100', currency: 'ETB', method: 'CASH' }, adminActor),
    ).rejects.toThrow();

    const paid = await purchasing.recordInvoicePayment(
      inv.id,
      { amount: '600', method: 'BANK_TRANSFER', reference: 'WIRE-1' },
      adminActor,
    );
    expect(paid.status).toBe('PAID');

    const sr = await purchasing.createReturn(
      { supplierId, poId: po.id, warehouseId: whMainId, reason: 'Defective', items: [{ variantId: usdVariantId, quantity: '2', unitCost: '120' }] },
      adminActor,
    );
    await purchasing.approveReturn(sr.id, adminActor);

    const bal = await prisma.stockBalance.findUniqueOrThrow({
      where: { variantId_warehouseId: { variantId: usdVariantId, warehouseId: whMainId } },
    });
    expect(new Decimal(String(bal.onHandQty)).toNumber()).toBe(13); // 10 start + 5 received - 2 returned
  });

  it('separates ETB and USD across sales, credit limits, and profitability/dashboard reports', async () => {
    await sales.create(
      {
        branchId,
        warehouseId: whMainId,
        currency: 'ETB',
        items: [{ variantId: etbVariantId, quantity: '1' }],
        payments: [{ method: 'CASH', amount: '10000', currency: 'ETB' }],
      },
      adminActor,
    );
    await sales.create(
      {
        branchId,
        warehouseId: whMainId,
        currency: 'USD',
        items: [{ variantId: usdVariantId, quantity: '1' }],
        payments: [{ method: 'CASH', amount: '200', currency: 'USD' }],
      },
      adminActor,
    );

    const qUsdOver = await wholesale.createQuotation(
      { customerId, branchId, currency: 'USD', items: [{ variantId: usdVariantId, quantity: '2' }] }, // 360 > USD limit 200 (even though ETB limit is 20000)
      adminActor,
    );
    await expect(wholesale.convertToOrder(qUsdOver.id, {}, adminActor)).rejects.toThrow(/Credit limit exceeded/i);

    const profit = await reports.profitabilityReport();
    expect(profit.mixedCurrencies).toBe(true);
    expect(profit.combined.totalRevenue).toBeNull();
    expect(profit.combined.revenueByCurrency).toEqual({ ETB: '10000.0000', USD: '200.0000' });

    const dash = await reports.dashboardSummary(undefined, undefined, undefined, adminActor);
    expect(dash.kpis.mixedCurrencies).toBe(true);
    expect(dash.kpis.totalRevenue).toBeNull();
    expect(dash.kpis.retailRevenueByCurrency).toEqual({ ETB: '10000.0000', USD: '200.0000' });
  });
});
