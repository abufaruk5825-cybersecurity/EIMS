# EIMS — Data Dictionary
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## Reading This Dictionary

Each table entry lists: purpose, every column with its type and meaning, indexes, and constraints.  
`PK` = primary key · `FK` = foreign key · `UQ` = unique · `NN` = not null · `D` = has default value

---

## users

Stores every person who can log into the system.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | CUID | PK, NN | System-generated unique identifier |
| email | VARCHAR | UQ, NN | Login email; used for account recovery |
| passwordHash | TEXT | NN | Argon2id hash; never stored plain |
| firstName | VARCHAR | NN | |
| lastName | VARCHAR | NN | |
| phone | VARCHAR | — | Optional contact number |
| isActive | BOOLEAN | NN, D:true | False = deactivated; cannot log in |
| mustChangePassword | BOOLEAN | NN, D:false | Forces password change at next login |
| failedLoginCount | INT | NN, D:0 | Incremented on each failed attempt |
| lockedUntil | TIMESTAMPTZ | — | Account locked until this time |
| lastLoginAt | TIMESTAMPTZ | — | Recorded on successful login |
| createdAt | TIMESTAMPTZ | NN, D:now | |
| updatedAt | TIMESTAMPTZ | NN | Auto-updated |

**Indexes:** email (UQ)

---

## roles

Defines the named roles used in RBAC.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | CUID | PK | |
| name | VARCHAR | UQ, NN | e.g. ADMIN, CASHIER, TECHNICIAN |
| description | TEXT | — | Human-readable description |
| isSystem | BOOLEAN | NN, D:false | System roles cannot be deleted |
| createdAt | TIMESTAMPTZ | NN, D:now | |

---

## role_permissions

Maps each role to the set of permission strings it holds.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | CUID | PK | |
| roleId | CUID | FK→roles, NN | |
| permission | VARCHAR | NN | e.g. "sales:create", "inventory:adjust" |

**Constraints:** UNIQUE(roleId, permission)

---

## user_roles

Many-to-many between users and roles. One user may have multiple roles.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | CUID | PK | |
| userId | CUID | FK→users | |
| roleId | CUID | FK→roles | |
| assignedAt | TIMESTAMPTZ | D:now | |
| assignedBy | CUID | — | User who assigned this role |

**Constraints:** UNIQUE(userId, roleId)

---

## user_branch_assignments

Restricts which branches and warehouses a user can see and act on.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | CUID | PK | |
| userId | CUID | FK→users | |
| branchId | CUID | FK→branches | |
| warehouseId | CUID | FK→warehouses, nullable | Null = whole branch |
| assignedAt | TIMESTAMPTZ | D:now | |

---

## refresh_tokens

Stores active refresh tokens for JWT token rotation.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | CUID | PK | |
| userId | CUID | FK→users | |
| token | TEXT | UQ | Hashed token value |
| expiresAt | TIMESTAMPTZ | NN | |
| revokedAt | TIMESTAMPTZ | — | Set on logout or rotation |
| createdAt | TIMESTAMPTZ | D:now | |
| ipAddress | VARCHAR | — | Recorded for security review |

---

## audit_logs

Immutable record of every significant action in the system.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | CUID | PK | |
| actorId | CUID | FK→users, nullable | Null if actor was deleted |
| actorEmail | VARCHAR | NN | Snapshot at time of action |
| action | VARCHAR | NN | e.g. SALE_CREATED, PRODUCT_EDITED, STOCK_ADJUSTED |
| entityType | VARCHAR | NN | e.g. sale, product, repair_job |
| entityId | CUID | — | ID of the affected record |
| beforeData | JSONB | — | Previous state (null for creates) |
| afterData | JSONB | — | New state (null for deletes) |
| ipAddress | VARCHAR | — | |
| createdAt | TIMESTAMPTZ | NN, D:now | Immutable; never updated |

**Indexes:** (entityType, entityId), (actorId), (createdAt)  
**Rule:** No UPDATE or DELETE ever executed on this table.

---

## branches

Top-level business location.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| name | VARCHAR | e.g. "Main Branch", "City Centre" |
| address | TEXT | Physical address |
| phone | VARCHAR | |
| isActive | BOOLEAN | |

---

## warehouses

Stock storage areas within a branch. Each has its own stock balance.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| branchId | CUID | FK→branches |
| name | VARCHAR | e.g. "Main Store Room", "Workshop" |
| isDefault | BOOLEAN | The default receiving warehouse for a branch |
| isActive | BOOLEAN | |

---

## categories

Product classification hierarchy. Supports parent/child nesting.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| name | VARCHAR | e.g. "Mobile Phones", "Repair Parts" |
| parentId | CUID | FK→categories (self); null = top level |
| sortOrder | INT | Display ordering |
| isActive | BOOLEAN | |

---

## brands

Product manufacturers and brands.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| name | VARCHAR | UQ; e.g. "Samsung", "Apple", "HP" |
| isActive | BOOLEAN | |

---

## products

A product definition — the "what". Not the specific sellable variant.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| categoryId | CUID | FK→categories |
| brandId | CUID | FK→brands |
| name | VARCHAR | e.g. "Samsung Galaxy A55" |
| model | VARCHAR | e.g. "SM-A556B" |
| description | TEXT | |
| warrantyDays | INT | Manufacturer warranty in days |
| isSerialTracked | BOOLEAN | Whether IMEI/serial tracking applies |
| isActive | BOOLEAN | |

---

## product_variants

A specific, sellable version of a product. Each variant has its own SKU, price, and stock balance.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| productId | CUID | FK→products |
| sku | VARCHAR | UQ; unique system-wide |
| attributes | JSONB | {"color":"Black","storage":"128GB","ram":"8GB"} |
| retailPrice | DECIMAL(19,4) | Current retail selling price |
| wholesalePrice | DECIMAL(19,4) | Current wholesale price |
| costPrice | DECIMAL(19,4) | Most recent purchase cost (access-controlled) |
| reorderPoint | INT | Low-stock threshold quantity |
| unitOfMeasure | VARCHAR | e.g. "Each", "Box", "Pack" |
| imageUrl | VARCHAR | |
| isActive | BOOLEAN | |

---

## product_barcodes

One or more barcodes per variant (e.g., retail barcode + supplier barcode).

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| variantId | CUID | FK→product_variants |
| barcode | VARCHAR | UQ system-wide |
| isPrimary | BOOLEAN | The main barcode for POS scanning |

---

## stock_balances

The current quantity in each stock state, per variant per warehouse.  
**Balances are updated by the application when processing movements. They are derived summaries kept in sync — the authoritative source is `stock_movements`.**

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| variantId | CUID | FK→product_variants |
| warehouseId | CUID | FK→warehouses |
| onHandQty | DECIMAL(19,4) | Available and in good condition |
| reservedQty | DECIMAL(19,4) | Committed to confirmed wholesale orders |
| repairResvQty | DECIMAL(19,4) | Reserved for active repair jobs |
| damagedQty | DECIMAL(19,4) | Received damaged or failed inspection |
| quarantineQty | DECIMAL(19,4) | Under investigation |
| inTransitQty | DECIMAL(19,4) | Dispatched; not yet received at destination |
| writtenOffQty | DECIMAL(19,4) | Condemned and removed from use |

**Available-to-sell = onHandQty − reservedQty − repairResvQty**  
**Constraints:** UNIQUE(variantId, warehouseId)

---

## stock_movements

The authoritative, immutable ledger of every stock change.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| variantId | CUID | FK→product_variants |
| warehouseId | CUID | FK→warehouses |
| movementType | ENUM | One of 17 defined movement types |
| quantity | DECIMAL(19,4) | Positive = stock in; negative = stock out |
| fromState | ENUM(StockState) | Stock state before this movement |
| toState | ENUM(StockState) | Stock state after this movement |
| sourceType | VARCHAR | SALE, PO, REPAIR, ADJUSTMENT, COUNT, TRANSFER, RETURN |
| sourceId | CUID | ID of the source document |
| actorId | CUID | FK→users (nullable if system action) |
| actorEmail | VARCHAR | Snapshot at time of movement |
| reasonCode | VARCHAR | For adjustments and counts |
| notes | TEXT | |
| createdAt | TIMESTAMPTZ | Immutable; set at creation |

**Indexes:** (variantId, warehouseId), (sourceType, sourceId), (createdAt)  
**Rule:** No UPDATE or DELETE. Corrections are made via new counter-movements.

---

## sales

Retail sale header.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| customerId | CUID | FK→customers; null = walk-in |
| branchId | CUID | FK→branches |
| cashierId | CUID | FK→users |
| status | ENUM | DRAFT, COMPLETED, VOIDED |
| receiptNumber | VARCHAR | UQ; e.g. "RET-00412" |
| subtotal | DECIMAL(19,4) | Before discount and tax |
| discountTotal | DECIMAL(19,4) | Total discount applied |
| taxTotal | DECIMAL(19,4) | Total tax calculated |
| total | DECIMAL(19,4) | Final amount charged |
| voidedAt | TIMESTAMPTZ | Null unless voided |
| voidedById | CUID | Null unless voided |
| completedAt | TIMESTAMPTZ | When the sale was finalized |

---

## sale_items

Line items of a completed sale. All values are immutable snapshots.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| saleId | CUID | FK→sales |
| variantId | CUID | FK→product_variants (soft reference) |
| productNameSnapshot | VARCHAR | Product name at time of sale — immutable |
| skuSnapshot | VARCHAR | SKU at time of sale — immutable |
| quantity | DECIMAL(19,4) | |
| unitPriceSnapshot | DECIMAL(19,4) | Price at time of sale — immutable |
| discountPct | DECIMAL(5,2) | Percentage discount applied |
| taxPct | DECIMAL(5,2) | Tax rate applied |
| lineTotal | DECIMAL(19,4) | qty × unitPrice × (1−discount%) × (1+tax%) |

**Rule:** No UPDATE after the sale is completed.

---

## repair_jobs

A repair and service job card.

| Column | Type | Description |
|--------|------|-------------|
| id | CUID | PK |
| jobNumber | VARCHAR | UQ; e.g. "RPR-00241" |
| customerId | CUID | FK→customers |
| branchId | CUID | FK→branches |
| technicianId | CUID | FK→users; assigned technician |
| createdById | CUID | FK→users; service desk who created it |
| status | ENUM | 11 possible statuses |
| deviceBrand | VARCHAR | |
| deviceModel | VARCHAR | |
| deviceSerial | VARCHAR | Optional; captured if available |
| deviceImei | VARCHAR | Optional; pending OD-002 |
| reportedFault | TEXT | Customer's description |
| conditionNotes | JSONB | Structured intake checklist |
| diagnosisNotes | TEXT | Technician findings |
| technicianNotes | TEXT | Work performed |
| labourCharge | DECIMAL(19,4) | Labour billing amount |
| estimatedTotal | DECIMAL(19,4) | Estimate shown to customer |
| warrantyExpiresAt | TIMESTAMPTZ | Repair warranty end date |
| parentJobId | CUID | For warranty re-repair jobs |
| intakeAt | TIMESTAMPTZ | When device was received |
| completedAt | TIMESTAMPTZ | When repair was finished |
| collectedAt | TIMESTAMPTZ | When customer collected device |

---

## settings

Key-value store for all system configuration.

| Key | Data Type | Description |
|-----|-----------|-------------|
| currency | string | ISO 4217 code, e.g. "USD", "GHS" |
| currencySymbol | string | Display symbol, e.g. "$", "₵" |
| timezone | string | IANA tz, e.g. "Africa/Accra" |
| taxRateId | string | FK to default tax_rate |
| taxMode | string | INCLUSIVE or EXCLUSIVE |
| discountThreshold | number | % above which manager approval required |
| invoicePrefix | string | e.g. "INV-", "RET-" |
| repairPrefix | string | e.g. "RPR-" |
| poPrefix | string | e.g. "PO-" |
| maxFailedLogins | number | Account lockout threshold |
| lockoutMinutes | number | Duration of account lockout |
| defaultWarehouseId | string | Default warehouse for new receipts |
