/**
 * EIMS M9 — Full Transactional Browser E2E Workflows
 *
 * Deliverables covered (real UI interactions -> real backend -> eims_acceptance_test):
 *   6. Retail POS:       Product selection -> Cart -> Checkout -> Stock deduction -> Printable receipt
 *   7. Wholesale:        Quotation -> Sales Order -> Invoice -> Payment (partial + full)
 *   8. Repair:           Repair Job -> Diagnosis -> Approval -> Parts reserve & consume -> Invoice -> Payment -> Close
 *   9. Purchasing & AP:  PO -> Submit -> Approve -> Goods Receiving -> Supplier Invoice -> Payment -> Supplier Return
 *
 * Strictly gated by E2E_ALLOW_WRITES=true against disposable eims_acceptance_test ONLY.
 * Uses unique synthetic records per project/run and verifies live PostgreSQL state via
 * authenticated read-only API checks after every workflow step.
 */
import { test, expect, BrowserContext, Page } from '@playwright/test';

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;
const ALLOW_WRITES = process.env.E2E_ALLOW_WRITES === 'true';
const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173';
const BRANCH_NAME = 'E2E TEST BRANCH';
const WAREHOUSE_NAME = 'E2E MAIN WH';

const pageHeader = (page: Page) => page.getByRole('main').locator('header');

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
}

interface VariantBalance {
  variantId: string;
  warehouseId: string;
  onHandQty: string;
  reservedQty: string;
  repairResvQty: string;
  available: string;
}

interface StockMovementRow {
  movementType: string;
  quantity: string;
  sourceType: string;
  sourceId?: string;
}

interface BranchRow {
  id: string;
  name: string;
}

interface WarehouseRow {
  id: string;
  name: string;
  branch: { id: string; name: string };
}

interface ProductSummary {
  id: string;
  name: string;
  variants?: Array<{ id: string; sku: string; priceCurrency?: string | null; costCurrency?: string | null }>;
}

interface PurchaseOrderRow {
  id: string;
  poNumber: string;
  status: string;
  currency?: string | null;
  items?: Array<{ variantId: string; orderedQty: string; receivedQty: string }>;
}

interface SupplierInvoiceRow {
  id: string;
  invoiceRef: string;
  status: string;
  amount: string;
  paidAmount: string;
  outstanding: string;
  currency?: string | null;
}

interface SupplierReturnRow {
  id: string;
  status: string;
  totalAmount: string;
  currency?: string | null;
}

interface SaleDetail {
  id: string;
  receiptNumber: string;
  status: string;
  currency?: string | null;
  total: string;
  payments: Array<{ amount: string; method: string; currency?: string | null }>;
}

interface SalesOrderRow {
  id: string;
  orderRef: string;
  status: string;
  currency?: string | null;
  total: string;
}

interface WholesaleInvoiceRow {
  id: string;
  invoiceNumber: string;
  status: string;
  currency?: string | null;
  total: string;
  paidAmount: string;
}

interface RepairJobDetail {
  id: string;
  jobNumber: string;
  status: string;
  currency?: string | null;
  parts: Array<{ movementType: string; quantity: string; variantId: string }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    status: string;
    currency?: string | null;
    partsTotal: string;
    labourCharge: string;
    total: string;
    paidAmount: string;
  }>;
}

function asNum(v: string | number | undefined | null): number {
  return Number.parseFloat(String(v ?? '0'));
}

async function selectOptionContaining(selectLocator: ReturnType<Page['locator']>, substring: string) {
  await expect(selectLocator).toBeVisible();
  const matchingOption = selectLocator.locator('option', { hasText: substring }).first();
  await expect(matchingOption).toBeAttached();
  const value = await matchingOption.getAttribute('value');
  if (!value) {
    throw new Error(`Matched <option> containing "${substring}" has empty value`);
  }
  await selectLocator.selectOption(value);
  return value;
}

test.describe.serial('M9 Full Transactional Browser Workflows (eims_acceptance_test)', () => {
  test.skip(
    !ALLOW_WRITES || !ADMIN_EMAIL || !ADMIN_PASSWORD,
    'BLOCKED: Set E2E_ALLOW_WRITES=true, E2E_ADMIN_EMAIL, and E2E_ADMIN_PASSWORD against disposable eims_acceptance_test',
  );

  let context: BrowserContext;
  let page: Page;
  let accessToken = '';
  let branchId = '';
  let warehouseId = '';
  let stamp = '';
  let pageErrors: string[] = [];
  let serverErrors: string[] = [];

  // Helper for authenticated read-only database state verification via live API
  async function apiGet<T>(path: string): Promise<T> {
    const res = await page.request.get(`${BASE_URL}/api/v1${path}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(res.ok(), `GET /api/v1${path} failed with ${res.status()}`).toBeTruthy();
    const json = (await res.json()) as ApiEnvelope<T>;
    return json.data;
  }

  async function getBalance(variantId: string): Promise<VariantBalance> {
    return apiGet<VariantBalance>(`/inventory/variant/${variantId}?warehouseId=${warehouseId}`);
  }

  async function getMovements(variantId: string): Promise<StockMovementRow[]> {
    return apiGet<StockMovementRow[]>(`/inventory/movements?variantId=${variantId}&warehouseId=${warehouseId}&limit=30`);
  }

  async function createSyntheticProductWithVariant(opts: {
    tag: string;
    cost: string;
    retail: string;
    wholesale: string;
  }): Promise<{ productName: string; sku: string; productId: string; variantId: string }> {
    const categoryName = `Cat ${stamp} ${opts.tag}`;
    const brandName = `Brd ${stamp} ${opts.tag}`;
    const productName = `Prod ${stamp} ${opts.tag}`;
    const sku = `SKU-${stamp}-${opts.tag}`.toUpperCase();

    await page.goto('/app/products');
    await expect(pageHeader(page).getByRole('button', { name: /\+ New Product/i })).toBeVisible();

    // Create category
    await pageHeader(page).getByRole('button', { name: /\+ Category/i }).click();
    await page.getByLabel(/Category name/i).fill(categoryName);
    await page.getByRole('button', { name: /Create Category/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Create brand
    await pageHeader(page).getByRole('button', { name: /\+ Brand/i }).click();
    await page.getByLabel(/Brand name/i).fill(brandName);
    await page.getByRole('button', { name: /Create Brand/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Create product (ProductsPage closes "New Product" and auto-opens "<name> — Variants & Barcodes")
    await pageHeader(page).getByRole('button', { name: /\+ New Product/i }).click();
    const prodDialog = page.getByRole('dialog');
    await prodDialog.getByLabel(/Product name/i).fill(productName);
    await selectOptionContaining(prodDialog.getByLabel(/^Category/i), categoryName);
    await selectOptionContaining(prodDialog.getByLabel(/^Brand/i), brandName);
    await prodDialog.getByRole('button', { name: /Create Product/i }).click();

    const detailDialog = page.getByRole('dialog');
    await expect(detailDialog.locator('h2')).toContainText(`${productName} — Variants & Barcodes`);
    await detailDialog.getByLabel(/^SKU/i).fill(sku);
    await detailDialog.getByLabel(/^Cost Price/i).fill(opts.cost);
    await detailDialog.getByLabel(/^Retail Price/i).fill(opts.retail);
    await detailDialog.getByLabel(/^Wholesale Price/i).fill(opts.wholesale);
    await detailDialog.getByRole('button', { name: /\+ Add Variant/i }).click();
    await expect(detailDialog).toContainText(sku);
    await detailDialog.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(detailDialog).toHaveCount(0);

    const products = await apiGet<ProductSummary[]>(`/products?search=${encodeURIComponent(productName)}&limit=10`);
    const found = products.find((p) => p.name === productName);
    expect(found, `Product ${productName} not found in DB`).toBeTruthy();
    const detail = await apiGet<ProductSummary>(`/products/${found!.id}`);
    const variant = (detail.variants ?? []).find((v) => v.sku === sku);
    expect(variant, `Variant ${sku} not found in DB`).toBeTruthy();
    expect(variant!.priceCurrency).toBe('ETB');
    expect(variant!.costCurrency).toBe('ETB');

    return { productName, sku, productId: found!.id, variantId: variant!.id };
  }

  async function createSyntheticSupplier(tag: string, phoneDigits: string): Promise<string> {
    const supplierName = `Sup ${stamp} ${tag}`;
    await page.goto('/app/suppliers');
    await pageHeader(page).getByRole('button', { name: /\+ New Supplier/i }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel(/Company name/i).fill(supplierName);
    await dlg.getByLabel(/^phone/i).fill(phoneDigits);
    const createPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/suppliers') && res.request().method() === 'POST',
    );
    await dlg.getByRole('button', { name: /Create Supplier/i }).click();
    expect((await createPromise).status()).toBe(201);
    await expect(dlg).toHaveCount(0);
    // Filter via UI search so newly created rows remain visible once eims_acceptance_test exceeds page size (50)
    await page.getByPlaceholder(/Search suppliers/i).fill(supplierName);
    await expect(page.getByRole('main')).toContainText(supplierName);
    return supplierName;
  }

  async function createSyntheticCustomer(tag: string, phoneDigits: string): Promise<string> {
    const customerName = `Cust ${stamp} ${tag}`;
    await page.goto('/app/customers');
    await pageHeader(page).getByRole('button', { name: /\+ New Customer/i }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel(/Full name/i).fill(customerName);
    await dlg.getByLabel(/^phone/i).fill(phoneDigits);
    const createPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/customers') && res.request().method() === 'POST',
    );
    await dlg.getByRole('button', { name: /Create Customer/i }).click();
    expect((await createPromise).status()).toBe(201);
    await expect(dlg).toHaveCount(0);
    // Filter via UI search so newly created rows remain visible once eims_acceptance_test exceeds page size (50)
    await page.getByPlaceholder(/Search customers/i).fill(customerName);
    await expect(page.getByRole('main')).toContainText(customerName);
    return customerName;
  }

  async function receiveStockViaPurchaseOrderUI(opts: {
    supplierName: string;
    sku: string;
    qty: string;
    cost: string;
  }): Promise<PurchaseOrderRow> {
    await page.goto('/app/purchasing');
    await pageHeader(page).getByRole('button', { name: /\+ New Purchase Order/i }).click();
    const dlg = page.getByRole('dialog');
    await selectOptionContaining(dlg.getByLabel(/^Supplier/i), opts.supplierName);
    await selectOptionContaining(dlg.getByLabel(/^Branch/i), BRANCH_NAME);
    await dlg.getByLabel(/^Currency/i).selectOption('ETB');
    const lineSelect = dlg.locator('select').filter({ hasText: /Select product variant/i }).first();
    await selectOptionContaining(lineSelect, opts.sku);
    await dlg.getByPlaceholder('Qty').fill(opts.qty);
    await dlg.getByPlaceholder('Cost').fill(opts.cost);
    await dlg.getByRole('button', { name: /Create Draft PO/i }).click();

    // PurchasingPage auto-opens the PO detail modal on create
    await expect(dlg).toContainText(/Purchase Order — PO-/i);
    const titleText = (await dlg.locator('h2').first().textContent()) || '';
    const poMatch = titleText.match(/PO-\d+/);
    expect(poMatch, `Expected PO number in modal title "${titleText}"`).toBeTruthy();
    const poNumber = poMatch![0];

    await dlg.getByRole('button', { name: /^Submit$/i }).click();
    await expect(dlg).toContainText(/SUBMITTED/i);
    await dlg.getByRole('button', { name: /Approve PO/i }).click();
    await expect(dlg).toContainText(/APPROVED/i);
    await selectOptionContaining(dlg.getByLabel(/Receiving Warehouse/i), WAREHOUSE_NAME);
    await dlg.getByRole('button', { name: /Receive Goods/i }).click();
    await expect(dlg).toContainText(/RECEIVED/i);
    await dlg.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(dlg).toHaveCount(0);

    const pos = await apiGet<PurchaseOrderRow[]>('/purchasing?limit=20');
    const po = pos.find((p) => p.poNumber === poNumber);
    expect(po, `PO ${poNumber} not found in DB`).toBeTruthy();
    expect(po!.status).toBe('RECEIVED');
    expect(po!.currency).toBe('ETB');
    return po!;
  }

  test.beforeAll(async ({ browser }, testInfo) => {
    const proj = testInfo.project.name === 'mobile-chrome' ? 'M' : 'D';
    stamp = `${proj}${Date.now().toString(36).toUpperCase()}`;

    const useOpts = testInfo.project.use;
    context = await browser.newContext({
      baseURL: BASE_URL,
      viewport: useOpts.viewport,
      userAgent: useOpts.userAgent,
      isMobile: useOpts.isMobile,
      hasTouch: useOpts.hasTouch,
      deviceScaleFactor: useOpts.deviceScaleFactor,
    });
    page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    // Single UI login for all 4 workflows in this project (respects strict 10/min/IP login rate limit)
    await page.goto('/login');
    const loginPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
    );
    await page.getByLabel(/^email address/i).fill(ADMIN_EMAIL!);
    await page.getByLabel(/^password/i).fill(ADMIN_PASSWORD!);
    await page.getByRole('button', { name: /sign in/i }).click();
    const loginRes = await loginPromise;
    expect(loginRes.status()).toBe(200);
    const loginBody = (await loginRes.json()) as ApiEnvelope<{ accessToken: string }>;
    accessToken = loginBody.data.accessToken;
    expect(accessToken.length).toBeGreaterThan(20);
    await expect(page).toHaveURL(/\/app(\/|$)/, { timeout: 15_000 });

    const branches = await apiGet<BranchRow[]>('/branches');
    const branch = branches.find((b) => b.name === BRANCH_NAME);
    expect(branch, `Branch ${BRANCH_NAME} missing on eims_acceptance_test`).toBeTruthy();
    branchId = branch!.id;

    const warehouses = await apiGet<WarehouseRow[]>(`/branches/warehouses?branchId=${branchId}`);
    const wh = warehouses.find((w) => w.name === WAREHOUSE_NAME);
    expect(wh, `Warehouse ${WAREHOUSE_NAME} missing on eims_acceptance_test`).toBeTruthy();
    warehouseId = wh!.id;
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test('9. Purchasing: PO -> Receiving -> Supplier Invoice -> Supplier Payment -> Supplier Return', async ({}, testInfo) => {
    pageErrors = [];
    serverErrors = [];

    const supplierName = await createSyntheticSupplier('PUR', '911400101');
    const { sku, variantId } = await createSyntheticProductWithVariant({
      tag: 'PUR',
      cost: '1000',
      retail: '1500',
      wholesale: '1300',
    });

    // PO create -> Submit -> Approve -> Receive 10 units
    const po = await receiveStockViaPurchaseOrderUI({
      supplierName,
      sku,
      qty: '10',
      cost: '1000',
    });

    const balAfterReceive = await getBalance(variantId);
    expect(asNum(balAfterReceive.onHandQty)).toBe(10);
    expect(asNum(balAfterReceive.available)).toBe(10);
    const mvsReceive = await getMovements(variantId);
    expect(mvsReceive.some((m) => m.movementType === 'PURCHASE_RECEIPT' && asNum(m.quantity) === 10)).toBeTruthy();

    // Supplier Invoice linked to PO (ETB 10,000) -> partial payment 4,000 -> final payment 6,000
    const invoiceRef = `SINV-${stamp}`;
    await page.getByRole('button', { name: 'Supplier Invoices' }).click();
    await page.getByRole('main').getByRole('button', { name: /\+ New Supplier Invoice/i }).click();
    const invDlg = page.getByRole('dialog');
    await selectOptionContaining(invDlg.getByLabel(/^Supplier\*$/i), supplierName);
    await selectOptionContaining(invDlg.getByLabel(/Linked PO/i), po.poNumber);
    await invDlg.getByLabel(/Supplier Invoice Ref/i).fill(invoiceRef);
    await invDlg.getByLabel(/^Amount/i).fill('10000');
    await invDlg.getByLabel(/^Currency/i).selectOption('ETB');
    await invDlg.getByRole('button', { name: /Create Invoice/i }).click();
    await expect(invDlg).toHaveCount(0);

    const invRow = page.locator('tr', { hasText: invoiceRef });
    await expect(invRow).toContainText(/UNPAID/i);
    await expect(invRow).toContainText(/10,000/);

    // Partial payment: 4,000
    await invRow.getByRole('button', { name: /Record Payment/i }).click();
    const payDlg = page.getByRole('dialog');
    await payDlg.getByLabel(/Payment Amount/i).fill('4000');
    await payDlg.getByLabel(/Reference/i).fill(`PAY1-${stamp}`);
    await payDlg.getByRole('button', { name: /Save Payment/i }).click();
    await expect(payDlg).toHaveCount(0);
    await expect(invRow).toContainText(/Partial/i);
    await expect(invRow).toContainText(/4,000/);
    await expect(invRow).toContainText(/6,000/);

    // Remaining payment: 6,000
    await invRow.getByRole('button', { name: /Record Payment/i }).click();
    await payDlg.getByLabel(/Payment Amount/i).fill('6000');
    await payDlg.getByLabel(/Reference/i).fill(`PAY2-${stamp}`);
    await payDlg.getByRole('button', { name: /Save Payment/i }).click();
    await expect(payDlg).toHaveCount(0);
    await expect(invRow).toContainText(/PAID/i);

    const invoices = await apiGet<SupplierInvoiceRow[]>('/purchasing/invoices?limit=50');
    const dbInv = invoices.find((i) => i.invoiceRef === invoiceRef);
    expect(dbInv, `Supplier invoice ${invoiceRef} missing in DB`).toBeTruthy();
    expect(dbInv!.status).toBe('PAID');
    expect(dbInv!.currency).toBe('ETB');
    expect(asNum(dbInv!.amount)).toBe(10000);
    expect(asNum(dbInv!.paidAmount)).toBe(10000);
    expect(asNum(dbInv!.outstanding)).toBe(0);

    // Supplier Return: 2 defective/excess units from ON_HAND -> Approve & Deduct
    const returnReason = `Defective batch ${stamp}`;
    await page.getByRole('button', { name: 'Supplier Returns' }).click();
    await page.getByRole('main').getByRole('button', { name: /\+ New Supplier Return/i }).click();
    const retDlg = page.getByRole('dialog');
    await selectOptionContaining(retDlg.getByLabel(/^Supplier\*$/i), supplierName);
    await selectOptionContaining(retDlg.getByLabel(/Source Warehouse/i), WAREHOUSE_NAME);
    await selectOptionContaining(retDlg.getByLabel(/^Variant/i), sku);
    await retDlg.getByLabel(/^Qty/i).fill('2');
    await retDlg.getByLabel(/Unit Cost/i).fill('1000');
    await retDlg.getByLabel(/^Currency/i).selectOption('ETB');
    await retDlg.getByLabel(/^Reason/i).fill(returnReason);
    await retDlg.getByRole('button', { name: /Create Return/i }).click();
    await expect(retDlg).toHaveCount(0);

    const retRow = page.locator('tr', { hasText: returnReason });
    await expect(retRow).toContainText(/PENDING/i);
    await retRow.getByRole('button', { name: /Approve & Deduct/i }).click();
    await expect(retRow).toContainText(/APPROVED/i);

    const returns = await apiGet<SupplierReturnRow[]>('/purchasing/returns?limit=50');
    const dbRet = returns.find((r) => (r as unknown as { reason?: string }).reason === returnReason);
    expect(dbRet).toBeTruthy();
    expect(dbRet!.status).toBe('APPROVED');
    expect(asNum(dbRet!.totalAmount)).toBe(2000);
    expect(dbRet!.currency).toBe('ETB');

    const balAfterReturn = await getBalance(variantId);
    expect(asNum(balAfterReturn.onHandQty)).toBe(8);
    expect(asNum(balAfterReturn.available)).toBe(8);
    const mvsReturn = await getMovements(variantId);
    expect(mvsReturn.some((m) => m.movementType === 'SUPPLIER_RETURN' && asNum(m.quantity) === -2)).toBeTruthy();

    await page.screenshot({ path: `e2e/screenshots/purchasing-returns-${testInfo.project.name}.png`, fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('6. Retail POS: Product selection -> Cart -> Checkout -> Stock deduction -> Printable receipt', async ({}, testInfo) => {
    pageErrors = [];
    serverErrors = [];

    const supplierName = await createSyntheticSupplier('POS', '911400202');
    const { sku, variantId } = await createSyntheticProductWithVariant({
      tag: 'POS',
      cost: '500',
      retail: '1000',
      wholesale: '850',
    });

    await receiveStockViaPurchaseOrderUI({
      supplierName,
      sku,
      qty: '5',
      cost: '500',
    });

    await page.goto('/app/pos');
    await page.getByLabel('Sale currency').selectOption('ETB');
    const branchSel = page.locator('select').filter({ hasText: /^Branch/ }).first();
    await selectOptionContaining(branchSel, BRANCH_NAME);
    const whSel = page.locator('select').filter({ hasText: /^Warehouse/ }).first();
    await selectOptionContaining(whSel, WAREHOUSE_NAME);
    await page.getByPlaceholder(/Search by product name, SKU/i).fill(sku);

    const variantCard = page.locator('button', { hasText: sku }).first();
    await expect(variantCard).toContainText(/In stock:\s*5|Low stock:\s*5/i);
    await variantCard.click();

    // Increment quantity to 2 (2 x ETB 1,000 = ETB 2,000)
    await page.getByRole('button', { name: 'Increase quantity' }).click();
    await expect(page.getByRole('main')).toContainText(/ETB\s*2,000\.00/);

    // Review & confirm sale
    await page.getByRole('button', { name: /Review & Finalize Sale/i }).click();
    const confirmDlg = page.getByRole('dialog');
    await expect(confirmDlg).toContainText(/Confirm Retail Sale/i);
    await expect(confirmDlg).toContainText(sku);

    const salePromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/sales') && res.request().method() === 'POST',
    );
    await confirmDlg.getByRole('button', { name: /Confirm & Complete Sale/i }).click();
    const saleRes = await salePromise;
    expect(saleRes.status()).toBe(201);
    const saleBody = (await saleRes.json()) as ApiEnvelope<SaleDetail>;
    const receiptNumber = saleBody.data.receiptNumber;

    await expect(page.getByRole('main')).toContainText(receiptNumber);
    await expect(page.getByRole('main')).toContainText(/Stock deducted automatically/i);

    // Open printable receipt popup and verify receipt content
    const popupPromise = context.waitForEvent('page');
    await page.getByRole('button', { name: /Print \/ PDF Receipt/i }).click();
    const popup = await popupPromise;
    await popup.waitForLoadState('domcontentloaded');
    const receiptHtml = await popup.content();
    expect(receiptHtml).toContain(receiptNumber);
    expect(receiptHtml).toContain(sku);
    expect(receiptHtml).toContain('2,000.00');
    expect(receiptHtml).toContain('Print / Save PDF');
    await popup.close();

    // Verify DB state & inventory deduction
    const dbSale = await apiGet<SaleDetail>(`/sales/${saleBody.data.id}`);
    expect(dbSale.status).toBe('COMPLETED');
    expect(dbSale.currency).toBe('ETB');
    expect(asNum(dbSale.total)).toBe(2000);
    expect(asNum(dbSale.payments[0]?.amount)).toBe(2000);

    const balAfterSale = await getBalance(variantId);
    expect(asNum(balAfterSale.onHandQty)).toBe(3);
    expect(asNum(balAfterSale.available)).toBe(3);
    const mvsSale = await getMovements(variantId);
    expect(mvsSale.some((m) => m.movementType === 'RETAIL_SALE' && asNum(m.quantity) === -2)).toBeTruthy();

    await page.screenshot({ path: `e2e/screenshots/pos-receipt-${testInfo.project.name}.png`, fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('7. Wholesale: Quotation -> Sales Order -> Invoice -> Payment', async ({}, testInfo) => {
    pageErrors = [];
    serverErrors = [];

    const customerName = await createSyntheticCustomer('WHL', '911400303');
    const supplierName = await createSyntheticSupplier('WHL', '911400304');
    const { sku, variantId } = await createSyntheticProductWithVariant({
      tag: 'WHL',
      cost: '600',
      retail: '1200',
      wholesale: '1000',
    });

    await receiveStockViaPurchaseOrderUI({
      supplierName,
      sku,
      qty: '6',
      cost: '600',
    });

    // Create Quotation (ETB, qty 3 -> 3 x 1,000 = 3,000 ETB)
    await page.goto('/app/wholesale');
    await pageHeader(page).getByRole('button', { name: /\+ New Quotation/i }).click();
    const qDlg = page.getByRole('dialog');
    await selectOptionContaining(qDlg.getByLabel(/^Customer/i), customerName);
    await selectOptionContaining(qDlg.getByLabel(/^Branch/i), BRANCH_NAME);
    await qDlg.getByLabel(/^Currency/i).selectOption('ETB');
    const varSel = qDlg.locator('select').filter({ hasText: /Select product variant/i }).first();
    await selectOptionContaining(varSel, sku);
    await qDlg.getByPlaceholder('Qty').fill('3');
    await qDlg.getByRole('button', { name: /Create Quotation/i }).click();
    await expect(qDlg).toHaveCount(0);

    const qRow = page.locator('tr', { hasText: customerName });
    await expect(qRow).toContainText(/DRAFT/i);
    await qRow.getByRole('button', { name: /^Send$/i }).click();
    await expect(qRow).toContainText(/SENT/i);

    // Convert Quotation -> Sales Order (reserves 3 units)
    const convertPromise = page.waitForResponse(
      (res) => res.url().includes('/convert') && res.request().method() === 'POST',
    );
    await qRow.getByRole('button', { name: /^Convert$/i }).click();
    const convertRes = await convertPromise;
    expect(convertRes.status()).toBe(201);
    const orderData = ((await convertRes.json()) as ApiEnvelope<SalesOrderRow>).data;

    // UI auto-switches to Sales Orders tab
    const ordRow = page.locator('tr', { hasText: orderData.orderRef });
    await expect(ordRow).toContainText(/CONFIRMED/i);

    const balReserved = await getBalance(variantId);
    expect(asNum(balReserved.onHandQty)).toBe(6);
    expect(asNum(balReserved.reservedQty)).toBe(3);
    expect(asNum(balReserved.available)).toBe(3);

    // Fulfill & Issue Invoice (dispatches stock -> onHand=3, reserved=0)
    await ordRow.getByRole('button', { name: /Fulfill & Invoice/i }).click();
    const fDlg = page.getByRole('dialog');
    await selectOptionContaining(fDlg.getByLabel(/Dispatch Warehouse/i), WAREHOUSE_NAME);
    const fulfillPromise = page.waitForResponse(
      (res) => res.url().includes('/fulfill') && res.request().method() === 'POST',
    );
    await fDlg.getByRole('button', { name: /Fulfill & Issue Invoice/i }).click();
    const fulfillRes = await fulfillPromise;
    expect(fulfillRes.status()).toBe(201);
    const invoiceData = ((await fulfillRes.json()) as ApiEnvelope<WholesaleInvoiceRow>).data;
    await expect(fDlg).toHaveCount(0);

    const balFulfilled = await getBalance(variantId);
    expect(asNum(balFulfilled.onHandQty)).toBe(3);
    expect(asNum(balFulfilled.reservedQty)).toBe(0);
    expect(asNum(balFulfilled.available)).toBe(3);
    const mvsWhl = await getMovements(variantId);
    expect(mvsWhl.some((m) => m.movementType === 'WHOLESALE_SALE' && asNum(m.quantity) === -3)).toBeTruthy();

    // UI auto-switches to Invoices tab -> Partial payment 1,000 -> Final payment 2,000
    const invRow = page.locator('tr', { hasText: invoiceData.invoiceNumber });
    await expect(invRow).toContainText(/3,000/);

    await invRow.getByRole('button', { name: /Record Payment/i }).click();
    const pDlg = page.getByRole('dialog');
    await pDlg.getByLabel(/^Amount/i).fill('1000');
    await pDlg.getByLabel(/^Reference/i).fill(`WPAY1-${stamp}`);
    await pDlg.getByRole('button', { name: /Save Payment/i }).click();
    await expect(pDlg).toHaveCount(0);
    await expect(invRow).toContainText(/Partial/i);

    await invRow.getByRole('button', { name: /Record Payment/i }).click();
    await pDlg.getByLabel(/^Amount/i).fill('2000');
    await pDlg.getByLabel(/^Reference/i).fill(`WPAY2-${stamp}`);
    await pDlg.getByRole('button', { name: /Save Payment/i }).click();
    await expect(pDlg).toHaveCount(0);
    await expect(invRow).toContainText(/PAID/i);

    const dbOrd = await apiGet<SalesOrderRow>(`/wholesale/orders/${orderData.id}`);
    expect(dbOrd.status).toBe('FULFILLED');
    const dbInv = await apiGet<WholesaleInvoiceRow>(`/wholesale/invoices/${invoiceData.id}`);
    expect(dbInv.status).toBe('PAID');
    expect(dbInv.currency).toBe('ETB');
    expect(asNum(dbInv.total)).toBe(3000);
    expect(asNum(dbInv.paidAmount)).toBe(3000);

    await page.screenshot({ path: `e2e/screenshots/wholesale-invoices-${testInfo.project.name}.png`, fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('8. Repair: Job -> Diagnosis -> Approval -> Parts -> Invoice -> Payment -> Close', async ({}, testInfo) => {
    pageErrors = [];
    serverErrors = [];

    const customerName = await createSyntheticCustomer('RPR', '911400404');
    const supplierName = await createSyntheticSupplier('RPR', '911400405');
    const { sku, variantId } = await createSyntheticProductWithVariant({
      tag: 'RPR',
      cost: '400',
      retail: '700',
      wholesale: '600',
    });

    await receiveStockViaPurchaseOrderUI({
      supplierName,
      sku,
      qty: '4',
      cost: '400',
    });

    // Create Repair Job Card (ETB)
    await page.goto('/app/repair');
    await pageHeader(page).getByRole('button', { name: /\+ New Repair Job/i }).click();
    const createDlg = page.getByRole('dialog');
    await selectOptionContaining(createDlg.getByLabel(/^Customer/i), customerName);
    await selectOptionContaining(createDlg.getByLabel(/^Branch/i), BRANCH_NAME);
    await createDlg.getByLabel(/Billing Currency/i).selectOption('ETB');
    await createDlg.getByLabel(/Device Brand/i).fill('Samsung');
    await createDlg.getByLabel(/Device Model/i).fill(`S24-${stamp}`);
    await createDlg.getByLabel(/Reported Fault/i).fill('Cracked display assembly needs replacement');
    const createJobPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/repair') && res.request().method() === 'POST',
    );
    await createDlg.getByRole('button', { name: /Create Job Card/i }).click();
    const jobRes = await createJobPromise;
    expect(jobRes.status()).toBe(201);
    const createdJob = ((await jobRes.json()) as ApiEnvelope<RepairJobDetail>).data;

    // RepairPage auto-opens the Manage Job modal
    const dlg = page.getByRole('dialog');
    await expect(dlg).toContainText(createdJob.jobNumber);

    // Diagnosis + Labour charge 500 ETB -> Customer approval
    await dlg.getByLabel(/Diagnosis Notes/i).fill('OLED panel fractured, replace screen module');
    await dlg.getByLabel(/Labour Charge/i).fill('500');
    await dlg.getByRole('button', { name: /Save Diagnosis & Request Approval/i }).click();
    await expect(dlg).toContainText(/Awaiting Approval/i);

    await dlg.getByRole('button', { name: /^Approve$/i }).click();
    await expect(dlg).toContainText(/Approved/i);
    await expect(dlg.getByRole('button', { name: /Reserve Part/i })).toBeVisible();

    // Reserve 1 spare part -> wait for real POST /parts/reserve + Parts Movement History (1)
    await selectOptionContaining(dlg.getByLabel(/Part Variant/i), sku);
    await selectOptionContaining(dlg.getByLabel(/^Warehouse/i), WAREHOUSE_NAME);
    await dlg.getByLabel(/^Qty/i).fill('1');
    const reservePromise = page.waitForResponse(
      (res) => res.url().includes('/parts/reserve') && res.request().method() === 'POST',
    );
    await dlg.getByRole('button', { name: /Reserve Part/i }).click();
    expect((await reservePromise).status()).toBe(201);
    await expect(dlg).toContainText(/Parts Movement History \(1\)/i);
    await expect(dlg.getByRole('button', { name: /Consume Part/i })).toBeVisible();

    const balResv = await getBalance(variantId);
    expect(asNum(balResv.onHandQty)).toBe(4);
    expect(asNum(balResv.repairResvQty)).toBe(1);
    expect(asNum(balResv.available)).toBe(3);

    // Consume 1 spare part -> wait for real POST /parts/consume + UI update (do not match the pre-existing "IN REPAIR" button)
    const consumePromise = page.waitForResponse(
      (res) => res.url().includes('/parts/consume') && res.request().method() === 'POST',
    );
    await dlg.getByRole('button', { name: /Consume Part/i }).click();
    expect((await consumePromise).status()).toBe(201);
    await expect(dlg).toContainText(/Parts Movement History \(2\)/i);
    await expect(dlg.getByRole('button', { name: /QUALITY CHECK/i })).toBeVisible();

    const balConsumed = await getBalance(variantId);
    expect(asNum(balConsumed.onHandQty)).toBe(3);
    expect(asNum(balConsumed.repairResvQty)).toBe(0);
    expect(asNum(balConsumed.available)).toBe(3);
    const mvsRpr = await getMovements(variantId);
    expect(mvsRpr.some((m) => m.movementType === 'REPAIR_PARTS_CONSUMPTION' && asNum(m.quantity) === -1)).toBeTruthy();

    // Advance status -> QUALITY CHECK -> READY FOR COLLECTION
    await dlg.getByRole('button', { name: /QUALITY CHECK/i }).click();
    await expect(dlg.getByRole('button', { name: /READY FOR COLLECTION/i })).toBeVisible();
    await dlg.getByRole('button', { name: /READY FOR COLLECTION/i }).click();
    await expect(dlg.getByRole('button', { name: /Generate Repair Invoice/i })).toBeVisible();

    // Generate Repair Invoice (400 part + 500 labour = 900 ETB)
    await dlg.getByRole('button', { name: /Generate Repair Invoice/i }).click();
    await expect(dlg).toContainText(/RPI-/i);
    await expect(dlg).toContainText(/900\.00/);

    // Full payment: 900 ETB
    await dlg.getByLabel(/^Amount/i).fill('900');
    await dlg.getByRole('button', { name: /^Pay$/i }).click();
    await expect(dlg.getByRole('button', { name: /Close & Mark Collected/i })).toBeVisible();

    // Close & mark collected
    const closePromise = page.waitForResponse(
      (res) => res.url().includes('/close') && res.request().method() === 'POST',
    );
    await dlg.getByRole('button', { name: /Close & Mark Collected/i }).click();
    expect((await closePromise).status()).toBe(201);
    await expect(dlg.getByRole('button', { name: /Close & Mark Collected/i })).toHaveCount(0);
    await expect(dlg).toContainText(/Collected/i);

    const dbJob = await apiGet<RepairJobDetail>(`/repair/${createdJob.id}`);
    expect(dbJob.status).toBe('COLLECTED');
    expect(dbJob.currency).toBe('ETB');
    expect(dbJob.parts.some((p) => p.movementType === 'RESERVATION' && asNum(p.quantity) === 1)).toBeTruthy();
    expect(dbJob.parts.some((p) => p.movementType === 'CONSUMPTION' && asNum(p.quantity) === 1)).toBeTruthy();
    expect(dbJob.invoices.length).toBe(1);
    expect(asNum(dbJob.invoices[0].partsTotal)).toBe(400);
    expect(asNum(dbJob.invoices[0].labourCharge)).toBe(500);
    expect(asNum(dbJob.invoices[0].total)).toBe(900);
    expect(asNum(dbJob.invoices[0].paidAmount)).toBe(900);
    expect(dbJob.invoices[0].status).toBe('PAID');

    await page.screenshot({ path: `e2e/screenshots/repair-collected-${testInfo.project.name}.png`, fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
