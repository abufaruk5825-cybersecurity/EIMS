# EIMS — Entity Relationship Diagram
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## 1. Entity Groups

The schema is organized into eight logical groups that map directly to business domains.

```
GROUP A — Identity and Access
  users, roles, permissions, user_roles, role_permissions,
  user_branch_assignments, refresh_tokens, audit_logs

GROUP B — Organization
  branches, warehouses

GROUP C — Product Catalog
  categories, brands, products, product_variants,
  product_barcodes, product_attributes, serial_units (optional)

GROUP D — Party Records
  customers, suppliers

GROUP E — Inventory
  stock_balances, stock_movements, stock_counts,
  stock_count_items, stock_transfers, stock_transfer_items

GROUP F — Purchasing
  purchase_orders, purchase_order_items,
  purchase_receipts, purchase_receipt_items,
  supplier_invoices, supplier_payments, supplier_returns

GROUP G — Sales
  RETAIL: sales, sale_items, sale_payments, sale_returns, sale_return_items
  WHOLESALE: quotations, quotation_items, sales_orders, sales_order_items,
             wholesale_invoices, wholesale_invoice_items,
             wholesale_payments, credit_notes, credit_note_items
  REPAIR: repair_jobs, repair_job_parts, repair_invoices,
          repair_invoice_items, repair_payments

GROUP H — Finance and Config
  payment_allocations, price_lists, price_list_items,
  tax_rates, settings, notifications
```

---

## 2. ER Diagram — Core Relationships

```
┌──────────┐       ┌──────────────┐       ┌────────────────┐
│  users   │──────▷│  user_roles  │◁──────│    roles       │
│  id PK   │       │  user_id FK  │       │  id PK         │
│  email   │       │  role_id FK  │       │  name          │
│  password│       └──────────────┘       │  description   │
│  branch  │                              └────────┬───────┘
└──────────┘                                       │
                                        ┌──────────▼──────────┐
                                        │  role_permissions   │
                                        │  role_id FK         │
                                        │  permission         │
                                        └─────────────────────┘

┌──────────┐       ┌──────────────┐
│ branches │──────▷│  warehouses  │
│  id PK   │       │  id PK       │
│  name    │       │  branch_id FK│
└──────────┘       │  name        │
                   └──────────────┘

┌────────────┐     ┌───────────────────┐     ┌───────────────┐
│ categories │◁────│    products       │────▷│    brands     │
│  id PK     │     │  id PK            │     │  id PK        │
│  name      │     │  categoryId FK    │     │  name         │
│  parent_id │     │  brandId FK       │     └───────────────┘
└────────────┘     │  name, sku        │
                   │  description      │
                   │  warrantyDays     │
                   │  isActive         │
                   └────────┬──────────┘
                            │  1:N
                   ┌────────▼──────────┐     ┌─────────────────┐
                   │ product_variants  │────▷│ product_barcodes│
                   │  id PK            │     │  id PK          │
                   │  productId FK     │     │  variantId FK   │
                   │  sku (unique)     │     │  barcode        │
                   │  attributes JSONB │     └─────────────────┘
                   │  retailPrice      │
                   │  wholesalePrice   │
                   │  costPrice        │
                   │  reorderPoint     │
                   └────────┬──────────┘
                            │  1:N
              ┌─────────────▼──────────────────────────┐
              │            stock_balances               │
              │  id PK                                  │
              │  variantId FK                           │
              │  warehouseId FK                         │
              │  onHandQty     DECIMAL                  │
              │  reservedQty   DECIMAL                  │
              │  repairResvQty DECIMAL                  │
              │  damagedQty    DECIMAL                  │
              │  UNIQUE(variantId, warehouseId)         │
              └───────────────────────────────────────-─┘

              ┌─────────────────────────────────────────┐
              │           stock_movements                │
              │  id PK                                   │
              │  variantId FK                            │
              │  warehouseId FK                          │
              │  movementType  (enum, 17 values)        │
              │  quantity      DECIMAL                   │
              │  fromState     (stock state)             │
              │  toState       (stock state)             │
              │  sourceType    (SALE / PO / REPAIR / …)  │
              │  sourceId      (FK to source document)   │
              │  actorId FK    → users                   │
              │  reasonCode                              │
              │  notes                                   │
              │  createdAt     TIMESTAMPTZ (immutable)   │
              │  ← NO UPDATE, NO DELETE on this table   │
              └──────────────────────────────────────────┘

┌──────────────┐       ┌───────────────────────────────────┐
│  customers   │       │             sales                 │
│  id PK       │◁──────│  id PK                            │
│  name        │       │  customerId FK (nullable=walkin)   │
│  phone       │       │  branchId FK                      │
│  type        │       │  cashierId FK → users             │
│  creditLimit │       │  status (DRAFT/COMPLETED/VOIDED)  │
│  isActive    │       │  subtotal DECIMAL                 │
└──────────────┘       │  discount DECIMAL                 │
                       │  tax DECIMAL                      │
                       │  total DECIMAL                    │
                       │  receiptNumber (unique)           │
                       │  completedAt                      │
                       └───────────┬───────────────────────┘
                                   │ 1:N
                       ┌───────────▼──────────────────────┐
                       │          sale_items               │
                       │  id PK                            │
                       │  saleId FK                        │
                       │  variantId FK                     │
                       │  productNameSnapshot              │
                       │  skuSnapshot                      │
                       │  quantity DECIMAL                 │
                       │  unitPriceSnapshot DECIMAL        │
                       │  discountPct DECIMAL              │
                       │  taxPct DECIMAL                   │
                       │  lineTotal DECIMAL                │
                       │  ← NO UPDATE on this table        │
                       └──────────────────────────────────┘

┌───────────────────┐    ┌────────────────────────────────────┐
│  repair_jobs      │    │        repair_job_parts            │
│  id PK            │───▷│  id PK                             │
│  customerId FK    │    │  repairJobId FK                    │
│  branchId FK      │    │  variantId FK → product_variants   │
│  technicianId FK  │    │  movementType (RESERVATION /       │
│  deviceBrand      │    │               CONSUMPTION)         │
│  deviceModel      │    │  quantity DECIMAL                  │
│  reportedFault    │    │  unitCostSnapshot DECIMAL          │
│  status (enum)    │    │  stockMovementId FK → stock_movements│
│  estimatedTotal   │    └────────────────────────────────────┘
│  warrantyExpiresAt│
└───────────────────┘

┌──────────────────────────────────────────────────────────┐
│                      audit_logs                          │
│  id PK                                                   │
│  actorId FK → users                                      │
│  actorEmail (snapshot — user may be deleted later)       │
│  action     (e.g. SALE_CREATED, PRODUCT_EDITED, …)      │
│  entityType (e.g. sale, product, repair_job, …)         │
│  entityId                                                │
│  beforeData JSONB (null for create)                     │
│  afterData  JSONB (null for delete)                     │
│  ipAddress                                               │
│  createdAt  TIMESTAMPTZ                                  │
│  ← NO UPDATE, NO DELETE on this table ever               │
└──────────────────────────────────────────────────────────┘
```

---

## 3. Key Cardinalities

| Relationship | Cardinality |
|-------------|-------------|
| Product → Variants | 1 : N |
| Variant → Barcodes | 1 : N |
| Variant → Stock Balances | 1 : N (one per warehouse) |
| Variant → Stock Movements | 1 : N (append-only) |
| Branch → Warehouses | 1 : N |
| Customer → Sales | 1 : N |
| Customer → Repair Jobs | 1 : N |
| Customer → Quotations | 1 : N |
| Quotation → Sales Order | 1 : 0..1 |
| Sales Order → Wholesale Invoices | 1 : N (partial fulfillment) |
| Purchase Order → Receipts | 1 : N (partial delivery) |
| Repair Job → Parts | 1 : N |
| Sale → Stock Movements | 1 : N (one per line item) |
| User → Roles | N : M (via user_roles) |
| Role → Permissions | N : M (via role_permissions) |

---

## 4. Important Design Constraints

| Constraint | Implementation |
|-----------|---------------|
| SKU uniqueness | `UNIQUE` constraint on `product_variants.sku` |
| Barcode uniqueness | `UNIQUE` constraint on `product_barcodes.barcode` |
| Stock balance uniqueness | `UNIQUE(variantId, warehouseId)` on `stock_balances` |
| Monetary precision | `DECIMAL(19,4)` on all money columns |
| Stock movement immutability | Application enforces no UPDATE/DELETE; revoke in production |
| Audit log immutability | Application enforces no UPDATE/DELETE; revoke in production |
| Sale item snapshot | `productNameSnapshot`, `skuSnapshot`, `unitPriceSnapshot` stored at time of sale |
| Soft delete | Products, customers, suppliers: `isActive` flag, never hard-deleted if transacted |
| Referential integrity | Full FK constraints with appropriate ON DELETE behavior |
| Timestamps | All `createdAt`/`updatedAt` stored as `TIMESTAMPTZ` in UTC |
