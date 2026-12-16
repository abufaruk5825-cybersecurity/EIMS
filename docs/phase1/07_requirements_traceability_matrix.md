# EIMS — Requirements Traceability Matrix (RTM)
**Version:** 1.1  
**Status:** Skeleton — Populated as requirements are confirmed  
**Last Updated:** 2025-07

---

## Column Definitions

| Column | Meaning |
|--------|---------|
| Req ID | Unique requirement identifier |
| Operation | Retail / Wholesale / Repair / Shared |
| User Story | As a [role], I need to [action] so that [outcome] |
| Priority | Must / Should / Could / Out |
| Business Rule(s) | BR-xxx references |
| Feature ID(s) | F-xxx references from MVP Scope Register |
| Screens / Pages | UI pages this requirement touches |
| API Endpoint(s) | Backend endpoints required |
| Data Entity / Table | Database entities involved |
| Permission Required | Role(s) that can perform this action |
| Acceptance Criteria | How we verify this is done correctly |
| Test Coverage | Unit / Integration / E2E |
| Status | Not Started / In Progress / Implemented / Tested / Accepted / Deferred |
| Customer Approved | Yes / No / Pending |

---

## Shared Platform Requirements

| Req ID | Operation | User Story | Priority | Business Rule(s) | Feature ID(s) | Screens | API Endpoint(s) | Data Entity | Permission | Acceptance Criteria | Test | Status | Approved |
|--------|-----------|-----------|----------|-----------------|--------------|---------|----------------|-------------|------------|--------------------|----|--------|---------|
| REQ-001 | Shared | As any user, I need to log in securely so I can access only the functions my role permits | Must | BR-070, BR-072 | F-001, F-002 | Login page | POST /api/v1/auth/login | users, sessions | All roles | Login succeeds with valid credentials; fails safely with invalid; account locked after N failed attempts | Unit, Integration, E2E | Not Started | Pending |
| REQ-002 | Shared | As an admin, I need to create and manage user accounts and assign roles so that staff can access the system | Must | BR-068, BR-070 | F-001, F-002 | Users management | POST/PUT /api/v1/users | users, roles, role_assignments | R-01 | Admin can create user, assign role, deactivate user; deactivated user cannot log in | Unit, Integration | Not Started | Pending |
| REQ-003 | Shared | As a user, I need to recover my account if I forget my password | Must | BR-068 | F-005 | Forgot password | POST /api/v1/auth/forgot-password, POST /api/v1/auth/reset-password | users | All roles | Password reset link sent to registered email; link expires; new password must meet complexity rules | Integration, E2E | Not Started | Pending |
| REQ-004 | Shared | As any user, I need a dashboard showing the metrics relevant to my role | Should | BR-070 | F-006 | Dashboard | GET /api/v1/dashboard | Multiple (read) | Per role | Dashboard shows only real data from backend; role-specific cards; empty state shown when no data | Integration, E2E | Not Started | Pending |
| REQ-005 | Shared | As an admin, I need to configure system settings (currency, timezone, tax) so that the system matches business rules | Must | BR-061, BR-063, BR-064 | F-007 | System settings | GET/PUT /api/v1/settings | settings | R-01 | Settings saved; reflected immediately in tax calculations and timestamp display | Integration | Not Started | Pending |

---

## Product Catalog Requirements

| Req ID | Operation | User Story | Priority | Business Rule(s) | Feature ID(s) | Screens | API Endpoint(s) | Data Entity | Permission | Acceptance Criteria | Test | Status | Approved |
|--------|-----------|-----------|----------|-----------------|--------------|---------|----------------|-------------|------------|--------------------|----|--------|---------|
| REQ-010 | Shared | As a purchasing officer, I need to create products with categories, brands, variants, SKUs, and barcodes so that all operations can reference them | Must | BR-001 to BR-009 | F-011 to F-018 | Products list, Product create/edit | POST/PUT /api/v1/products | products, variants, barcodes, categories, brands | R-01, R-05 | Product created with unique SKU; duplicate SKU rejected; variant created with own stock balance | Unit, Integration, E2E | Not Started | Pending |
| REQ-011 | Shared | As a user, I need to search for products by name, SKU, or barcode so that I can find them quickly during sales and receiving | Must | BR-001 | F-011, F-015 | Products list, POS | GET /api/v1/products?search= | products, variants, barcodes | All operational roles | Search returns correct results; barcode scan lookup works; no product from another branch visible if branch-scoped | Integration, E2E | Not Started | Pending |
| REQ-012 | Shared | As an admin, I need to deactivate a product without deleting it so that historical records are preserved | Must | BR-002, BR-003 | F-011 | Product detail | PATCH /api/v1/products/:id/archive | products | R-01, R-05 | Archived product cannot be added to new sales; appears in historical records; reactivatable | Integration | Not Started | Pending |
| REQ-013 | Shared | As a purchasing officer, I need to manage retail and wholesale price lists so that the correct price is applied per operation | Must | BR-038 | F-021 | Price lists | POST/PUT /api/v1/price-lists | price_lists, price_list_items | R-01, R-05, R-10 | Retail sale uses retail price; wholesale sale uses wholesale price; override requires authorization | Unit, Integration | Not Started | Pending |

---

## Inventory Requirements

| Req ID | Operation | User Story | Priority | Business Rule(s) | Feature ID(s) | Screens | API Endpoint(s) | Data Entity | Permission | Acceptance Criteria | Test | Status | Approved |
|--------|-----------|-----------|----------|-----------------|--------------|---------|----------------|-------------|------------|--------------------|----|--------|---------|
| REQ-020 | Shared | As an inventory controller, I need to view current stock levels by product, variant, and warehouse | Must | BR-011, BR-014 | F-035, F-036 | Inventory view | GET /api/v1/inventory | stock_balances, stock_movements | R-01, R-02, R-03, R-04 | Correct on-hand, reserved, and available quantities shown; updates after each transaction | Integration, E2E | Not Started | Pending |
| REQ-021 | Shared | As an inventory controller, I need to perform a stock count and record variances so they can be approved and adjusted | Must | BR-016, BR-017 | F-040 | Stock count | POST /api/v1/stock-counts | stock_counts, stock_movements | R-03, R-04 | Count records expected/counted/variance; adjustment movement created on approval; original movements preserved | Integration, E2E | Not Started | Pending |
| REQ-022 | Shared | As an inventory controller, I need to create stock adjustments with a reason code so that any manual correction is traceable | Must | BR-015, BR-016 | F-039 | Stock adjustment | POST /api/v1/inventory/adjustments | stock_movements | R-03, R-04 (with approval) | Adjustment requires reason; above-threshold requires approver; movement created in ledger | Integration | Not Started | Pending |
| REQ-023 | Repair | As the system, I need to deduct repair parts from shared inventory when they are recorded as consumed on a job card | Must | BR-018, BR-048 | F-044, F-093 | Repair job card | POST /api/v1/repair-jobs/:id/parts | stock_movements, repair_job_parts | R-08 | Parts consumption movement type = REPAIR_PARTS_CONSUMPTION; available-to-sell decreases correctly | Unit, Integration | Not Started | Pending |

---

## Purchasing Requirements

| Req ID | Operation | User Story | Priority | Business Rule(s) | Feature ID(s) | Screens | API Endpoint(s) | Data Entity | Permission | Acceptance Criteria | Test | Status | Approved |
|--------|-----------|-----------|----------|-----------------|--------------|---------|----------------|-------------|------------|--------------------|----|--------|---------|
| REQ-030 | Shared | As a purchasing officer, I need to create a purchase order against a supplier so that I can formally procure stock | Must | BR-022, BR-023 | F-047, F-048 | PO create/list | POST /api/v1/purchase-orders | purchase_orders, purchase_order_items | R-05 | PO created in Draft state; stock not affected until goods are received | Integration | Not Started | Pending |
| REQ-031 | Shared | As an inventory controller, I need to receive goods against a PO so that stock is increased accurately | Must | BR-022, BR-024, BR-025 | F-049, F-050 | Goods receiving | POST /api/v1/purchase-orders/:id/receive | purchase_receipts, stock_movements | R-04, R-05 | Stock increases only for accepted quantities; damaged goods go to DAMAGED state; partial receipt leaves PO open | Integration, E2E | Not Started | Pending |

---

## Retail Sales Requirements

| Req ID | Operation | User Story | Priority | Business Rule(s) | Feature ID(s) | Screens | API Endpoint(s) | Data Entity | Permission | Acceptance Criteria | Test | Status | Approved |
|--------|-----------|-----------|----------|-----------------|--------------|---------|----------------|-------------|------------|--------------------|----|--------|---------|
| REQ-040 | Retail | As a cashier, I need to process a retail sale by searching for products, adding them to a cart, and accepting payment | Must | BR-029, BR-030, BR-033, BR-037 | F-056 to F-064 | POS / Sale screen | POST /api/v1/sales | sales, sale_items, payments, stock_movements | R-06 | Sale completes atomically; stock reduced; payment recorded; receipt generated; no negative stock | Unit, Integration, E2E, Concurrency | Not Started | Pending |
| REQ-041 | Retail | As a cashier, I need to process a walk-in sale without selecting a named customer | Must | BR-034 | F-073 | POS | POST /api/v1/sales (anonymous customer) | sales | R-06 | Walk-in sale completes; linked to a system walk-in customer or null customer reference | Integration | Not Started | Pending |
| REQ-042 | Retail | As a manager, I need to authorize above-threshold discounts so that unauthorized discounts are prevented | Should | BR-031, BR-032 | F-058 | POS, approval modal | POST /api/v1/sales/discount-approval | sales, audit_events | R-03 | Discount above threshold blocked for cashier; manager approval unlocks it; logged in audit trail | Integration | Not Started | Pending |
| REQ-043 | Retail | As a manager, I need to process a retail return and decide what happens to the returned stock | Must | BR-054 to BR-059 | F-067 | Returns screen | POST /api/v1/returns | returns, stock_movements, payments | R-03 | Return references original sale; condition inspection captured; stock routed correctly; refund or exchange processed | Integration, E2E | Not Started | Pending |

---

## Wholesale Sales Requirements

| Req ID | Operation | User Story | Priority | Business Rule(s) | Feature ID(s) | Screens | API Endpoint(s) | Data Entity | Permission | Acceptance Criteria | Test | Status | Approved |
|--------|-----------|-----------|----------|-----------------|--------------|---------|----------------|-------------|------------|--------------------|----|--------|---------|
| REQ-050 | Wholesale | As a wholesale rep, I need to create a quotation for a business customer with wholesale pricing | Must | BR-038, BR-039 | F-074 to F-078 | Quotation create | POST /api/v1/quotations | quotations, quotation_items | R-07 | Quotation uses wholesale price tier; stock not reserved; PDF/download available | Integration | Not Started | Pending |
| REQ-051 | Wholesale | As a wholesale rep, I need to convert an accepted quotation into a confirmed sales order | Must | BR-040 | F-077 | Sales order | POST /api/v1/sales-orders (from quotation) | sales_orders, stock_reservations | R-07 | Conversion creates sales order; stock reserved; available-to-sell decreases | Integration | Not Started | Pending |
| REQ-052 | Wholesale | As a wholesale rep, I need to issue a formal tax invoice when goods are dispatched | Must | BR-043, BR-065, BR-067 | F-082 | Invoice | POST /api/v1/wholesale-invoices | invoices, invoice_items, stock_movements | R-07 | Invoice generated with unique number; stock reduced; snapshot of prices preserved; invoice immutable | Integration, E2E | Not Started | Pending |

---

## Repair and Service Requirements

| Req ID | Operation | User Story | Priority | Business Rule(s) | Feature ID(s) | Screens | API Endpoint(s) | Data Entity | Permission | Acceptance Criteria | Test | Status | Approved |
|--------|-----------|-----------|----------|-----------------|--------------|---------|----------------|-------------|------------|--------------------|----|--------|---------|
| REQ-060 | Repair | As service desk staff, I need to create a repair job card capturing the customer, device, fault, and physical condition | Must | BR-045, BR-046 | F-087, F-088 | Job card create | POST /api/v1/repair-jobs | repair_jobs, customers | R-09 | Job card created with unique number; all required fields captured; linked to customer record | Integration, E2E | Not Started | Pending |
| REQ-061 | Repair | As a technician, I need to record my diagnosis and the parts required for a repair | Must | BR-049 | F-089, F-091 | Job card detail | PUT /api/v1/repair-jobs/:id/diagnosis | repair_jobs, repair_job_parts | R-08 | Diagnosis recorded; parts listed from product catalog; estimate calculable | Integration | Not Started | Pending |
| REQ-062 | Repair | As a technician, I need to record parts consumed during the repair, deducting them from shared inventory | Must | BR-018, BR-048 | F-093 | Job card — parts | POST /api/v1/repair-jobs/:id/parts-consumed | stock_movements, repair_job_parts | R-08 | Parts consumption deducted from inventory atomically; movement type = REPAIR_PARTS_CONSUMPTION | Unit, Integration | Not Started | Pending |
| REQ-063 | Repair | As service desk staff, I need to generate a repair invoice for parts and labour and record the customer's payment | Must | BR-047, BR-052 | F-096, F-097 | Repair invoice | POST /api/v1/repair-invoices | repair_invoices, payments | R-09 | Invoice itemizes parts + labour; payment recorded; job card closed on completion | Integration, E2E | Not Started | Pending |

---

## Reporting Requirements

| Req ID | Operation | User Story | Priority | Business Rule(s) | Feature ID(s) | Screens | API Endpoint(s) | Data Entity | Permission | Acceptance Criteria | Test | Status | Approved |
|--------|-----------|-----------|----------|-----------------|--------------|---------|----------------|-------------|------------|--------------------|----|--------|---------|
| REQ-070 | Shared | As a manager, I need a stock on hand report filtered by warehouse and product category | Must | BR-011, BR-014 | F-104 | Reports — Stock | GET /api/v1/reports/stock-on-hand | stock_balances | R-01, R-02, R-03, R-04 | Report shows current quantities; reconciles to stock movement ledger; export to CSV available | Integration | Not Started | Pending |
| REQ-071 | Shared | As an auditor, I need a full stock movement report for a date range so I can verify every stock change | Must | BR-012, BR-068 | F-105 | Reports — Movements | GET /api/v1/reports/stock-movements | stock_movements | R-01, R-02, R-11 | All movements shown with source document, actor, type, quantity, timestamp | Integration | Not Started | Pending |
| REQ-072 | Shared | As an accountant, I need a sales report covering retail, wholesale, and repair revenue separately | Must | — | F-108, F-109, F-110 | Reports — Sales | GET /api/v1/reports/sales | sales, wholesale_invoices, repair_invoices | R-01, R-02, R-10 | Revenue broken down by operation type; date and branch filters; totals reconcile to transactions | Integration | Not Started | Pending |

---

## Summary

| Status | Count |
|--------|-------|
| Not Started | All |
| In Progress | 0 |
| Implemented | 0 |
| Tested | 0 |
| Accepted | 0 |
| Deferred | 0 |

> This RTM will be expanded as customer decisions resolve pending requirements. All requirements remain in "Not Started" status until Phase 1 is approved and Phase 2 begins.

---

*GATE 1: This matrix is not finalized until the customer approves the Phase 1 Discovery Report and MVP Scope.*
