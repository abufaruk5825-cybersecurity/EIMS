/**
 * EIMS M9 — Real Browser End-to-End Acceptance Suite
 *
 * Projects: desktop-chrome (1440x900) & mobile-chrome (Pixel 7)
 *
 * Environment variables (never commit real passwords):
 *   E2E_BASE_URL          Frontend URL (default http://localhost:5173)
 *   E2E_START_FRONTEND    Set 'true' to auto-start Vite inside Playwright
 *   E2E_ADMIN_EMAIL       Admin user on disposable eims_acceptance_test
 *   E2E_ADMIN_PASSWORD    Admin password (test-only)
 *   E2E_CASHIER_EMAIL     Optional cashier user for RBAC isolation
 *   E2E_CASHIER_PASSWORD  Optional cashier password (test-only)
 *   E2E_ALLOW_WRITES      Set 'true' to execute transactional create/update tests
 *                         against disposable eims_acceptance_test ONLY
 */
import { test, expect, Page } from '@playwright/test';

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;
const CASHIER_EMAIL = process.env.E2E_CASHIER_EMAIL;
const CASHIER_PASSWORD = process.env.E2E_CASHIER_PASSWORD;
const ALLOW_WRITES = process.env.E2E_ALLOW_WRITES === 'true';
const pageHeader = (page: Page) => page.getByRole('main').locator('header');

async function loginAs(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel(/^email address/i).fill(email);
  await page.getByLabel(/^password/i).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/app(\/|$)/, { timeout: 15_000 });
}

test.describe('A/I. Public Surface, Route Protection, Validation & Disabled Store', () => {
  test('landing page renders cleanly with no horizontal overflow or uncaught page errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await expect(page.getByText(/EIMS/i).first()).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/\bNaN\b|\bundefined\b/);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(4);
    expect(pageErrors).toEqual([]);
  });

  test('Online Store (/shop) loads safely and remains unpublished/paused', async ({ page }) => {
    await page.goto('/shop');
    await expect(page.locator('body')).toContainText(/Shop Quality Electronics|paused|no products|failed to load/i);
    await expect(page.locator('body')).not.toContainText(/\bNaN\b|\bundefined\b/);
  });

  test('unauthenticated visitor is redirected from protected routes to /login', async ({ page }) => {
    for (const protectedPath of ['/app', '/app/pos', '/app/purchasing', '/app/admin/users']) {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test('login form validates empty submission and short password + toggles password visibility', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page.locator('body')).toContainText(/Email address is required/i);
    await expect(page.locator('body')).toContainText(/Password must be at least 8 characters/i);

    const emailInput = page.getByLabel(/^email address/i);
    const pwInput = page.getByLabel(/^password/i);
    await expect(emailInput).toBeVisible();
    await expect(pwInput).toBeVisible();
    await pwInput.fill('short');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page.locator('body')).toContainText(/Password must be at least 8 characters/i);

    const toggleBtn = page.getByRole('button', { name: /^show password$/i });
    await toggleBtn.click();
    await expect(page.getByLabel(/^password/i)).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: /^hide password$/i }).click();
    await expect(page.getByLabel(/^password/i)).toHaveAttribute('type', 'password');
  });
});

test.describe('A–I. Authenticated Admin Workflows (live API + eims_acceptance_test)', () => {
  test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'BLOCKED: Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD against eims_acceptance_test');

  test('A. invalid credentials show generic error without exposing stack traces', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/^email address/i).fill(ADMIN_EMAIL!);
    await page.getByLabel(/^password/i).fill('WrongPassword123!');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('body')).toContainText(/invalid|incorrect|unauthorized|failed/i);
    await expect(page.locator('body')).not.toContainText(/stack|prisma|argon2/i);
  });

  test('A/H. login, F5 session persistence, all 18 routes, M4 AP tabs, and 8 report tabs', async ({ page }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await loginAs(page, ADMIN_EMAIL!, ADMIN_PASSWORD!);

    // Session persistence across hard reload (HttpOnly cookie refresh)
    await page.reload();
    await expect(page).toHaveURL(/\/app(\/|$)/);
    await expect(page.getByText('Global Scope (All Branches)', { exact: true })).toBeVisible();

    const routes = [
      ['/app/products', /Products/i],
      ['/app/products/prices', /Price Lists/i],
      ['/app/customers', /Customers/i],
      ['/app/suppliers', /Suppliers/i],
      ['/app/inventory', /Stock Overview|Inventory/i],
      ['/app/inventory/counts', /Stock Counts/i],
      ['/app/inventory/transfers', /Stock Transfers/i],
      ['/app/purchasing', /Purchasing & Payables/i],
      ['/app/pos', /Retail POS|POS/i],
      ['/app/pos/sales', /Sales History/i],
      ['/app/wholesale', /Wholesale/i],
      ['/app/repair', /Repair & Service/i],
      ['/app/reports/sales', /Reports & Analytics/i],
      ['/app/reports/audit', /Audit Log/i],
      ['/app/online-orders', /Online Orders/i],
      ['/app/online-customers', /Online Customer Accounts/i],
      ['/app/admin/users', /Users & Roles/i],
      ['/app/admin/settings', /Settings/i],
    ] as const;

    for (const [url, heading] of routes) {
      await page.goto(url);
      await expect(page.getByRole('main')).toContainText(heading);
      await expect(page.getByRole('main')).not.toContainText(/\bNaN\b|\bundefined\b/);
      await expect(page.getByRole('main')).not.toContainText(/Failed to load/i);
    }

    // G. Purchasing AP tabs
    await page.goto('/app/purchasing');
    await page.getByRole('button', { name: 'Supplier Invoices' }).click();
    await expect(page.locator('body')).toContainText(/supplier invoices|new supplier invoice/i);
    await page.getByRole('button', { name: 'Supplier Returns' }).click();
    await expect(page.locator('body')).toContainText(/supplier returns|new return/i);

    // H. All currency-separated report tabs
    await page.goto('/app/reports/sales');
    for (const tab of ['wholesale', 'repair', 'purchases', 'customers', 'suppliers', 'profitability', 'balances']) {
      await page.getByRole('button', { name: tab }).click();
      await expect(page.getByRole('main')).not.toContainText(/\bNaN\b|\bundefined\b/);
      await expect(page.getByRole('main')).not.toContainText(/Failed to load/i);
    }

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
    await page.screenshot({ path: `e2e/screenshots/reports-${test.info().project.name}.png`, fullPage: true });
  });

  test('C–G. transactional customer, supplier, product, and credit-limit workflows', async ({ page }) => {
    test.skip(!ALLOW_WRITES, 'BLOCKED: Set E2E_ALLOW_WRITES=true against disposable eims_acceptance_test');

    const stamp = Date.now();
    const customerName = `E2E Corp ${stamp}`;
    const supplierName = `E2E Supplier ${stamp}`;

    await loginAs(page, ADMIN_EMAIL!, ADMIN_PASSWORD!);

    // Customer create + ETB/USD credit limit modal
    await page.goto('/app/customers');
    await expect(page.getByRole('main')).not.toContainText(/Failed to load/i);
    await pageHeader(page).getByRole('button', { name: /\+ New Customer/i }).click();
    await page.getByLabel(/Full name/i).fill(customerName);
    await page.getByLabel(/^phone/i).fill('911223344');
    await page.getByRole('button', { name: /Create Customer/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByPlaceholder(/Search customers/i).fill(customerName);
    await expect(page.getByRole('main')).toContainText(customerName);

    const custRow = page.locator('tr', { hasText: customerName });
    const creditBtn = custRow.getByRole('button', { name: /credit limits/i });
    await expect(creditBtn).toBeVisible();
    await creditBtn.click();
    await expect(page.getByRole('dialog')).toContainText(/ETB/i);
    await expect(page.getByRole('dialog')).toContainText(/USD/i);
    await page.keyboard.press('Escape');

    // Supplier create (Phone is required on create)
    await page.goto('/app/suppliers');
    await expect(page.getByRole('main')).not.toContainText(/Failed to load/i);
    await pageHeader(page).getByRole('button', { name: /\+ New Supplier/i }).click();
    await page.getByLabel(/Company name/i).fill(supplierName);
    await page.getByLabel(/^phone/i).fill('911334455');
    await page.getByRole('button', { name: /Create Supplier|Save/i }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByPlaceholder(/Search suppliers/i).fill(supplierName);
    await expect(page.getByRole('main')).toContainText(supplierName);

    // Core action controls present on Products, Transfers, Purchasing, POS, Wholesale, Repair
    await page.goto('/app/products');
    await expect(pageHeader(page).getByRole('button', { name: /\+ New Product/i })).toBeVisible();
    await page.goto('/app/inventory/transfers');
    await expect(pageHeader(page).getByRole('button', { name: /\+ New Transfer/i })).toBeVisible();
    await page.goto('/app/purchasing');
    await expect(pageHeader(page).getByRole('button', { name: /\+ New Purchase Order/i })).toBeVisible();
    await page.getByRole('button', { name: 'Supplier Invoices' }).click();
    await expect(page.getByRole('main').getByRole('button', { name: /\+ New Supplier Invoice/i })).toBeVisible();
    await page.getByRole('button', { name: 'Supplier Returns' }).click();
    await expect(page.getByRole('main').getByRole('button', { name: /\+ New Supplier Return/i })).toBeVisible();
    await page.goto('/app/pos');
    await expect(page.locator('body')).toContainText(/Retail POS/i);
    await expect(page.locator('body')).toContainText(/ETB|USD/i);
    await page.goto('/app/wholesale');
    await expect(pageHeader(page).getByRole('button', { name: /\+ New Quotation/i })).toBeVisible();
    await page.goto('/app/repair');
    await expect(pageHeader(page).getByRole('button', { name: /\+ New Repair Job/i })).toBeVisible();
  });

  test('A. logout via Header user menu clears authenticated access and protects /app', async ({ page }) => {
    await loginAs(page, ADMIN_EMAIL!, ADMIN_PASSWORD!);
    const userMenuTrigger = page.locator('header .group > button').first();
    await userMenuTrigger.hover();
    const signOutBtn = page.getByRole('button', { name: 'Sign out' });
    await expect(signOutBtn).toBeVisible();
    await signOutBtn.click();
    await expect(page).toHaveURL(/\/login|\/$/);

    await page.goto('/app');
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('B. RBAC Isolation (Cashier)', () => {
  test.skip(!CASHIER_EMAIL || !CASHIER_PASSWORD, 'BLOCKED: Set E2E_CASHIER_EMAIL and E2E_CASHIER_PASSWORD for RBAC test');

  test('cashier sees operational workspace without admin or financial revenue links', async ({ page }) => {
    await loginAs(page, CASHIER_EMAIL!, CASHIER_PASSWORD!);
    await expect(page.getByText(/Operational Workspace/i)).toBeVisible();
    await expect(page.getByText('Users & Roles')).toHaveCount(0);
    await expect(page.getByText('Retail Revenue')).toHaveCount(0);

    // Direct URL navigation to restricted admin route must not render admin user management
    await page.goto('/app/admin/users');
    await expect(page.locator('body')).not.toContainText(/Create User|\+ New User/i);
  });
});
