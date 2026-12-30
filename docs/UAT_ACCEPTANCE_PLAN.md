# EIMS Phase 7 — User Acceptance Testing (UAT) Plan & Evidence Matrix

> **Rules:** Use synthetic test records and isolated staging / `eims_acceptance_test` only. **Never** use real customer data or real payments. Formal business acceptance requires sign-off by the authorized project owner.

---

## Workflow Matrix (All 17 Required Business Areas)

| # | Workflow | Preconditions | Key Steps | Expected Result | Automated Evidence | Manual Staging UAT |
|---|---|---|---|---|---|---|
| 1 | Authentication & RBAC | Seeded role accounts | Login, bad password, refresh cookie, logout, `AUDITOR` attempts `purchasing:pay` | 401/403 enforced; token rotation; `AUDITOR` strictly read-only | Jest (`auth.*`, `rbac.guard.spec.ts`, `role-catalog.spec.ts`) + Vitest (`App.auth.test.tsx`, `authRefresh.test.ts`) **PASS** | **PENDING** |
| 2 | Branch & Warehouse Isolation | Two branches (`B1`, `B2`), scoped user assigned only `B1` | Query/fetch/mutate `B2` records by ID & filter across sales, wholesale, repair, inventory, purchasing, reports, branches | `403 Forbidden` on `B2`; `B1` lists auto-scoped | Jest (`branch-scope.util.spec.ts`, `reports.service.spec.ts`, `branches.service.spec.ts`) **PASS** | **PENDING** |
| 3 | Product Management | Admin/manager session | Create category, brand, product, variant, barcode, upload PNG/WEBP, archive | Saved cleanly; invalid magic-bytes rejected; publish requires `products:publish` | Jest (`products.*`, `product-image.util.spec.ts`) + Vitest (`ProductImageField.test.tsx`) **PASS** | **PENDING** |
| 4 | Inventory Management | Two warehouses, seeded stock | Balance view, adjustment, low-stock alert, stock count submit/approve, transfer dispatch/receive/cancel | Append-only `stock_movements`; balances match ledger; no negative stock | Jest (`inventory.*`) **PASS** | **PENDING** |
| 5 | Purchasing & Suppliers | Supplier + product variant | PO create → submit → approve → receive → supplier invoice → payment → supplier return | Stock increments on receipt, deducts on return; AP updates accurately | Jest (`purchasing.*`, `suppliers.service.spec.ts`) **PASS** (prior M9 E2E passed on base) | **PENDING** |
| 6 | Retail POS Sales | Stocked warehouse + cashier | Select product → cart → checkout → void/return | Stock deducted atomically; receipt generated; void reverses stock | Jest (`sales.*`) **PASS** (prior M9 E2E passed on base) | **PENDING** |
| 7 | Wholesale Sales | Wholesale customer + credit limit | Quotation → send → convert to order → fulfill/invoice → payment → credit note | Stock reserved then deducted; credit limits enforced per currency | Jest (`wholesale.*`) **PASS** (prior M9 E2E passed on base) | **PENDING** |
| 8 | Repair Intake & Completion | Technician + spare parts | Intake → diagnose → approve → reserve/consume parts → invoice → payment → close | Parts reserved/consumed accurately; status transitions enforced | Jest (`repair.*`) **PASS** (prior M9 E2E passed on base) | **PENDING** |
| 9 | Customer Management | Manager/sales account | Create retail/wholesale customer, edit ETB & USD credit limits, reject negative limit, archive | Separate ETB/USD limits preserved; negative rejected | Jest (`customers.service.spec.ts`) + Vitest (`CustomersPage.test.tsx`) **PASS** | **PENDING** |
| 10 | Supplier Management | Purchasing account | Create, edit, list, archive supplier | Active/archived state persisted; audited | Jest (`suppliers.service.spec.ts`) **PASS** | **PENDING** |
| 11 | Reporting & Profitability | Multi-channel transactions | Open dashboard, sales/wholesale/repair/purchasing/inventory/profitability/balances reports | Live DB figures; branch-scoped; immutable cost snapshots respected | Jest (`reports.*`) + Vitest (`DashboardPage.test.tsx`, `SalesReportPage.test.tsx`) **PASS** | **PENDING** |
| 12 | USD & ETB Handling | Both ETB and USD rows | Mix ETB + USD transactions across channels; view reports & customer limits | Never sums ETB + USD together; Online Store strictly ETB-only | Jest (`currency.util.spec.ts`, `historical-currency.spec.ts`, `multi-currency-completeness.spec.ts`) + Vitest (`currency.test.ts`) **PASS** | **PENDING** |
| 13 | Accounting & Stock Movements | Completed transactions | Inspect `stock_movements`, `unitCostSnapshot`, `audit_logs`, reconciliation totals | Zero mutations/deletes on ledgers; totals reconcile | Jest (`inventory.reconciliation.spec.ts`, `reports.reconciliation.spec.ts`) **PASS** | **PENDING** |
| 14 | Receipt Printing (CSP) | Completed POS sale in browser behind Nginx CSP | Open receipt popup; click Print button | Prints cleanly with zero CSP `script-src` violation & HTML escaped | Vitest (`receiptPrint.test.ts`) **PASS** | **PENDING (under live Nginx CSP)** |
| 15 | Online Store Disabled by Default | Default `onlineStoreEnabled != 'true'` | Visit `/shop`, call catalog/cart/checkout/Chapa endpoints | UI paused/unpublished; APIs fail closed | Jest (`storefront.security.spec.ts`, `storefront.gaps.spec.ts`) **PASS** (PR #3 adds full fail-closed hardening) | **PENDING** |
| 16 | Chapa Payment (Sandbox) | Authorized sandbox keys + isolated staging | Initiate ETB payment, verify HMAC raw-body webhook, replay duplicate, mismatch amount/currency | Valid verified event confirms once; bad sig/amount/currency/replay rejected | Jest unit mocks **PASS** | **BLOCKED (sandbox creds not authorized)** |
| 17 | Staff Permissions & Audit Trails | Admin + non-admin users | Create/deactivate user, assign roles, view `/reports/audit` | Sessions revoked on deactivate; actions captured in immutable `audit_logs` | Jest (`users.service.spec.ts`, `roles.service.spec.ts`, `reports.service.spec.ts`) **PASS** | **PENDING** |

---

## Business Acceptance Sign-Off

| Role | Name | Decision | Signature / Date |
|---|---|---|---|
| Project Owner / Business Sponsor | _TBD_ | Pending UAT execution | _TBD_ |
| Operations / Branch Manager | _TBD_ | Pending UAT execution | _TBD_ |
| Finance / Auditor Lead | _TBD_ | Pending `OD-001`, `OD-006`, & `AUD-01` DB sync | _TBD_ |
| Security / DevOps Lead | _TBD_ | Pending PR #3 merge, staging Docker/TLS/backup drill | _TBD_ |
