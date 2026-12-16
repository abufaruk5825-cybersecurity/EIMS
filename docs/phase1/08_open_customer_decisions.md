# EIMS — Open Customer Decisions Log
**Version:** 1.1  
**Status:** Active  
**Last Updated:** 2025-07

---

## Purpose
This document tracks every business decision the customer must make before the relevant area can be designed, built, or confirmed as in-scope. Decisions are listed in dependency order: earlier decisions unblock later ones.

One decision is asked per discovery session. The active question is marked below.

---

## Decision Status Key

| Status | Meaning |
|--------|---------|
| ✅ Decided | Customer has given an explicit answer |
| 🟡 Active | Currently being asked — awaiting response |
| ❓ Queued | Not yet asked; waiting for prior decisions first |
| ❌ Deferred | Agreed to defer to a later release |

---

## Confirmed Decisions (Already Received)

| ID | Decision | Customer Answer | Date |
|----|---------|----------------|------|
| OD-C-001 | Business type | Electronics Retail, Wholesale, and Repair — all three in Release 1 | 2025-07 |
| OD-C-002 | Release 1 scope | All three operations are mandatory first-release features | 2025-07 |
| OD-C-003 | Shared infrastructure | Product catalog, inventory, customers, suppliers, auth, financial references, and audit trail are shared across all operations | 2025-07 |

---

## Active Discovery Question

### 🟡 OD-001 — Country, Currency, and Tax

**Question:**  
In which country does your business operate, and what currency will all transactions use?

**Why this matters:**  
This single decision unlocks the most blocked items in the design:

- Tax rules (rate, inclusive vs. exclusive, which transactions are taxed)
- Invoice formatting requirements (what must appear on a legal invoice)
- Fiscal device requirements (some countries require government-integrated receipt devices)
- Currency symbol, decimal places, and rounding behavior
- Timezone configuration
- Language and number formatting

**What happens while this is pending:**  
No tax calculations can be designed or implemented. Invoice format is a placeholder. No fiscal compliance work begins.

**Possible answers:**  
Any country. If the business operates in multiple countries, please name the primary country and flag that multi-currency may be needed.

---

## Queued Decisions

| ID | Decision | Depends On | Why It Matters |
|----|---------|-----------|----------------|
| OD-002 | Is serial number / IMEI tracking required for any product categories? | — | Affects inventory data model, POS workflow, repair workflow |
| OD-003 | How many branches or warehouse locations will the system manage at launch? | — | Determines if multi-branch architecture is required from day one |
| OD-004 | Will wholesale customers be offered credit sales (buy now, pay later)? What is the credit limit policy? | — | Affects wholesale workflow, receivables module, financial reporting |
| OD-005 | What costing method will be used? (Weighted average, FIFO, or specific identification) | — | Affects stock valuation and gross margin calculation |
| OD-006 | What are the retail and repair return policies? (How many days, what conditions apply, how are refunds issued?) | — | Affects returns workflow and refund logic |
| OD-007 | What payment methods do you accept? (Cash, card, bank transfer, mobile money?) | OD-001 | Mobile money options are country-specific |
| OD-008 | Is internet connectivity reliable at all business locations, or is offline capability needed? | — | Affects system architecture choice |
| OD-009 | Is data migration from an existing system required at launch? | — | Affects delivery timeline and scope |
| OD-010 | What POS or barcode hardware will be used, if any? (Receipt printers, cash drawers, barcode scanners?) | — | Hardware integration scope |
| OD-011 | Is integration with an external accounting system required at launch? (QuickBooks, Sage, Xero, or other?) | — | Affects scope and financial boundary |
| OD-012 | Should repair customers be required to approve a repair estimate before work begins? | — | Affects repair workflow and job card design |
| OD-013 | What is the warranty period on repair work (parts and labour)? | — | Affects repair job card and service policy |
| OD-014 | Will wholesale customers have named credit limits, or is it case-by-case manager approval? | OD-004 | Affects credit workflow design |
| OD-015 | Should the system track stock by serial number or IMEI for specific product categories (phones, laptops)? | OD-002 | Detailed serialized inventory workflow |

---

## Decision Dependency Map

```
OD-001 (Country/Currency)
  └─ Tax calculation design
  └─ Invoice format
  └─ OD-007 (Payment methods — mobile money options)
  └─ Fiscal compliance assessment

OD-002 (Serial/IMEI tracking)
  └─ Inventory data model
  └─ POS workflow
  └─ OD-015 (Serialized tracking details)
  └─ Repair job card design

OD-003 (Branch / warehouse count)
  └─ Multi-branch architecture
  └─ Transfer workflow

OD-004 (Credit sales)
  └─ Wholesale workflow
  └─ Receivables module
  └─ OD-014 (Credit limit design)

OD-005 (Costing method)
  └─ Stock valuation
  └─ Gross margin reports
```

---

*Each session will advance one queued decision to active after the current active question is answered.*
