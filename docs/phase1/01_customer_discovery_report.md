# EIMS — Phase 1 Customer Discovery Report
**Version:** 2.0 — Final Draft for Customer Approval  
**Status:** Awaiting Customer Approval (GATE 1)  
**Last Updated:** 2025-07  
**Prepared by:** EIMS Project Team

---

## 1. Project Overview

**System Name:** Electronics Inventory Management System (EIMS)  
**Purpose:** Deliver a unified, secure, production-grade commercial management system for a business that operates electronics retail sales, wholesale distribution, and repair/service operations from a single shared platform.

**Technology Stack (pre-approved):**

| Layer | Technology |
|-------|-----------|
| Frontend | React, TypeScript, Tailwind CSS, React Router, Recharts, React Hook Form |
| Backend | Node.js, NestJS, TypeScript, REST API (versioned) |
| Database | PostgreSQL with Prisma ORM |
| Authentication | JWT access/refresh tokens, server-side RBAC |
| Dev tooling | VS Code, Git/GitHub, Docker/Docker Compose |

**Engineering principles (non-negotiable):**
- Every visible feature is connected to real backend logic and persisted data.
- No placeholder buttons, fake dashboards, or hardcoded business data.
- All authorization is enforced server-side.
- Every stock and financial change is traceable to a source document, actor, and timestamp.
- Historical records (invoices, receipts, job cards) are immutable after finalization.

---

## 2. Business Profile

### 2.1 Confirmed Business Type

| # | Operation | Scope | Release |
|---|-----------|-------|---------|
| 1 | **Electronics Retail** | Counter/POS sales to individual end consumers | Release 1 ✅ |
| 2 | **Electronics Wholesale** | Bulk sales to resellers, dealers, and business buyers | Release 1 ✅ |
| 3 | **Electronics Repair & Service** | Device intake, diagnosis, parts consumption, service billing | Release 1 ✅ |

**Confirmed:** All three operations are mandatory in Release 1. No operation is deferred.

### 2.2 Shared Infrastructure — Mandatory Architecture

All three operations draw from and write back to the same shared platform. No entity is duplicated per operation.

| Shared Entity | Used By | Rule |
|--------------|---------|------|
| Product catalog | All three | One catalog; product is defined once |
| Inventory ledger | All three | One ledger; all movements recorded here |
| Customer records | Retail + Wholesale + Repair | One record per customer across all operations |
| Supplier records | Purchasing (all operations) | One record per supplier |
| Stock availability | All three | Available-to-sell reflects all reservations and consumption |
| Authentication & permissions | All three | One login; role determines access |
| Financial transaction references | All three | Shared invoice/receipt numbering |
| Audit trail | All three | All actions logged in one immutable log |

### 2.3 Business Profile — Pending Decisions

| Decision | Impact | Status |
|----------|--------|--------|
| Country of operation | Tax, invoice format, fiscal compliance, timezone | ⏳ Pending — OD-001 |
| Primary currency | All financial records | ⏳ Pending — OD-001 |
| Number of branches/warehouses | Multi-branch architecture | ⏳ Pending — OD-003 |
| Serial / IMEI tracking requirement | Inventory data model | ⏳ Pending — OD-002 |
| Costing method | Stock valuation | ⏳ Pending — OD-005 |
| Credit sales policy | Wholesale workflow | ⏳ Pending — OD-004 |
| Return and refund policies | Returns workflow | ⏳ Pending — OD-006 |
| Payment methods | POS and wholesale | ⏳ Pending — OD-007 |
| POS hardware | Hardware integration | ⏳ Pending — OD-009 |
| Internet reliability / offline need | System architecture | ⏳ Pending — OD-008 |
| Accounting integration | Finance boundary | ⏳ Pending — OD-010 |

---

## 3. Business Location and Branch Structure

### 3.1 Known Facts
- The business operates at one or more physical locations (branches).
- Each location handles some combination of retail sales, wholesale operations, and repair services.
- Repair may operate in the same physical location as retail or in a dedicated workshop area.

### 3.2 Structural Model (Proposed — Pending Confirmation)

The system is designed to support:

```
Business (top level)
  └─ Branch / Location (e.g., "Main Branch", "City Centre Store")
       └─ Warehouse / Stock Area (e.g., "Main Store Room", "Workshop Parts Store")
            └─ Operations (Retail POS, Wholesale Desk, Repair Workshop)
```

A branch can contain multiple warehouses. Each warehouse has its own stock balance. All warehouses share the same product catalog.

### 3.3 Pending Decision — OD-003
> How many branches or warehouse locations will the system manage at launch?
> Please name each location and describe what operations it handles.

---

## 4. Product Categories and Attributes

### 4.1 Proposed Product Categories

Standard categories for an electronics business. Customer must confirm, rename, or add:

| Category | Typical Products |
|----------|----------------|
| Mobile Phones | Smartphones, feature phones |
| Laptops & Computers | Laptops, desktops, all-in-ones |
| Tablets | iPad, Android tablets |
| Accessories | Cases, screen protectors, chargers, cables |
| Networking | Routers, switches, access points |
| Audio & Video | Earphones, speakers, headphones |
| Printers & Scanners | Inkjet, laser, multifunction |
| Storage | USB drives, external hard drives, memory cards |
| Power & UPS | Power banks, UPS units, surge protectors |
| Monitors & Displays | Computer monitors, TV screens |
| Security Cameras | IP cameras, CCTV kits |
| Repair Parts | Internal components, batteries, screens, flex cables |

### 4.2 Core Product Fields

| Field | Required | Notes |
|-------|----------|-------|
| Product name | Yes | |
| SKU | Yes | Unique system-wide |
| Barcode(s) | Yes | At least one; multiple supported |
| Category | Yes | From approved list |
| Brand | Yes | |
| Model | Yes | |
| Unit of measure | Yes | Each, Box, Pack |
| Retail selling price | Yes | |
| Wholesale price | Yes | Separate from retail |
| Cost price | Yes | Visible to authorized roles only |
| Product description | No | |
| Product image | No | |
| Active / Archived | Yes | No hard delete |

### 4.3 Product Variants

Electronics products frequently have variants that are separately sold and stocked:

| Variant Dimension | Examples |
|------------------|---------|
| Color | Black, White, Gold, Blue |
| Storage capacity | 64GB, 128GB, 256GB, 512GB |
| RAM | 4GB, 8GB, 16GB |
| Screen size | 6.1", 6.7", 15.6" |
| Connectivity | Wi-Fi only, Wi-Fi + 4G |
| Condition | New, Refurbished, Grade A |

Each variant is a distinct sellable unit with its own stock balance.

### 4.4 Serial Number and IMEI Tracking

Whether serialized tracking applies is a **pending decision (OD-002)**. The impact:

| Tracking Level | Products Affected | Additional Complexity |
|----------------|-----------------|----------------------|
| Quantity-only | Accessories, cables, peripherals | Low |
| Serialized | Phones, laptops, tablets | High — each unit tracked individually |
| IMEI tracking | Mobile phones | Highest — IMEI uniqueness enforced |

The system will be designed to support both; which products require serialization will be configured by category.

### 4.5 Repair Parts in the Catalog

Repair parts (screens, batteries, flex cables) are products in the shared catalog. This means:
- They have SKUs, barcodes, cost prices, and stock balances.
- They are purchased via purchase orders.
- When consumed in a repair job, the consumption is a stock movement — not a manual edit.
- They can also be sold as accessories at the retail counter if business policy allows.

---

## 5. Suppliers and Purchasing

### 5.1 Supplier Record

Each supplier record contains:
- Business name, trading name
- Contact person(s), phone, email
- Physical and postal address
- Payment terms (Net 7, Net 30, COD, etc.) — ❓ terms pending
- Tax/VAT registration number — ❓ pending country confirmation
- Account balance (payables)
- Transaction history

### 5.2 Purchasing Workflow

```
Purchase Request (optional)
  → Purchase Order (Draft)
    → Submitted for Approval (if approval required — ❓ OD pending)
      → Approved
        → Goods Receiving (full or partial)
          → Supplier Invoice Recorded
            → Payment to Supplier
```

**Key rules:**
- PO creation does not affect stock.
- Stock increases only when goods are physically received and accepted.
- Partial delivery is supported; the PO remains open for the balance.
- Damaged goods at receiving are routed to DAMAGED stock state, not ON_HAND.
- Each receiving event creates an immutable stock movement record.

### 5.3 Supplier Return

Triggered by: damaged goods discovered after receipt, wrong items, warranty returns to supplier.
- References the original PO and receiving document.
- Creates a SUPPLIER_RETURN stock movement (reduces ON_HAND or DAMAGED).
- Credit note or refund from supplier is recorded.

---

## 6. Customers and Customer Accounts

### 6.1 Unified Customer Record

One customer record serves all three operations. A customer who buys retail and also places wholesale orders has a single record with a type flag.

| Field | Retail | Wholesale | Repair |
|-------|--------|-----------|--------|
| Customer name | ✅ | ✅ | ✅ |
| Phone / email | ✅ | ✅ | ✅ |
| Address | Optional | ✅ | Optional |
| Customer type | Retail / Wholesale / Both | | |
| Wholesale price tier | ❌ | ✅ | ❌ |
| Credit limit | ❌ | ❓ TBD | ❌ |
| Payment terms | ❌ | ❓ TBD | ❌ |
| Tax / VAT number | Optional | ❓ TBD | ❌ |
| Repair job history | ❌ | ❌ | ✅ |

### 6.2 Walk-In / Anonymous Customer

Retail sales can be processed without selecting a named customer. The system uses a system-defined "Walk-In Customer" record for these transactions. This preserves stock and financial traceability without requiring customer data collection for every sale.

### 6.3 Wholesale Customer Account

Wholesale customers have an account with:
- Assigned wholesale price tier
- Credit limit (❓ policy pending — OD-004)
- Payment terms
- Outstanding receivables balance
- Transaction history (quotations, orders, invoices, payments)

---

## 7. Inventory Management

### 7.1 Inventory Ledger Model

The inventory ledger is **append-only and immutable**. Every stock change — regardless of which operation caused it — creates a new movement record. Balances are derived by summing movements; they are never directly edited.

**Stock movement record fields:**
- Movement type (see table below)
- Product / Variant
- Warehouse
- Quantity (positive = in, negative = out)
- Stock state before and after
- Source document reference (PO number, sale ID, job card ID, etc.)
- Actor (user ID)
- Timestamp (UTC)
- Reason code (for adjustments and counts)
- Notes

### 7.2 Stock States

| State | Description | Sellable? |
|-------|-------------|-----------|
| ON_HAND | Available and in good condition | Yes |
| RESERVED | Committed to a confirmed order | No — awaiting dispatch |
| RESERVED_FOR_REPAIR | Held for a repair job | No |
| IN_TRANSIT | Dispatched from one warehouse, not yet received at destination | No |
| UNDER_REPAIR | Device is in the workshop (for device-level tracking) | No |
| DAMAGED | Received damaged or failed inspection | No — pending decision |
| QUARANTINE | Held for quality or compliance investigation | No |
| WRITTEN_OFF | Condemned and removed from usable stock | No |

**Available-to-sell formula (proposed — requires customer confirmation):**
```
Available = ON_HAND − RESERVED − RESERVED_FOR_REPAIR
```

### 7.3 All Stock Movement Types

| Movement Type | Triggered By | Stock Effect |
|--------------|-------------|-------------|
| PURCHASE_RECEIPT | Goods receiving | +ON_HAND |
| RETAIL_SALE | Confirmed retail sale | −ON_HAND |
| WHOLESALE_SALE | Wholesale invoice/dispatch | −ON_HAND |
| REPAIR_PARTS_CONSUMPTION | Parts recorded on job card | −ON_HAND |
| REPAIR_RESERVATION | Parts reserved for a job | ON_HAND → RESERVED_FOR_REPAIR |
| REPAIR_RESERVATION_RELEASE | Job cancelled or parts released | RESERVED_FOR_REPAIR → ON_HAND |
| RETAIL_RETURN | Retail return (resaleable) | +ON_HAND |
| RETAIL_RETURN_DAMAGED | Retail return (damaged) | +DAMAGED |
| WHOLESALE_RETURN | Wholesale return | +ON_HAND or +DAMAGED |
| SUPPLIER_RETURN | Return to supplier | −ON_HAND or −DAMAGED |
| TRANSFER_OUT | Stock dispatched between warehouses | −ON_HAND → +IN_TRANSIT |
| TRANSFER_IN | Stock received at destination warehouse | −IN_TRANSIT → +ON_HAND |
| ADJUSTMENT | Approved manual correction | ±ON_HAND |
| COUNT_ADJUSTMENT | Stock count variance approved | ±ON_HAND |
| WRITE_OFF | Stock condemned | −ON_HAND or −DAMAGED |
| DAMAGE_RECLASSIFY | Damaged stock cleared for resale | −DAMAGED → +ON_HAND |
| OPENING_BALANCE | Initial stock setup | +ON_HAND |

### 7.4 Stock Count Process

1. Controller initiates a count session for a warehouse.
2. System records expected quantity (from current ledger balance).
3. Controller records physical counted quantity per product/variant.
4. System calculates variance: Counted − Expected.
5. Variance is reviewed and approved by an authorized user.
6. On approval, a COUNT_ADJUSTMENT movement is created.
7. Original movements are preserved; only a new correcting movement is added.

---

## 8. Retail Sales Workflow (Complete)

**Actors:** Cashier/Salesperson (R-06), Branch Manager (R-03) for approvals  
**Trigger:** Customer arrives at counter

### 8.1 Sale Flow

```
Step 1 — INITIATION
  Select customer (search by name/phone) OR proceed as Walk-In
  Open new sale / POS session

Step 2 — PRODUCT SELECTION
  Search product by: name | SKU | barcode scan
  Select variant (color, storage, etc.)
  Enter quantity
  System checks: available-to-sell ≥ quantity requested
  If insufficient: show error — cannot proceed

Step 3 — PRICING AND DISCOUNTS
  Retail price applied from price list
  Cashier may apply discount up to configured threshold
  Above-threshold discount: requires manager PIN / approval
  Price override: requires manager authorization
  Tax calculated by backend at confirmation (not by cashier)

Step 4 — SALE CONFIRMATION
  Review cart: items, quantities, prices, discounts, tax, total
  System re-validates: stock, prices, permissions (server-side)
  Stock atomically reserved to prevent concurrent overselling

Step 5 — PAYMENT
  Select payment method(s): Cash | Card | Mobile Money | Split
  Cash: enter amount tendered → change calculated
  Card/Mobile: enter payment reference number
  Split: allocate amounts across methods

Step 6 — ATOMIC COMMIT
  Sale record created (snapshot of prices, discounts, tax at this moment)
  Payment record created
  Stock movement created: type = RETAIL_SALE
  Receipt generated

Step 7 — RECEIPT
  Print receipt | Download PDF | Display on screen
  Receipt shows: items, prices, discounts, tax, total, payment method, change, receipt number, date, branch, cashier

Step 8 — VOID (same day, authorized)
  Manager authorizes void
  Reversal movement created
  Original sale record preserved with VOIDED status
  Logged in audit trail

Step 9 — RETURN (within return window)
  Original receipt/transaction referenced (or looked up by customer name/date)
  Items and quantities selected for return
  Condition inspection: Resaleable | Damaged | Quarantine
  Route stock: Resaleable → ON_HAND | Damaged → DAMAGED
  Refund or exchange processed
  Return movement created; original sale preserved
```

### 8.2 Retail State Diagram

```
[New Sale] → [Cart Building] → [Confirmed] → [Payment Pending] → [Completed]
                                                                      ↓
                                                               [Voided] (same day)
                                                               [Return Processed]
```

---

## 9. Wholesale Sales Workflow (Complete)

**Actors:** Wholesale Sales Rep (R-07), Branch Manager (R-03) for approvals, Accountant (R-10) for credit  
**Trigger:** Wholesale customer enquiry or order request

### 9.1 Sale Flow

```
Step 1 — CUSTOMER ACCOUNT
  Select or create wholesale customer
  Verify customer type = Wholesale
  Check credit limit and outstanding balance (if credit sales enabled)

Step 2 — QUOTATION
  Create quotation:
    - Customer, validity date, payment terms
    - Products, variants, quantities
    - Wholesale price tier auto-applied
    - Volume discounts if configured (❓ policy pending)
    - Tax calculated by backend
  Stock NOT reserved during quotation
  Quotation PDF available for sharing with customer

Step 3 — QUOTATION RESPONSE
  Customer accepts → proceed to Step 4
  Customer declines → Quotation marked Declined
  Customer requests revision → Quotation amended (new version)

Step 4 — SALES ORDER
  Confirmed order created from quotation
  Stock checked and reserved: ON_HAND → RESERVED
  Credit limit re-checked if credit sale
  Order states: Draft | Confirmed | Partially Fulfilled | Fulfilled | Cancelled

Step 5 — FULFILLMENT / DISPATCH
  Full dispatch: all items dispatched in one delivery
  Partial dispatch: available items dispatched; remainder stays on order as backorder
  Packing list / delivery note generated

Step 6 — INVOICE
  Tax invoice generated on dispatch (or on order, depending on policy — ❓ TBD)
  Unique invoice number assigned (safe under concurrency)
  Invoice contains: customer details, PO reference, line items, prices, discounts, tax, total, payment terms, due date
  Stock movement: type = WHOLESALE_SALE
  Invoice is immutable after issuance; use credit note for corrections

Step 7 — PAYMENT
  Cash: immediate
  Bank transfer: payment reference and confirmation date recorded
  Credit: amount added to customer's receivables balance
  Payment allocated against specific invoice(s)
  Outstanding balance updated

Step 8 — WHOLESALE RETURN
  Customer returns items (damaged, wrong model, overstock)
  Original invoice referenced
  Condition inspection: Resaleable | Damaged
  Credit note issued against original invoice (not editing the invoice)
  Stock returned: WHOLESALE_RETURN movement
  Refund or account credit applied (❓ refund policy pending)
```

### 9.2 Wholesale Document States

| Document | States |
|---------|--------|
| Quotation | Draft → Sent → Accepted / Declined / Expired |
| Sales Order | Draft → Confirmed → Partially Fulfilled → Fulfilled / Cancelled |
| Invoice | Draft → Issued → Partially Paid → Paid / Overdue |
| Credit Note | Issued |

---

## 10. Repair and Service Workflow (Complete)

**Actors:** Service Desk (R-09), Technician (R-08), Branch Manager (R-03)  
**Trigger:** Customer brings device for repair or service

### 10.1 Repair Flow

```
Step 1 — DEVICE INTAKE
  Select or create customer record
  Create repair job card:
    - Job card number (auto-generated, unique)
    - Customer details
    - Device: brand, model, serial/IMEI (❓ TBD), color, storage
    - Reported fault (customer's description, free text)
    - Physical condition checklist:
        Screen: Intact | Cracked | Shattered
        Body: Good | Scratched | Dented | Broken
        Buttons/ports: Functional | Faulty
        Accessories received: Original box | Charger | Case | Other
    - Intake date and time

Step 2 — INTAKE RECEIPT
  Customer receives a job card receipt / intake slip
  Contains: job number, device description, reported fault, intake date, estimated completion (if known)

Step 3 — DIAGNOSIS
  Technician assigned to job
  Technician records:
    - Root cause of fault
    - Required repair work
    - Parts needed (selected from product catalog)
    - Estimated labour hours or fixed charge (❓ labour pricing model pending)
  Repair estimate calculated: Parts cost + Labour charge

Step 4 — CUSTOMER APPROVAL (for chargeable repairs)
  Estimate presented to customer (in-person, SMS, or phone call — ❓ communication method pending)
  Job status: Awaiting Customer Approval
  Customer decides:
    - Approves → job proceeds
    - Declines → device returned, no charge (or diagnostic fee if applicable — ❓ policy pending)
    - Negotiates → estimate revised

Step 5 — PARTS RESERVATION
  Required parts reserved in shared inventory
  Stock movement: REPAIR_RESERVATION (ON_HAND → RESERVED_FOR_REPAIR)
  If parts not in stock: flagged for purchase order (❓ external sourcing workflow TBD)

Step 6 — REPAIR EXECUTION
  Technician performs repair
  Parts consumed recorded:
    - Each part: product, quantity, unit cost (snapshot)
    - Stock movement: REPAIR_PARTS_CONSUMPTION
    - RESERVED_FOR_REPAIR balance decreases
  Technician notes recorded (what was done, what was replaced)

Step 7 — QUALITY CHECK
  Technician or senior tech tests repaired device
  Outcome: Pass → job moves to Ready for Collection
           Fail → returned to repair stage or escalated

Step 8 — CUSTOMER NOTIFICATION
  Customer notified device is ready (SMS/phone/in-person — ❓ channel pending)
  Job status: Ready for Collection

Step 9 — COLLECTION AND BILLING
  Invoice generated:
    - Parts charges (itemized)
    - Labour charge
    - Tax
    - Total
  Payment recorded (cash, card, mobile money — ❓ methods pending)
  Device handed over to customer
  Job card closed: status = Collected

Step 10 — POST-REPAIR WARRANTY (❓ policy pending)
  Repair warranty period begins (e.g., 30 days on parts and labour)
  If customer returns within warranty period:
    - Original job card referenced
    - New job card created and linked to original
    - No charge for warranty repair
    - Parts consumed under warranty tracked separately for cost management
```

### 10.2 Repair Job States

```
Intake Received
  → Awaiting Diagnosis
    → Awaiting Customer Approval
      → Approved / Declined
        → Parts Reserved
          → In Repair
            → Quality Check
              → Ready for Collection
                → Collected / Closed
                            ↓
                    [Warranty Return]
```

### 10.3 Repair and Shared Inventory — Critical Interaction

When a technician records parts consumed:
- The system writes a `REPAIR_PARTS_CONSUMPTION` movement to the same shared ledger that retail and wholesale use.
- Available-to-sell for those parts decreases for everyone.
- A part reserved for repair is unavailable for a retail sale.
- This is the primary cross-operation dependency and must be tested for concurrency.

---

## 11. Pricing, Discounts, and Payment Policies

### 11.1 Price Lists

| Price Type | Applies To | Set By |
|-----------|-----------|--------|
| Retail price | All retail sales | Admin / Purchasing Officer |
| Wholesale price | Wholesale orders | Admin / Branch Manager |
| Cost price | Internal costing only | Admin / Purchasing Officer |
| Repair labour rate | Repair billing | Admin / Branch Manager (❓ TBD) |

Each product has a retail price and a wholesale price. These are managed separately. A wholesale customer always pays the wholesale price (or their contracted variant) unless a manager overrides.

### 11.2 Discounts

| Discount Type | Applies To | Authorization |
|--------------|-----------|---------------|
| Line-item discount (%) | Retail, wholesale | Cashier up to configured threshold |
| Above-threshold discount | Retail, wholesale | Manager authorization required |
| Price override (absolute) | Retail | Manager authorization required |
| Volume discount | Wholesale | Configured per price tier (❓ TBD) |

The discount threshold (the percentage above which manager approval is needed) is **configurable in system settings** and must be confirmed by the customer.

### 11.3 Payment Methods (Pending Confirmation — OD-007)

| Method | Likely Retail | Likely Wholesale | Likely Repair |
|--------|--------------|-----------------|--------------|
| Cash | ✅ | ✅ | ✅ |
| Bank/EFTPOS card | ✅ | ✅ | ✅ |
| Bank transfer | ❓ | ✅ | ❓ |
| Mobile money | ❓ | ❓ | ❓ |
| Credit account | ❌ | ❓ TBD | ❌ |
| Split payment | ✅ | ❓ | ❓ |

Specific mobile money options depend on the country (OD-001 must be answered first).

### 11.4 Tax

Tax rules are fully pending confirmation of country and jurisdiction (OD-001). Until then:
- The system will be built to support configurable tax rates and inclusive/exclusive pricing.
- Tax is always calculated server-side; client-supplied totals are rejected.
- Tax snapshots are stored on each transaction so historical records remain accurate if rates change.

---

## 12. Returns, Refunds, and Warranties

### 12.1 Return Policies (All Pending — OD-006)

| Policy | Retail | Wholesale | Repair |
|--------|--------|-----------|--------|
| Return window | ❓ TBD | ❓ TBD | ❓ TBD (warranty period) |
| Original document required | ❓ TBD | Yes (invoice) | Yes (job card) |
| Condition inspection | Required | Required | N/A |
| Who authorizes | ❓ TBD | ❓ TBD | ❓ TBD |
| Refund method | ❓ TBD | ❓ TBD | ❓ TBD |
| Stock destination | ON_HAND / DAMAGED | ON_HAND / DAMAGED | N/A |

### 12.2 Return Processing Rules (Proposed)

- Original sale/invoice/job card is never edited.
- A return creates a new movement record (reversal).
- A refund cannot exceed the original amount paid.
- Duplicate refunds are blocked by the system (idempotency).
- Returned stock is inspected; condition determines where it goes (ON_HAND or DAMAGED).

### 12.3 Product Warranty vs. Repair Warranty

| Type | Description | Tracked By |
|------|-------------|-----------|
| Product warranty | Manufacturer or business warranty on new products sold | Product catalog — warranty policy field |
| Repair warranty | Guarantee on the repair work and parts used | Repair job card — warranty expiry date |

Both types allow a customer to return for no-charge service within the warranty period. The system will track warranty expiry dates per sold unit (if serial tracking is enabled) or per transaction date.

---

## 13. Reports and Business Analytics

### 13.1 Agreed Essential Reports

| Report | Operation | Key Filters | Access |
|--------|-----------|------------|--------|
| Stock on hand | All | Warehouse, category, date | Manager, Owner, Inventory |
| Stock movement history | All | Product, type, date range, actor | Manager, Owner, Auditor |
| Low-stock / reorder alerts | All | Warehouse, threshold | Manager, Inventory, Purchasing |
| Purchase orders report | Purchasing | Supplier, status, date | Manager, Owner, Purchasing |
| Retail sales report | Retail | Cashier, product, date, payment method | Manager, Owner, Accountant |
| Wholesale sales report | Wholesale | Customer, rep, date, status | Manager, Owner, Accountant |
| Repair revenue report | Repair | Technician, status, date | Manager, Owner, Accountant |
| Receivables (outstanding) | Wholesale | Customer, aging, date | Manager, Owner, Accountant |
| Supplier payables | Purchasing | Supplier, due date | Manager, Owner, Accountant |
| Repair job status | Repair | Technician, status, date | Manager, Service Desk |
| Gross margin estimate | All | Date, operation, category | Owner, Accountant |
| Audit log | All | User, action type, date | Admin, Owner, Auditor |

### 13.2 Report Integrity Rules

- Every report is calculated from real backend queries; no hardcoded numbers.
- Reports define their formula, date range, timezone, scope, and known exclusions.
- Gross margin is labeled as an estimate and excludes overhead, shipping, and unallocated costs.
- Report totals reconcile to source transaction records.
- Sensitive exports (financial data) are permission-controlled and logged in the audit trail.

### 13.3 Export Formats

- Invoice and receipt PDF: **Must** (customer-facing documents)
- Stock and sales reports CSV: **Should**
- Financial reports XLSX: **Should**
- Background job for large exports (to avoid timeouts): **Should**

---

## 14. Security and Audit Requirements

### 14.1 Authentication

- Username + password login; password hashed with Argon2id or bcrypt.
- JWT access tokens (short-lived) + refresh tokens (longer-lived, rotated on use).
- Failed login attempts are rate-limited and logged.
- Account lockout after N consecutive failures (N to be configured).
- Secure password reset via registered email with expiring token.

### 14.2 Authorization

- Role-based access control enforced server-side.
- Hiding a UI control is not authorization; every protected endpoint validates permissions.
- Branch/warehouse scope is enforced: users cannot read or modify data outside their assigned scope.
- Object-level authorization prevents one user accessing another user's draft documents.

### 14.3 Audit Trail

- All create, update, delete, and status-change actions are logged.
- Log record contains: user ID, timestamp, action type, entity type, entity ID, before/after values (for edits), source IP.
- Audit log is append-only and immutable; no user, including admin, can delete or modify audit entries.
- Audit log is accessible to Admin, Owner, and Auditor roles.

### 14.4 Data Security

- No passwords, tokens, or payment credentials appear in logs, error messages, or API responses.
- Sensitive identifiers (IMEI, payment references) are masked in exports where full values are not needed.
- All secrets are stored in environment variables or a secret manager; no credentials in source code.
- HTTPS enforced in production.
- CORS restricted to approved origins.

---

## 15. Non-Functional Requirements

| ID | Category | Requirement | Priority |
|----|---------|-------------|----------|
| NFR-001 | Performance | POS checkout completes within 3 seconds under normal load | Must |
| NFR-002 | Performance | Product search returns results within 2 seconds for a catalog of up to 10,000 SKUs | Must |
| NFR-003 | Performance | Report generation for 30-day date ranges completes within 10 seconds | Should |
| NFR-004 | Concurrency | Two simultaneous sales of the same last-in-stock item cannot both succeed | Must |
| NFR-005 | Availability | System available during business hours; planned downtime during off-peak | Should |
| NFR-006 | Data integrity | A failed transaction (network error, timeout) leaves no partial stock or financial changes | Must |
| NFR-007 | Scalability | Architecture supports adding additional branches without schema redesign | Should |
| NFR-008 | Security | No critical or high-severity security vulnerabilities at release | Must |
| NFR-009 | Usability | A trained cashier can complete a standard retail sale in under 90 seconds | Should |
| NFR-010 | Usability | WCAG 2.2 AA accessibility target for all primary screens | Should |
| NFR-011 | Auditability | Every stock balance is fully reconcilable to the movement ledger | Must |
| NFR-012 | Accuracy | All monetary calculations use decimal-safe types; no floating-point rounding errors | Must |
| NFR-013 | Recoverability | System can be restored from backup within agreed RTO/RPO (❓ targets pending) | Must |
| NFR-014 | Maintainability | All API endpoints documented in OpenAPI 3.x; documentation generated from code | Should |

---

## 16. Discovery Status Summary

| Topic | Status |
|-------|--------|
| Business type (Retail + Wholesale + Repair) | ✅ Confirmed |
| All three operations in Release 1 | ✅ Confirmed |
| Shared platform architecture | ✅ Confirmed |
| Product categories and attributes | ✅ Documented — Pending customer review |
| Inventory ledger model | ✅ Documented — Pending customer review |
| Retail workflow | ✅ Documented — Pending customer review |
| Wholesale workflow | ✅ Documented — Pending customer review |
| Repair workflow | ✅ Documented — Pending customer review |
| Purchasing and suppliers | ✅ Documented — Pending customer review |
| Customers and accounts | ✅ Documented — Pending customer review |
| Pricing and discounts | ✅ Documented (structure) — Pending policy decisions |
| Returns and warranties | ✅ Documented (structure) — Pending policy decisions |
| Reports and analytics | ✅ Documented — Pending customer review |
| Security and audit | ✅ Documented — Pending customer review |
| Country / currency / tax | ⏳ Pending — OD-001 |
| Branches and warehouses | ⏳ Pending — OD-003 |
| Serial / IMEI tracking | ⏳ Pending — OD-002 |
| Credit sales policy | ⏳ Pending — OD-004 |
| Costing method | ⏳ Pending — OD-005 |
| Return policies | ⏳ Pending — OD-006 |
| Payment methods | ⏳ Pending — OD-007 |
| POS hardware | ⏳ Pending — OD-009 |
| Hosting and connectivity | ⏳ Pending — OD-007, OD-008 |

---

## 17. Gate 1 — Customer Approval Required

This document, together with all Phase 1 deliverables, is submitted for customer review.

**Customer must confirm:**
1. The business profile and operations are correctly described.
2. The proposed workflows for retail, wholesale, and repair are accurate.
3. The stakeholder roles and permissions are correct.
4. The MVP scope (Must/Should/Could) is acceptable.
5. All confirmed business rules are correct.
6. The open decisions list is complete and prioritized correctly.

**Phase 2 does not begin until explicit written approval is received.**

---

*Phase 1 version 2.0. All workflows and rules marked "Proposed" are based on standard electronics business practice and require customer confirmation before implementation.*
