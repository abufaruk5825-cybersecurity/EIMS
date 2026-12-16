# EIMS — Business Rules Register
**Version:** 2.0 — Final Draft for Customer Approval  
**Status:** Awaiting Customer Approval (GATE 1)  
**Last Updated:** 2025-07

---

## Status Key

| Status | Meaning |
|--------|---------|
| ✅ Confirmed | Customer has explicitly approved this rule |
| ⚠ Proposed | Standard industry practice; needs customer confirmation before implementation |
| ❓ Pending | Cannot be defined until a specific customer decision is received |
| ❌ Excluded | Explicitly out of scope for Release 1 |

---

## Section 1 — Product and Catalog Rules

| ID | Rule | Status | Notes |
|----|------|--------|-------|
| BR-001 | SKU must be unique across the entire product catalog | ⚠ Proposed | Confirm: system-wide uniqueness (recommended) |
| BR-002 | A product cannot be deleted if it has any transaction history | ⚠ Proposed | Archive/deactivate instead; preserves all historical references |
| BR-003 | Deactivated products remain visible in historical records (invoices, job cards) | ⚠ Proposed | Catalog changes must not alter history |
| BR-004 | Multiple barcodes may be assigned to one product/variant | ⚠ Proposed | Supports supplier barcode + retail barcode |
| BR-005 | Each barcode value must be unique across all products in the system | ⚠ Proposed | Prevents scan ambiguity |
| BR-006 | A product requires at minimum: name, SKU, category, unit of measure | ⚠ Proposed | Minimum viable record for all three operations |
| BR-007 | Each product variant (e.g., 128GB Black vs. 256GB Black) has its own distinct stock balance | ⚠ Proposed | Standard for electronics |
| BR-008 | A selling price of zero is not permitted unless explicitly authorized by an admin | ⚠ Proposed | Prevents accidental free sales |
| BR-009 | Cost price is visible only to roles with cost-price permission (R-01, R-02, R-03, R-05, R-10) | ⚠ Proposed | Customer to confirm which roles see cost |
| BR-010 | Repair parts are products in the shared catalog; they carry a cost price, barcode, and stock balance | ✅ Confirmed | Required for parts-consumption tracking in repair |
| BR-011 | Retail price and wholesale price are stored separately per product/variant | ✅ Confirmed | Confirmed by operation design |
| BR-012 | Serial number / IMEI tracking rules (uniqueness, lifecycle, state transitions) | ❓ Pending | Decision OD-002 required |
| BR-013 | Product warranty policy (duration, terms) is configurable per product | ⚠ Proposed | Required for repair warranty checks |

---

## Section 2 — Inventory Rules

| ID | Rule | Status | Notes |
|----|------|--------|-------|
| BR-020 | Stock balances are derived by summing movement records; they are never directly edited | ⚠ Proposed | Fundamental integrity rule — non-negotiable |
| BR-021 | Every stock movement references a source document, actor, timestamp, warehouse, and quantity | ⚠ Proposed | Full traceability requirement |
| BR-022 | Negative stock (available-to-sell below zero) is not permitted without explicit, authorized, audited exception | ⚠ Proposed | Customer to confirm whether any exception is needed |
| BR-023 | Available-to-sell = ON_HAND minus RESERVED minus RESERVED_FOR_REPAIR | ⚠ Proposed | Customer must confirm this formula |
| BR-024 | Stock adjustments above a configured threshold require a second approval before posting | ⚠ Proposed | Threshold value to be confirmed by customer |
| BR-025 | Every stock count must record: expected quantity, counted quantity, variance, reason, approver | ⚠ Proposed | Standard audit and compliance requirement |
| BR-026 | A stock count adjustment creates a new COUNT_ADJUSTMENT movement; prior movements are never altered | ⚠ Proposed | Ledger immutability |
| BR-027 | Repair parts consumption is recorded as a REPAIR_PARTS_CONSUMPTION movement in the shared ledger | ✅ Confirmed | Same ledger as retail and wholesale |
| BR-028 | Parts reserved for a repair job are excluded from available-to-sell; they cannot be sold at retail or wholesale | ⚠ Proposed | Customer to confirm reservation behavior |
| BR-029 | Multi-warehouse transfer: stock is IN_TRANSIT from dispatch until destination warehouse confirms receipt | ⚠ Proposed | Applies if multi-warehouse — OD-003 pending |
| BR-030 | Transfer discrepancies at receiving (shortage, overage, damage) are recorded and require approval | ⚠ Proposed | Standard logistics rule |
| BR-031 | Low-stock thresholds and reorder point values are configurable per product per warehouse | ⚠ Proposed | Operational flexibility |
| BR-032 | Reorder suggestions are estimates only; they do not automatically create purchase orders | ⚠ Proposed | Manager initiates PO from suggestion |

---

## Section 3 — Purchasing Rules

| ID | Rule | Status | Notes |
|----|------|--------|-------|
| BR-040 | Stock only increases when goods are physically received and accepted; PO creation has no stock effect | ⚠ Proposed | PO = intent; receipt = fact |
| BR-041 | A purchase order must have at least one line item with a quantity greater than zero | ⚠ Proposed | Basic validation |
| BR-042 | Partial delivery is supported; the PO remains open for undelivered quantities | ⚠ Proposed | Standard purchasing workflow |
| BR-043 | Goods received in a damaged or unacceptable condition are routed to DAMAGED stock state, not ON_HAND | ⚠ Proposed | Quarantine before resolution decision |
| BR-044 | A purchase order approval step (before ordering) is required | ❓ Pending | Customer must confirm whether approval is needed and by whom — OD pending |
| BR-045 | A supplier return must reference the original purchase order or receiving document | ⚠ Proposed | Traceability |
| BR-046 | The costing method (weighted average / FIFO / specific identification) must be applied consistently | ❓ Pending | Customer must select method — OD-005 |
| BR-047 | Supplier invoice reference number must be recorded for each received delivery | ⚠ Proposed | Accounts payable traceability |

---

## Section 4 — Retail Sales Rules

| ID | Rule | Status | Notes |
|----|------|--------|-------|
| BR-050 | A retail sale cannot be completed if any line item has insufficient available stock | ⚠ Proposed | Prevents overselling |
| BR-051 | The sale record, payment record, and stock movement are committed as one atomic transaction | ⚠ Proposed | No partial commits; failure rolls back all changes |
| BR-052 | Discounts above a configured percentage threshold require manager authorization before the sale can proceed | ⚠ Proposed | Threshold to be confirmed by customer |
| BR-053 | Price override (changing the listed price) requires manager authorization | ⚠ Proposed | Same approval as above-threshold discount |
| BR-054 | Each retail sale generates a unique receipt/invoice number sequentially and safely under concurrency | ⚠ Proposed | Format to be confirmed by customer |
| BR-055 | A walk-in sale can be processed without linking a named customer | ⚠ Proposed | A system walk-in customer record is used |
| BR-056 | A finalized sale cannot be edited; void (same day) or return workflows apply | ⚠ Proposed | Financial document immutability |
| BR-057 | Sale void requires manager authorization and may only be performed within a configured time window | ❓ Pending | Void window and authority to be confirmed |
| BR-058 | Tax is calculated by the backend at sale confirmation; client-submitted tax totals are ignored and recalculated | ⚠ Proposed | Security and accuracy rule |
| BR-059 | The receipt stores a snapshot of product name, SKU, price, discount, and tax at the time of sale; catalog changes after the sale do not alter the receipt | ⚠ Proposed | Historical accuracy |

---

## Section 5 — Wholesale Sales Rules

| ID | Rule | Status | Notes |
|----|------|--------|-------|
| BR-060 | Wholesale customers pay a wholesale price, not the retail price | ✅ Confirmed | Confirmed by operation design |
| BR-061 | Stock is not reserved during the quotation stage; it is reserved when the quotation is converted to a confirmed order | ⚠ Proposed | Customer to confirm: should quotation stage soft-reserve? |
| BR-062 | Credit sales require a credit limit check at order confirmation; the order is blocked if the customer is over limit | ❓ Pending | Credit policy to be confirmed — OD-004 |
| BR-063 | Credit limit is set per wholesale customer account and is configurable by authorized roles | ❓ Pending | Credit policy to be confirmed — OD-004 |
| BR-064 | A wholesale invoice is a formal tax document and cannot be edited after issuance; use a credit note for corrections | ⚠ Proposed | Accounting integrity |
| BR-065 | Partial delivery is supported; undelivered items remain on the sales order as a backorder | ⚠ Proposed | Customer to confirm backorder behavior |
| BR-066 | A wholesale invoice stores a snapshot of prices, discounts, payment terms, and tax at the time of issuance | ⚠ Proposed | Historical accuracy |
| BR-067 | Volume discount rules (if any) are configured per price tier; they are applied by the backend, not by the sales rep manually | ⚠ Proposed | Volume discount policy pending |

---

## Section 6 — Repair and Service Rules

| ID | Rule | Status | Notes |
|----|------|--------|-------|
| BR-070 | Every repair job is assigned a unique job card number | ⚠ Proposed | Format to be confirmed |
| BR-071 | A repair job requires at minimum: customer link, device description, reported fault, and intake date/time | ⚠ Proposed | Minimum fields for a valid job card |
| BR-072 | Labour charges and parts charges are separately itemized on the repair invoice | ⚠ Proposed | Customer to confirm invoice layout |
| BR-073 | Parts consumed in a repair are deducted from shared inventory via a REPAIR_PARTS_CONSUMPTION movement | ✅ Confirmed | Same ledger as retail and wholesale |
| BR-074 | A chargeable repair estimate must be presented to and accepted by the customer before billable work begins | ⚠ Proposed | Customer to confirm whether always required |
| BR-075 | Repair warranty period is configurable per business (e.g., 30 days on parts and labour) | ❓ Pending | Policy to be confirmed — OD-013 |
| BR-076 | A warranty repair is not charged to the customer for parts and labour within the warranty period | ❓ Pending | Warranty terms to be confirmed |
| BR-077 | A job card cannot be closed until all parts are recorded as consumed and payment is confirmed | ⚠ Proposed | Workflow completion integrity |
| BR-078 | If a repair is declined by the customer after diagnosis, a diagnostic/assessment fee may apply | ❓ Pending | Fee policy to be confirmed |
| BR-079 | Parts reserved for a repair job cannot be sold at retail or wholesale while the reservation is active | ⚠ Proposed | Shared inventory contention rule |
| BR-080 | Device serial/IMEI on the job card must match a serialized product record if serial tracking is enabled | ❓ Pending | Depends on serial tracking decision — OD-002 |

---

## Section 7 — Returns and Refund Rules

| ID | Rule | Status | Notes |
|----|------|--------|-------|
| BR-090 | The return window (days) is configurable separately for retail, wholesale, and repair | ❓ Pending | Policies to be confirmed — OD-006 |
| BR-091 | A retail return must reference the original sale transaction unless the manager explicitly waives this requirement | ⚠ Proposed | Customer to confirm whether exceptions are allowed |
| BR-092 | Returned goods are physically inspected; condition determines the destination stock state (ON_HAND / DAMAGED / QUARANTINE) | ⚠ Proposed | Standard returns inspection |
| BR-093 | A refund amount cannot exceed the original amount paid on the referenced transaction | ⚠ Proposed | Customer to confirm whether exceptions exist |
| BR-094 | The system prevents duplicate refunds on the same transaction (idempotency) | ⚠ Proposed | Financial integrity |
| BR-095 | The original sale/invoice record is never modified after a return; a separate reversal movement is created | ⚠ Proposed | Financial document immutability |
| BR-096 | Refund method (cash / store credit / exchange) is configured per business policy | ❓ Pending | Policy to be confirmed — OD-006 |
| BR-097 | A wholesale return generates a credit note against the original invoice; it does not edit the invoice | ⚠ Proposed | Accounting integrity |

---

## Section 8 — Financial and Transaction Rules

| ID | Rule | Status | Notes |
|----|------|--------|-------|
| BR-100 | All monetary values are stored using decimal-safe types (not floating-point binary) | ⚠ Proposed | No rounding errors in financial records |
| BR-101 | All order totals, taxes, and discounts are calculated by the backend; client-submitted calculations are rejected | ⚠ Proposed | Security and accuracy |
| BR-102 | Timestamps are stored in UTC; displayed in the configured business timezone | ⚠ Proposed | Timezone to be confirmed — OD-001 |
| BR-103 | Tax calculation method (price-inclusive or price-exclusive) is configured at the system level | ❓ Pending | Country and tax rules to be confirmed — OD-001 |
| BR-104 | Invoice numbers are unique, sequential, and generated safely under concurrent transaction load | ⚠ Proposed | Format prefix to be confirmed |
| BR-105 | Finalized financial documents (invoices, receipts, credit notes) cannot be edited; approved correction workflows apply | ⚠ Proposed | Accounting integrity |
| BR-106 | Historical invoices retain the price, tax, discount, and product snapshot at the time of transaction | ⚠ Proposed | Catalog changes must not alter history |
| BR-107 | Gross margin is calculated only using the confirmed costing method and labeled as an estimate | ❓ Pending | Costing method to be confirmed — OD-005 |
| BR-108 | Partial payments, split payments, and account credit allocations are supported as configured | ⚠ Proposed | Payment policies pending — OD-007 |

---

## Section 9 — Security and Audit Rules

| ID | Rule | Status | Notes |
|----|------|--------|-------|
| BR-110 | All create, update, delete, void, and status-change actions are logged with user ID, timestamp, entity, and before/after values | ⚠ Proposed | Non-negotiable compliance requirement |
| BR-111 | Audit log records are immutable; no user, including admin, can delete or modify them | ⚠ Proposed | Compliance and legal protection |
| BR-112 | Permissions are enforced server-side; hiding a UI control is not sufficient authorization | ⚠ Proposed | Security rule |
| BR-113 | Branch and warehouse data isolation is enforced; users cannot read or modify data outside their assigned scope | ⚠ Proposed | Data security |
| BR-114 | Failed login attempts are rate-limited; accounts are locked after a configured number of consecutive failures | ⚠ Proposed | Brute-force protection |
| BR-115 | Passwords are hashed using Argon2id or bcrypt; plaintext passwords are never stored or logged | ⚠ Proposed | Security standard |
| BR-116 | Sensitive identifiers (IMEI, payment references, card numbers) are masked in logs, exports, and non-essential screens | ⚠ Proposed | Privacy protection |
| BR-117 | Secrets and credentials are stored in environment variables or a secret manager; none appear in source code | ⚠ Proposed | Security rule |

---

## Summary of Rule Statuses

| Status | Count |
|--------|-------|
| ✅ Confirmed | 5 |
| ⚠ Proposed (needs confirmation) | 72 |
| ❓ Pending (blocked on a decision) | 15 |
| ❌ Excluded | 0 |

**All Proposed rules are based on standard electronics business practice. No rule is implemented until the customer approves it. Pending rules cannot be resolved until the linked open decisions are answered.**
