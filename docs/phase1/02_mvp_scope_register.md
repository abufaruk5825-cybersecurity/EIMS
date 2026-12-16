# EIMS — Release 1 MVP Scope and Must/Should/Could Register
**Version:** 2.0 — Final Draft for Customer Approval  
**Status:** Awaiting Customer Approval (GATE 1)  
**Last Updated:** 2025-07

---

## Priority Key

| Label | Meaning |
|-------|---------|
| **Must** | Required in Release 1; the system cannot operate without it |
| **Should** | High value; include unless a confirmed constraint (time, budget) forces deferral |
| **Could** | Desirable; include only after all Must and Should items are complete |
| **Out** | Explicitly excluded from Release 1; documented for future planning |
| **❓ TBD** | Priority depends on a pending customer decision |

---

## Module 1 — Shared Platform Foundation

| ID | Feature | Priority | Rationale |
|----|---------|----------|-----------|
| F-001 | User authentication — login, session management, logout | **Must** | All three operations require it |
| F-002 | Role-based access control (12 proposed roles) | **Must** | Each operation has distinct permission boundaries |
| F-003 | Branch and warehouse scope management | **Must** | Required even for one branch; designed for multi-branch from day one |
| F-004 | Immutable audit trail for all user and system actions | **Must** | Non-negotiable for all three operations |
| F-005 | Account recovery (forgot password / reset) | **Must** | Operational necessity for any deployed system |
| F-006 | Role-aware dashboard with live backend data | **Should** | High value for owners and managers; not a blocker |
| F-007 | System settings — currency, timezone, tax rate, invoice prefix | **Must** | Must be configured before any transaction |
| F-008 | In-app notifications — low stock, approval required | **Should** | Improves workflow; not a blocker |
| F-009 | Multi-language interface | **Could** | Deferred unless country requires a non-English language |
| F-010 | Dark / light theme | **Could** | UI preference; low priority |
| F-011 | User profile management (name, password change) | **Must** | Basic user self-service |

---

## Module 2 — Shared Product Catalog

| ID | Feature | Priority | Rationale |
|----|---------|----------|-----------|
| F-020 | Product create / edit / archive | **Must** | Foundation of all three operations |
| F-021 | Product categories and subcategories | **Must** | Navigation, search, reporting |
| F-022 | Brands and models | **Must** | Core product identity fields |
| F-023 | Product variants (color, storage, RAM, condition) | **Must** | Required for electronics; each variant has its own stock |
| F-024 | SKU management — unique, validated | **Must** | POS scanning, inventory tracking |
| F-025 | Barcode management — one or more per product/variant | **Must** | POS scanning |
| F-026 | Multiple barcodes per product (supplier + retail) | **Should** | Common in electronics distribution |
| F-027 | Product images | **Should** | Improves usability and reduces pick errors |
| F-028 | Configurable product attributes by category | **Should** | Avoids uncontrolled columns; supports future categories |
| F-029 | Serial number / IMEI tracking at catalog level | **❓ TBD** | Priority set after OD-002 decision |
| F-030 | Batch / lot tracking | **Could** | Less common for electronics; not critical at launch |
| F-031 | Retail price list per product/variant | **Must** | Retail operation requires it |
| F-032 | Wholesale price list per product/variant | **Must** | Wholesale operation requires it |
| F-033 | Product change history / audit | **Should** | Compliance and dispute resolution |
| F-034 | Warranty policy per product | **Should** | Repair operation uses this for warranty checks |
| F-035 | Tax category per product | **❓ TBD** | Priority set after OD-001 (country/tax) |
| F-036 | Reorder point per product per warehouse | **Should** | Stock management; drives low-stock alerts |
| F-037 | Product import via CSV | **Could** | Useful for initial data entry; not required at launch |

---

## Module 3 — Shared Customer and Supplier Records

| ID | Feature | Priority | Rationale |
|----|---------|----------|-----------|
| F-040 | Customer create / edit / view / archive | **Must** | Retail, wholesale, and repair all share customer records |
| F-041 | Customer type flag (Retail / Wholesale / Both) | **Must** | Drives correct pricing and workflow |
| F-042 | Customer contact and address management | **Must** | Invoicing, delivery, communication |
| F-043 | Customer transaction history (all operations) | **Should** | Service quality and dispute resolution |
| F-044 | Customer credit account / balance | **❓ TBD** | Priority set after OD-004 (credit sales) |
| F-045 | Wholesale customer payment terms | **Should** | Net 30 / Net 60 / COD for wholesale accounts |
| F-046 | Supplier create / edit / view / archive | **Must** | Purchasing operation |
| F-047 | Supplier contact, address, and payment terms | **Must** | PO creation and payables |
| F-048 | Supplier balance and payables tracking | **Should** | Finance visibility |
| F-049 | Supplier transaction history | **Should** | Purchasing audit |
| F-050 | Customer loyalty program | **Out** | Not in Release 1 |
| F-051 | Customer loyalty points | **Out** | Not in Release 1 |

---

## Module 4 — Shared Inventory Ledger

| ID | Feature | Priority | Rationale |
|----|---------|----------|-----------|
| F-060 | Stock balances by product, variant, warehouse, and stock state | **Must** | Foundation of all three operations |
| F-061 | Immutable stock movement ledger (all movement types) | **Must** | Every in/out must be traceable |
| F-062 | Full set of stock states (ON_HAND, RESERVED, RESERVED_FOR_REPAIR, IN_TRANSIT, DAMAGED, QUARANTINE, WRITTEN_OFF) | **Must** | Each operation uses different states |
| F-063 | Available-to-sell calculation using the approved formula | **Must** | Prevents overselling across all operations |
| F-064 | Stock adjustment with reason code and approver | **Must** | With authorization and audit trail |
| F-065 | Stock count / physical inventory | **Must** | Expected qty, counted qty, variance, approval |
| F-066 | Low-stock threshold and alert | **Should** | Configurable per product/warehouse |
| F-067 | Stock movement history per product (filterable by type, date, actor) | **Must** | Full traceability |
| F-068 | Multi-warehouse stock transfer (request / dispatch / receive) | **❓ TBD** | Priority set after OD-003 (branch count) |
| F-069 | Repair parts consumption from shared inventory | **Must** | Repair operation requires this |
| F-070 | Negative stock prevention with concurrency locking | **Must** | Prevents overselling under concurrent load |
| F-071 | Serialized unit lifecycle tracking | **❓ TBD** | Priority set after OD-002 |
| F-072 | Opening balance entry (initial stock setup) | **Must** | Required to populate stock before go-live |
| F-073 | Stock write-off with authorization | **Should** | With reason code and approver |

---

## Module 5 — Purchasing and Receiving

| ID | Feature | Priority | Rationale |
|----|---------|----------|-----------|
| F-080 | Purchase order create / edit / submit | **Must** | Stock replenishment for all three operations |
| F-081 | Purchase order approval workflow | **Should** | ❓ Approval requirement to be confirmed |
| F-082 | Purchase order states (Draft / Submitted / Approved / Partial / Received / Closed / Cancelled) | **Must** | Workflow integrity |
| F-083 | Goods receiving — full and partial | **Must** | Stock only increases on receipt |
| F-084 | Receiving — damaged goods, shortages, overages | **Must** | Operational realities |
| F-085 | Supplier invoice linkage to PO | **Should** | Payables management |
| F-086 | Supplier payment recording | **Should** | Payables closure |
| F-087 | Supplier return | **Should** | Damaged or wrong goods returned to supplier |
| F-088 | Backorder management | **Could** | Deferred unless a common supplier workflow |
| F-089 | Landed cost allocation | **Could** | Depends on costing method complexity |

---

## Module 6 — Electronics Retail (POS / Sales)

| ID | Feature | Priority | Rationale |
|----|---------|----------|-----------|
| F-090 | POS product search by name, SKU, barcode | **Must** | Core retail workflow |
| F-091 | Barcode scanning support (keyboard-emulation scanner) | **Must** | Standard retail hardware |
| F-092 | Cart / basket management | **Must** | Core retail workflow |
| F-093 | Quantity validation against available-to-sell | **Must** | Prevents overselling |
| F-094 | Retail price application from price list | **Must** | Correct pricing |
| F-095 | Line-item discount (within cashier threshold) | **Should** | Standard retail flexibility |
| F-096 | Above-threshold discount with manager authorization | **Should** | Financial control |
| F-097 | Price override with manager authorization | **Should** | Financial control |
| F-098 | Tax calculation on sale (backend, configurable) | **❓ TBD** | Priority set after OD-001 |
| F-099 | Cash payment recording with change calculation | **Must** | Primary retail payment |
| F-100 | Card payment recording (manual reference entry) | **Should** | Reference recording |
| F-101 | Mobile money payment recording | **❓ TBD** | Country-specific — OD-001 and OD-007 |
| F-102 | Split payment across multiple methods | **Should** | Common in retail |
| F-103 | Receipt generation (printable and downloadable PDF) | **Must** | Retail and compliance |
| F-104 | Sale transaction history (searchable by customer, product, cashier, date) | **Must** | Audit and customer service |
| F-105 | Sale void / cancellation with manager authorization | **Should** | Same-day correction |
| F-106 | Retail return and refund | **Must** | Customer service |
| F-107 | Exchange workflow (return + new sale in one flow) | **Should** | Common retail operation |
| F-108 | Walk-in / anonymous customer sale | **Must** | Standard retail |
| F-109 | Cashier shift / cash drawer reconciliation | **Could** | Depends on hardware — OD-009 |
| F-110 | Offline POS (queued sync) | **Out** | Not in Release 1 |
| F-111 | Promotions / discount engine | **Could** | Deferred |
| F-112 | Loyalty program | **Out** | Not in Release 1 |

---

## Module 7 — Electronics Wholesale

| ID | Feature | Priority | Rationale |
|----|---------|----------|-----------|
| F-120 | Wholesale customer account management | **Must** | Shared with retail customer record |
| F-121 | Quotation creation with wholesale pricing | **Must** | Core wholesale workflow |
| F-122 | Quotation PDF export | **Should** | Customer-facing document |
| F-123 | Quotation acceptance / rejection tracking | **Should** | Sales pipeline |
| F-124 | Sales order from quotation | **Must** | Wholesale fulfillment |
| F-125 | Sales order stock reservation | **Must** | Prevents double-selling |
| F-126 | Wholesale price tier application | **Must** | Different price from retail |
| F-127 | Volume / quantity discounts | **Should** | ❓ Policy pending |
| F-128 | Credit sale with credit limit check | **❓ TBD** | Priority set after OD-004 |
| F-129 | Partial delivery / backorder | **Should** | Common in wholesale |
| F-130 | Wholesale invoice generation | **Must** | Formal tax document |
| F-131 | Delivery note / packing list | **Should** | Wholesale documentation |
| F-132 | Wholesale payment recording | **Must** | Cash, bank transfer, credit account |
| F-133 | Receivables tracking (outstanding balances) | **Should** | Finance visibility |
| F-134 | Wholesale return and credit note | **Should** | Return policy pending |
| F-135 | Sales order states (Draft / Confirmed / Partial / Fulfilled / Cancelled) | **Must** | Workflow integrity |

---

## Module 8 — Electronics Repair and Service

| ID | Feature | Priority | Rationale |
|----|---------|----------|-----------|
| F-140 | Repair job card create with device intake | **Must** | Core repair workflow |
| F-141 | Customer device intake checklist (physical condition) | **Must** | Protects business from pre-existing damage disputes |
| F-142 | Job card intake slip / receipt for customer | **Must** | Customer acknowledgment |
| F-143 | Technician assignment | **Must** | Job assignment workflow |
| F-144 | Diagnosis recording by technician | **Must** | Fault root cause, recommended repair |
| F-145 | Repair estimate (parts + labour) | **Should** | Customer approval before work |
| F-146 | Customer estimate approval tracking | **Should** | Business decision — OD-012 |
| F-147 | Parts reservation from shared inventory | **Should** | Prevents parts being sold while job is pending |
| F-148 | Parts consumption recorded from shared inventory | **Must** | REPAIR_PARTS_CONSUMPTION movement |
| F-149 | Repair job status tracking with timestamps | **Must** | Intake → Diagnosis → Approved → In Repair → QC → Ready → Collected |
| F-150 | Quality check step | **Should** | Before customer collection |
| F-151 | Customer notification at job status change | **Could** | ❓ SMS/notification method pending |
| F-152 | Service charge / labour billing | **Must** | Revenue from repair |
| F-153 | Repair invoice (parts + labour + tax) | **Must** | Customer billing |
| F-154 | Payment recording for repair | **Must** | Cash, card, mobile money |
| F-155 | Job card closure after payment | **Must** | Workflow completion |
| F-156 | Repair warranty tracking | **Should** | In-warranty vs. out-of-warranty jobs |
| F-157 | Device serial / IMEI on job card | **Should** | Links to product catalog |
| F-158 | Repair history per customer and device | **Should** | Customer service and warranty |
| F-159 | Parts sourcing via purchase order (for out-of-stock parts) | **Could** | External sourcing workflow |
| F-160 | Replacement device workflow | **Could** | Device swap policy pending |
| F-161 | Uncollected device management / storage fee | **Could** | Storage fee policy pending |

---

## Module 9 — Reporting and Analytics

| ID | Feature | Priority | Rationale |
|----|---------|----------|-----------|
| F-170 | Stock on hand report (by warehouse, category, date) | **Must** | Core operational report |
| F-171 | Stock movement report (by product, type, date range, actor) | **Must** | Full traceability |
| F-172 | Low-stock / out-of-stock alert and report | **Should** | Reorder management |
| F-173 | Purchase report (by supplier, status, date) | **Should** | Procurement visibility |
| F-174 | Retail sales report (by cashier, product, date, payment method) | **Must** | Revenue tracking |
| F-175 | Wholesale sales report (by customer, rep, date, status) | **Must** | Revenue tracking |
| F-176 | Repair revenue report (by technician, job status, date) | **Must** | Service revenue |
| F-177 | Receivables report (outstanding by customer, aging) | **Should** | Wholesale credit tracking |
| F-178 | Supplier payables report | **Should** | Cash flow management |
| F-179 | Repair job status report | **Should** | Operational overview |
| F-180 | Gross margin estimate (by operation, date, category) | **Should** | ❓ Requires costing method — OD-005 |
| F-181 | Audit log report (by user, action, date) | **Must** | Compliance |
| F-182 | Product performance report | **Could** | Advanced analytics |
| F-183 | CSV / XLSX export per report | **Should** | Per report, permission-controlled |
| F-184 | PDF export for invoices and receipts | **Must** | Customer-facing documents |
| F-185 | Role-aware dashboard with KPI cards | **Should** | Owners and managers |

---

## Release 1 Summary

| Priority | Count |
|----------|-------|
| **Must** | 56 |
| **Should** | 48 |
| **Could** | 13 |
| **Out** | 4 |
| **❓ TBD** | 9 |

**Must items define the minimum viable Release 1.** A system without all 56 Must features is not usable across all three operations.

**TBD items (9)** will be resolved once the following customer decisions are received:
- OD-001 (country/currency) → resolves F-035, F-098, F-101
- OD-002 (serial/IMEI) → resolves F-029, F-071
- OD-003 (branches) → resolves F-068
- OD-004 (credit sales) → resolves F-044, F-128

---

## Explicit Release 1 Exclusions

| Feature | Reason |
|---------|--------|
| F-110 — Offline POS | Requires different architecture; defer unless connectivity is unreliable (OD-008) |
| F-111 — Promotions engine | Low priority for initial launch; customer confirms if needed |
| F-050 / F-051 — Loyalty program | Out of scope; documented for future release |
| Multi-currency support | Deferred to later release unless customer confirms multiple currencies |
| Accounting system integration | Deferred to later release (OD-010) |
| E-commerce / online sales | Deferred to later release |
| Advanced POS hardware (fiscal printer, cash drawer) | Deferred unless OD-009 confirms requirement |
| SMS / push notifications | Could; deferred to later iteration |
