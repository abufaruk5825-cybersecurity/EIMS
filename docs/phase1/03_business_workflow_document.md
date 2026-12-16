# EIMS — Business Workflow Document
**Version:** 1.1  
**Status:** Draft — Pending Customer Validation  
**Last Updated:** 2025-07

---

## 1. Shared Entities Flow

All three operations draw from and write back to the same shared platform. The diagram below shows the dependency:

```
┌─────────────────────────────────────────────────────────┐
│                  SHARED PLATFORM                        │
│  Product Catalog │ Inventory Ledger │ Customer Records  │
│  Supplier Records│ Auth & Permissions│ Audit Trail      │
└─────────┬────────┴────────┬─────────┴────────┬──────────┘
          │                 │                  │
     ┌────▼────┐      ┌─────▼─────┐     ┌──────▼──────┐
     │  RETAIL │      │ WHOLESALE │     │   REPAIR    │
     │   POS   │      │   SALES   │     │   SERVICE   │
     └─────────┘      └───────────┘     └─────────────┘
```

**Key rule:** Stock is a single ledger. A unit sold at retail, reserved for a wholesale order, or consumed in a repair job all affect the same available-to-sell balance.

---

## 2. Purchasing and Receiving Workflow

**Actors:** Purchasing Officer, Inventory Controller, Approver (if approval required)  
**Trigger:** Reorder alert, manual request, or seasonal planning

```
1. PURCHASE REQUEST (optional)
   └─ Purchasing Officer creates request with product, qty, estimated cost
   └─ Approval by manager (❓ approval chain pending)

2. PURCHASE ORDER
   └─ PO raised against confirmed supplier
   └─ Items: product/variant, qty, agreed unit cost, expected delivery
   └─ States: Draft → Submitted → Approved → Partially Received → Received → Closed / Cancelled

3. GOODS RECEIVING
   └─ Receiving officer matches delivered goods to PO
   └─ Partial delivery supported (remaining qty stays open)
   └─ Each accepted item line:
       └─ Creates stock movement: type = PURCHASE_RECEIPT
       └─ Stock state = ON_HAND (or DAMAGED / QUARANTINE for rejected items)
   └─ Serial/IMEI recorded per unit if serial tracking is enabled (❓ TBD)
   └─ Discrepancies (shortage / overage / damage) recorded and routed for approval

4. SUPPLIER INVOICE
   └─ Linked to one or more POs
   └─ Payable amount recorded
   └─ Payment terms applied (❓ terms pending)

5. SUPPLIER RETURN
   └─ Triggered by: damaged, wrong item, warranty return
   └─ Stock movement: type = SUPPLIER_RETURN (reduces ON_HAND or DAMAGED)
   └─ Credit note or refund from supplier recorded
```

**Stock Impact:** ON_HAND increases only when goods are physically received and accepted.

---

## 3. Electronics Retail Workflow (POS)

**Actors:** Cashier / Salesperson, Customer, Manager (for approvals)  
**Trigger:** Customer arrives at counter

```
1. SALE INITIATION
   └─ Cashier selects or creates customer (or uses Walk-In)
   └─ Product lookup: search by name / SKU / barcode scan

2. CART BUILD
   └─ Add products, select variants
   └─ Quantity validated against available-to-sell
   └─ Price applied from retail price list
   └─ Discount applied if authorized (manager override for above-threshold discounts)
   └─ Tax calculated on backend at confirmation time (❓ tax rules pending)

3. SALE CONFIRMATION
   ├─ System validates: stock availability, price permissions, tax
   └─ Stock reserved atomically (prevents simultaneous overselling)

4. PAYMENT
   └─ Payment method(s) selected: cash, card, mobile money, split
   └─ Change calculated for cash payments
   └─ Payment reference recorded (card/transfer reference)

5. COMPLETION (atomic commit)
   └─ Stock movement: type = RETAIL_SALE (reduces ON_HAND)
   └─ Sale record created with snapshot of prices, discounts, tax
   └─ Payment record created
   └─ Receipt generated (print / download)

6. RETAIL RETURN
   └─ Triggered by customer within return window (❓ return policy pending)
   └─ Original sale referenced
   └─ Item condition inspected
   └─ Stock routed to: ON_HAND (resaleable) / DAMAGED / QUARANTINE
   └─ Refund or exchange processed
   └─ Reversal movement created; original sale record preserved
```

**Stock Impact:** ON_HAND decreases at confirmed sale completion. Returns create a new movement; they do not edit the original.

---

## 4. Electronics Wholesale Workflow

**Actors:** Wholesale Sales Rep, Wholesale Customer (business), Finance / Accounts  
**Trigger:** Customer places bulk enquiry or order

```
1. CUSTOMER ACCOUNT
   └─ Wholesale customer has account with: credit limit (❓ TBD), payment terms, wholesale price tier

2. QUOTATION / PROFORMA
   └─ Sales rep creates quotation: customer, products, wholesale prices, quantities, validity date
   └─ Stock is NOT reserved during quotation stage
   └─ Quotation sent to customer (PDF / email ❓ TBD)

3. ORDER CONFIRMATION
   └─ Customer accepts quotation
   └─ Sales order created from quotation
   └─ Available stock checked; reservation applied
   └─ Credit limit checked if credit sale (❓ TBD)

4. FULFILLMENT
   ├─ Full fulfillment: all items dispatched
   └─ Partial fulfillment: available items dispatched; backorder created for remainder (❓ TBD)

5. INVOICE
   └─ Formal tax invoice generated with unique invoice number
   └─ Line items: product, qty, unit price, discount, tax, total
   └─ Stock movement: type = WHOLESALE_SALE (reduces ON_HAND)

6. PAYMENT
   └─ Bank transfer, cash, or credit (❓ payment methods pending)
   └─ Payment allocated against invoice
   └─ Outstanding balance tracked in receivables if credit sale

7. WHOLESALE RETURN
   └─ Customer returns items (reason: damaged, wrong model, etc.)
   └─ Credit note issued against original invoice
   └─ Stock returned to ON_HAND or DAMAGED based on inspection
   └─ Refund or account credit applied (❓ return policy pending)
```

**Stock Impact:** Stock reserved at order confirmation, reduced at dispatch/invoice.

---

## 5. Electronics Repair and Service Workflow

**Actors:** Technician, Service Desk Staff, Inventory Controller, Customer  
**Trigger:** Customer brings in a device for repair

```
1. DEVICE INTAKE
   └─ Job card created:
       ├─ Customer linked (or created)
       ├─ Device details: brand, model, serial/IMEI (❓ TBD), color, storage
       ├─ Reported fault (customer description)
       ├─ Physical condition checklist (scratches, cracks, accessories present)
       └─ Intake date and time

2. DIAGNOSIS
   └─ Technician assigned
   └─ Diagnosis recorded: root cause, recommended repair, parts required
   └─ Repair estimate prepared: parts cost + labour charge (❓ labour pricing pending)

3. CUSTOMER APPROVAL (for chargeable repairs)
   └─ Estimate presented to customer
   └─ Customer approves, declines, or negotiates
   └─ Job status: Awaiting Approval → Approved / Declined

4. PARTS RESERVATION
   └─ Required parts identified from product catalog
   └─ Parts reserved in shared inventory (stock state: RESERVED_FOR_REPAIR)
   └─ If parts not in stock: external sourcing triggered (linked purchase order ❓ TBD)

5. REPAIR EXECUTION
   └─ Technician performs repair
   └─ Parts consumed:
       └─ Stock movement: type = REPAIR_PARTS_CONSUMPTION (reduces ON_HAND)
       └─ This is the same stock ledger used by retail and wholesale
   └─ Repair notes recorded

6. QUALITY CHECK
   └─ Repaired device tested
   └─ Pass: job marked Ready for Collection
   └─ Fail: return to repair stage or escalate

7. CUSTOMER COLLECTION AND BILLING
   └─ Invoice generated: parts cost + labour + tax
   └─ Payment recorded
   └─ Device handed over; customer signs off (❓ digital signature TBD)
   └─ Job card closed

8. WARRANTY ON REPAIR (❓ policy pending)
   └─ Repair warranty period assigned (e.g., 30 days on parts and labour)
   └─ If device returns within warranty: re-open job, no additional charge
```

**Stock Impact:** Parts consumption deducts from the shared ON_HAND ledger exactly as a retail sale would, but the movement type is REPAIR_PARTS_CONSUMPTION for traceability.

---

## 6. Cross-Operation Inventory Interactions

The table below shows how each operation affects the shared inventory ledger:

| Event | Operation | Stock Movement Type | Stock State Change |
|-------|-----------|--------------------|--------------------|
| Goods received from supplier | Purchasing | PURCHASE_RECEIPT | +ON_HAND |
| Retail sale completed | Retail | RETAIL_SALE | -ON_HAND |
| Wholesale order dispatched | Wholesale | WHOLESALE_SALE | -ON_HAND |
| Repair parts consumed | Repair | REPAIR_PARTS_CONSUMPTION | -ON_HAND |
| Retail return accepted (resaleable) | Retail | RETAIL_RETURN | +ON_HAND |
| Retail return accepted (damaged) | Retail | RETAIL_RETURN_DAMAGED | +DAMAGED |
| Wholesale return accepted | Wholesale | WHOLESALE_RETURN | +ON_HAND or +DAMAGED |
| Repaired device sold (replacement) | Repair/Retail | RETAIL_SALE | -ON_HAND |
| Stock adjustment (approved) | Inventory | ADJUSTMENT | ±ON_HAND |
| Stock count variance (approved) | Inventory | COUNT_ADJUSTMENT | ±ON_HAND |
| Transfer dispatched (multi-warehouse) | Inventory | TRANSFER_OUT | -ON_HAND → +IN_TRANSIT |
| Transfer received (multi-warehouse) | Inventory | TRANSFER_IN | -IN_TRANSIT → +ON_HAND |
| Item written off | Inventory | WRITE_OFF | -ON_HAND or -DAMAGED |
| Supplier return dispatched | Purchasing | SUPPLIER_RETURN | -ON_HAND or -DAMAGED |
| Parts reserved for repair job | Repair | REPAIR_RESERVATION | ON_HAND → RESERVED_FOR_REPAIR |
| Reservation released (job cancelled) | Repair | REPAIR_RESERVATION_RELEASE | RESERVED_FOR_REPAIR → ON_HAND |

**Rule:** Every row in this table creates one or more records in the stock movement ledger. Balances are derived from the ledger; they are never directly edited.

---

## 7. Returns Processing — Shared Decision Points

Returns touch all three operations and require consistent policy decisions:

| Decision | Retail | Wholesale | Repair | Status |
|----------|--------|-----------|--------|--------|
| Return window (days) | ❓ TBD | ❓ TBD | ❓ TBD | Pending |
| Original receipt required | ❓ TBD | Yes (invoice) | Yes (job card) | Partial |
| Resaleability inspection | Required | Required | N/A | Confirmed (process) |
| Refund method (cash/credit/exchange) | ❓ TBD | ❓ TBD | ❓ TBD | Pending |
| Who can authorize a return | ❓ TBD | ❓ TBD | ❓ TBD | Pending |

---

*All workflows are proposed based on standard electronics business practice. Customer must validate, modify, or approve each workflow before development begins.*
