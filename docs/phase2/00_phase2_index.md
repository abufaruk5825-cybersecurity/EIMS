# EIMS Phase 2 — Architecture and Database Design Index
**Version:** 1.1 — COMPLETE  
**Status:** Presented for Customer and Technical Approval (GATE 2)  
**Last Updated:** 2025-07

---

## Deliverables — All 12 Complete

| # | Deliverable | File | Size | Status |
|---|------------|------|------|--------|
| 01 | System Architecture | `01_system_architecture.md` | 11.5 KB | ✅ Complete |
| 02 | Application Component Diagram | `02_component_diagram.md` | 10.3 KB | ✅ Complete |
| 03 | Database ER Diagram | `03_er_diagram.md` | 12.7 KB | ✅ Complete |
| 04 | Data Dictionary | `04_data_dictionary.md` | 12.2 KB | ✅ Complete |
| 05 | Prisma Schema | `05_prisma_schema.prisma` | 33.5 KB | ✅ Complete |
| 06 | API Endpoint Specification | `06_api_specification.md` | 13.5 KB | ✅ Complete |
| 07 | RBAC Design (Technical) | `07_rbac_design.md` | 9.8 KB | ✅ Complete |
| 08 | Authentication & Authorization Design | `08_auth_design.md` | 5.9 KB | ✅ Complete |
| 09 | Inventory Ledger Architecture | `09_inventory_ledger_architecture.md` | 8.6 KB | ✅ Complete |
| 10 | Transaction & Financial Data Architecture | `10_financial_architecture.md` | 9.4 KB | ✅ Complete |
| 11 | Backup and Recovery Strategy | `11_backup_recovery.md` | 6.9 KB | ✅ Complete |
| 12 | Security Architecture | `12_security_architecture.md` | 10.5 KB | ✅ Complete |

---

## Visual Diagrams (produced as artifacts)

| Diagram | Description |
|---------|-------------|
| System Architecture | Three-tier layout: React frontend → NestJS API → PostgreSQL |
| Shared Inventory & Operations Flow | How Retail, Wholesale, and Repair all write to the same ledger |
| Authentication & Authorization Flow | Login, JWT rotation, guard chain, branch-scope enforcement |
| Inventory Ledger Transaction Flow | Atomic transaction pattern with row-level locking |
| Entity Relationship Diagram | All 40+ entities with relationships and cardinalities |

---

## Architecture Summary

### Technology Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Frontend | React + TypeScript + Tailwind CSS | React 18 |
| Routing | React Router | v6 |
| Forms | React Hook Form | v7 |
| Charts | Recharts | latest |
| Backend | NestJS on Node.js | Node 20 LTS |
| ORM | Prisma | v5 |
| Database | PostgreSQL | 16 |
| Auth | JWT (access + refresh, rotating) | — |
| API | REST versioned at `/api/v1` | OpenAPI 3.x |
| Containers | Docker + Docker Compose | — |

### Key Design Decisions

| Decision | Choice | Reason |
|---------|--------|--------|
| Inventory model | Append-only ledger (stock_movements) + derived summary (stock_balances) | Full traceability; reconcilable at any time |
| Concurrency control | `SELECT ... FOR UPDATE` row-level locking on stock_balances | Prevents overselling under concurrent POS load |
| Financial precision | `DECIMAL(19,4)` on all money columns — never FLOAT | Exact arithmetic; no rounding errors |
| Document immutability | No UPDATE on sale_items, invoice_items, audit_logs, stock_movements | Historical accuracy; legal compliance |
| Auth tokens | 15-min access JWT + 7-day rotating refresh in HttpOnly cookie | Security: short access window; XSS protection |
| Authorization | Permission strings on roles, checked server-side on every endpoint | No client-side trust; deny by default |
| Invoice numbers | PostgreSQL sequences (atomic, gap-free, concurrent-safe) | Compliance; no duplicates under load |
| Shared inventory | All three operations (Retail, Wholesale, Repair) write to same ledger | No duplication; single source of truth |

### Entity Count Summary

| Group | Tables |
|-------|--------|
| Identity & Access | users, roles, user_roles, role_permissions, user_branch_assignments, refresh_tokens, audit_logs |
| Organization | branches, warehouses |
| Product Catalog | categories, brands, products, product_variants, product_barcodes, serial_units |
| Party Records | customers, suppliers |
| Inventory | stock_balances, stock_movements, stock_counts, stock_count_items, stock_transfers, stock_transfer_items |
| Purchasing | purchase_orders, purchase_order_items, purchase_receipts, purchase_receipt_items, supplier_invoices, supplier_payments, supplier_returns |
| Retail Sales | sales, sale_items, sale_payments, sale_returns, sale_return_items |
| Wholesale | quotations, quotation_items, sales_orders, sales_order_items, wholesale_invoices, wholesale_invoice_items, wholesale_payments, credit_notes, credit_note_items |
| Repair | repair_jobs, repair_job_parts, repair_invoices, repair_invoice_items, repair_payments |
| Configuration | tax_rates, settings |
| **Total** | **~42 tables** |

### API Surface

| Domain | Endpoints |
|--------|----------|
| Auth | 7 |
| Users & Roles | 12 |
| Branches & Warehouses | 7 |
| Product Catalog | 24 |
| Price Lists | 5 |
| Customers | 7 |
| Suppliers | 6 |
| Inventory | 20 |
| Purchasing | 12 |
| Retail Sales | 9 |
| Wholesale | 16 |
| Repair | 15 |
| Reports | 11 |
| Settings | 5 |
| Notifications | 3 |
| **Total** | **~159 endpoints** |

---

## Gate 2 Approval Checklist

Before Phase 4 (Engineering Foundation) begins, the following must all be confirmed:

- [ ] System architecture (three-tier, React + NestJS + PostgreSQL) is approved
- [ ] ER diagram and all 42 entity relationships are confirmed correct
- [ ] Data dictionary is reviewed — column types and constraints are acceptable
- [ ] Prisma schema is accepted as the basis for database migrations
- [ ] API conventions (`/api/v1`, REST, standard envelope) are approved
- [ ] RBAC design (12 roles, permission strings, branch scope) matches business intent
- [ ] Authentication strategy (JWT rotation, 15-min access, 7-day refresh) is accepted
- [ ] Inventory ledger design (append-only, FOR UPDATE locking) is confirmed correct
- [ ] Financial data architecture (DECIMAL, immutable snapshots, invoice sequences) is confirmed
- [ ] Backup strategy (daily pg_dump + WAL, 30-day retention) is accepted
- [ ] Security architecture (HTTPS, Helmet, CORS, Argon2id, rate limiting) is accepted
- [ ] Customer has explicitly approved Phase 2 and authorized Phase 4 to begin

**Phase 4 (Engineering Foundation) does not begin until all items above are checked and explicit written approval is received.**

---

## What Phase 4 Will Build (upon approval)

1. Repository setup (monorepo or separate frontend/backend repos)
2. Docker Compose development environment
3. NestJS backend shell with all modules registered
4. React frontend shell with routing, auth, and layout
5. PostgreSQL database with Prisma migrations run from this schema
6. JWT authentication endpoints (login, refresh, logout, password reset)
7. Logging, error handling, CORS, Helmet, rate limiting
8. Swagger/OpenAPI documentation auto-generated
9. CI pipeline (lint, type-check, build)
10. `.env.example` with all required environment variables documented

No business modules (POS, wholesale, repair) are built in Phase 4 — only the foundation that all modules will build on.
