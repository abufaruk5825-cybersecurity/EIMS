# EIMS — Transaction and Financial Data Architecture
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## 1. Financial Design Principles

| Principle | Implementation |
|-----------|---------------|
| Decimal safety | All monetary values stored as `DECIMAL(19,4)` — never `FLOAT` or `DOUBLE` |
| Backend authority | All totals, taxes, and discounts are calculated server-side. Client-submitted totals are ignored and recalculated |
| Snapshot immutability | Sale items, invoice items, and credit note items store price/tax/discount at the time of transaction. Catalog changes afterward have no effect on historical documents |
| Document immutability | Finalized invoices and receipts are never edited. Corrections use credit notes (wholesale) or return/void workflows (retail) |
| Atomic commits | Sale + payment + stock movement are written in one `prisma.$transaction()`. Partial commits are impossible |
| Idempotency | Duplicate payment submissions are blocked by unique constraints on payment references |
| UTC storage | All timestamps stored in UTC; displayed in configured business timezone |

---

## 2. Monetary Precision

```
DECIMAL(19, 4) allows values up to:
  999,999,999,999,999.9999
  
Examples:
  Unit price:  $349.0000
  Discount:      $17.4500  (5% of 349)
  Tax:           $60.4155  (18% of 335.55) — stored precisely
  Line total:  $396.0000
  
Rounding rule (pending OD-001 confirmation):
  ROUND_HALF_UP at 4 decimal places during calculation
  Final display rounded to 2 decimal places for the user
  
Never use JavaScript Number for financial arithmetic — use Decimal.js or the
Prisma Decimal type which maps to PostgreSQL DECIMAL.
```

---

## 3. Tax Architecture

Tax rules depend on country confirmation (OD-001). The schema is designed to support any configuration:

```
tax_rates table:
  id, name, rate (DECIMAL 5,4), isInclusive (BOOLEAN), isDefault, isActive

settings.taxMode = 'INCLUSIVE' | 'EXCLUSIVE'

Tax calculation (backend only):

EXCLUSIVE mode (price does not include tax):
  lineSubtotal = quantity × unitPrice × (1 − discountPct / 100)
  taxAmount    = lineSubtotal × taxRate
  lineTotal    = lineSubtotal + taxAmount

INCLUSIVE mode (price already includes tax):
  lineTotal    = quantity × unitPrice × (1 − discountPct / 100)
  taxAmount    = lineTotal − (lineTotal / (1 + taxRate))
  lineSubtotal = lineTotal − taxAmount
```

Each sale item and invoice item stores its own `taxPct` snapshot. If the tax rate changes in the future, historical documents retain the rate that was in effect at the time of the transaction.

---

## 4. Invoice Numbering

Invoice and receipt numbers must be:
- Unique across all documents of their type
- Sequential (for audit and compliance)
- Generated safely under concurrent load (two simultaneous sales must not get the same number)

**Implementation using PostgreSQL sequences:**

```sql
-- One sequence per document type
CREATE SEQUENCE retail_receipt_seq START 1 INCREMENT 1;
CREATE SEQUENCE wholesale_invoice_seq START 1 INCREMENT 1;
CREATE SEQUENCE repair_invoice_seq START 1 INCREMENT 1;
CREATE SEQUENCE purchase_order_seq START 1 INCREMENT 1;
CREATE SEQUENCE repair_job_seq START 1 INCREMENT 1;
CREATE SEQUENCE quotation_seq START 1 INCREMENT 1;
```

```typescript
// In NestJS service, inside the transaction:
const seqResult = await tx.$queryRaw<[{nextval: bigint}]>`
  SELECT nextval('retail_receipt_seq')
`;
const receiptNumber = `RET-${String(seqResult[0].nextval).padStart(5, '0')}`;
// e.g. RET-00412
```

The prefix (`RET-`, `INV-`, `RPR-`) is configurable in `settings`. PostgreSQL sequences are atomic and never produce duplicates even under high concurrency.

---

## 5. Financial Document Flow

### 5.1 Retail Sale Financial Flow

```
[Sale Completed]
  │
  ├─ sale record (subtotal, discountTotal, taxTotal, total)
  ├─ sale_items (snapshots — immutable after completion)
  ├─ sale_payments (one or more payment methods)
  └─ stock_movements (one per line item)

[Void Requested] (manager, same day)
  │
  ├─ sale.status → VOIDED
  ├─ stock_movements (RETAIL_RETURN movement — reversal)
  └─ audit_log (voidedBy, timestamp, reason)
  ← Original sale_items and sale_payments: NOT touched

[Retail Return]
  │
  ├─ sale_return record (linked to original sale)
  ├─ sale_return_items (condition inspection result)
  ├─ stock_movements (RETAIL_RETURN or RETAIL_RETURN_DAMAGED)
  └─ Payment reversal if refund issued
  ← Original sale: NOT touched
```

### 5.2 Wholesale Financial Flow

```
[Quotation]
  quotations, quotation_items
  → Stock NOT reserved; no financial record

[Sales Order confirmed from Quotation]
  sales_orders, sales_order_items
  → Stock reserved (stock_movements: REPAIR_RESERVATION pattern)

[Invoice issued on dispatch]
  wholesale_invoices, wholesale_invoice_items (snapshots — immutable)
  → Stock movement: WHOLESALE_SALE
  → invoice.status = ISSUED

[Payment received]
  wholesale_payments (one per payment event)
  → invoice.paidAmount += payment.amount
  → invoice.status = PARTIALLY_PAID | PAID

[Credit note issued]
  credit_notes, credit_note_items (linked to original invoice)
  → Stock movement: WHOLESALE_RETURN
  ← Original invoice: NOT edited
```

### 5.3 Repair Financial Flow

```
[Job card created — no financial record yet]

[Invoice generated at collection]
  repair_invoices (partsTotal + labourCharge + taxTotal)
  repair_invoice.status = ISSUED
  → Repair parts already consumed via stock_movements during repair execution

[Payment received]
  repair_payments
  → invoice.paidAmount += amount
  → invoice.status = PARTIALLY_PAID | PAID
```

---

## 6. Payment Allocation

A single invoice can receive multiple payments (partial payments, split across different methods):

```
wholesale_invoice: total = $5,200.00

Payment 1 (Day 0): cash $2,000.00  → paidAmount = 2,000  → status = PARTIALLY_PAID
Payment 2 (Day 7): bank $3,200.00  → paidAmount = 5,200  → status = PAID
```

Each payment is a separate row in `wholesale_payments`. The invoice's `paidAmount` is the sum of its payment rows. The status is computed from: `paidAmount >= total → PAID`, `paidAmount > 0 → PARTIALLY_PAID`, else `ISSUED`.

For the past-due logic: if `dueDate < now AND status != PAID` → `status = OVERDUE`. This can be a computed value or a scheduled job depending on implementation preference.

---

## 7. Receivables and Payables Tracking

**Receivables** (what wholesale customers owe):

```sql
-- Outstanding receivables view
SELECT
  c.name AS customer,
  wi.invoiceNumber,
  wi.total,
  wi.paidAmount,
  (wi.total - wi.paidAmount) AS outstanding,
  wi.dueDate,
  CASE WHEN wi.dueDate < NOW() THEN 'OVERDUE' ELSE 'CURRENT' END AS agingStatus
FROM wholesale_invoices wi
JOIN sales_orders so ON wi.orderId = so.id
JOIN customers c ON so.customerId = c.id
WHERE wi.status IN ('ISSUED', 'PARTIALLY_PAID', 'OVERDUE')
ORDER BY wi.dueDate;
```

**Payables** (what the business owes to suppliers):

```sql
SELECT
  s.name AS supplier,
  si.invoiceRef,
  si.amount,
  si.paidAmount,
  (si.amount - si.paidAmount) AS outstanding,
  si.dueDate
FROM supplier_invoices si
JOIN suppliers s ON si.supplierId = s.id
WHERE si.status IN ('UNPAID', 'PARTIAL')
ORDER BY si.dueDate;
```

---

## 8. Gross Margin (Estimate)

Gross margin is calculated as an estimate because:
- The costing method (FIFO / weighted average) is pending confirmation (OD-005).
- Overhead, shipping, and unallocated costs are excluded.
- It is explicitly labeled "estimate" in all reports.

```
Gross Margin per sale line =
  (unitPriceSnapshot − costPriceAtTimeOfSale) × quantity

Where costPriceAtTimeOfSale comes from the product_variant.costPrice
at the time the sale was completed (snapshot should be stored in sale_items
once the costing method decision is made).
```

Until OD-005 is confirmed, gross margin reports will note: *"Costing method not yet confirmed. This estimate uses the last recorded cost price and does not account for FIFO or weighted average adjustments."*

---

## 9. Financial Integrity Checks

| Check | Query / Mechanism |
|-------|------------------|
| Sale total = sum of payments | Enforced in SalesService before commit |
| Invoice total ≥ paidAmount | Enforced in PaymentService before recording |
| Refund ≤ original paid amount | Enforced in ReturnService before processing |
| No duplicate payment reference | UNIQUE constraint on `(invoiceId, reference)` for bank transfers |
| Atomic sale | `prisma.$transaction()` — all or nothing |
| Snapshot integrity | `sale_items.unitPriceSnapshot` stored at commit time — no reference to live prices |
| Tax snapshot | `sale_items.taxPct` stored at commit time — rate changes don't affect history |

---

## 10. Accounting System Boundary

**EIMS is not an accounting system.** It is an inventory management and invoicing system. The financial boundary is:

| In EIMS scope | Out of EIMS scope |
|--------------|------------------|
| Retail receipts | General ledger |
| Wholesale invoices | Journal entries |
| Repair invoices | Trial balance |
| Credit notes | Profit and loss statement |
| Payment recording | Balance sheet |
| Receivables tracking | VAT returns |
| Payables tracking | Tax filings |
| Gross margin estimate | Formal profit and loss |

If the customer requires accounting integration (OD-010), EIMS will expose a webhook or export endpoint that pushes finalized financial documents to the external system (e.g., QuickBooks, Xero, Sage). That integration is deferred to a later release.
