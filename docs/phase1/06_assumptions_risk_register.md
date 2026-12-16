# EIMS — Assumptions and Risk Register
**Version:** 1.1  
**Status:** Active — Updated as decisions are received  
**Last Updated:** 2025-07

---

## Part A — Assumptions Register

**Rule:** Any assumption with HIGH impact must be confirmed before work that depends on it begins.

| ID | Assumption | Impact | Area | Status | Owner | Action Required |
|----|-----------|--------|------|--------|-------|----------------|
| ASM-001 | The system will operate in a single country with one base currency | HIGH | Finance, Tax, UI | ❓ Pending | Customer | Confirm country and currency |
| ASM-002 | The system will start with one or two locations (branches/warehouses) | MEDIUM | Architecture | ❓ Pending | Customer | Confirm branch count |
| ASM-003 | Internet connectivity is reliable enough for an online-first system; no offline POS mode is required at launch | HIGH | Architecture | ❓ Pending | Customer | Confirm connectivity requirements |
| ASM-004 | No data migration from a legacy system is required at launch; the system starts with a clean data entry | HIGH | Delivery | ❓ Pending | Customer | Confirm migration need |
| ASM-005 | No integration with an external accounting system (e.g., QuickBooks, Sage) is required at launch | HIGH | Delivery | ❓ Pending | Customer | Confirm integration need |
| ASM-006 | No integration with fiscal/tax devices (e.g., EFRIS, TIMS) is required at launch | HIGH | Compliance | ❓ Pending | Customer | Confirm jurisdiction |
| ASM-007 | Serialized tracking (IMEI/serial number) will be required for at least some product categories | MEDIUM | Inventory | ❓ Pending | Customer | Confirm product types |
| ASM-008 | The weighted average cost method will be used unless the customer selects otherwise | MEDIUM | Finance | ❓ Pending | Customer | Confirm costing method |
| ASM-009 | Credit sales will be offered to wholesale customers but not to retail walk-in customers | MEDIUM | Finance | ❓ Pending | Customer | Confirm credit policy |
| ASM-010 | Repair service will operate in the same location(s) as retail, sharing one parts inventory | MEDIUM | Inventory | ❓ Pending | Customer | Confirm if repair is a separate location |
| ASM-011 | No POS hardware integration (barcode scanner via USB HID, receipt printer, cash drawer) is in scope at launch | MEDIUM | Hardware | ❓ Pending | Customer | Confirm hardware requirements |
| ASM-012 | The system will be deployed on a cloud hosting provider (not on-premise) | MEDIUM | Infrastructure | ❓ Pending | Customer | Confirm hosting preference |
| ASM-013 | English is the primary interface language | LOW | UX | ❓ Pending | Customer | Confirm language |
| ASM-014 | The return window for retail sales is 7 days unless the customer specifies otherwise | MEDIUM | Policy | ❓ Pending | Customer | Confirm return policy |
| ASM-015 | Repair estimates require verbal or written customer approval before work begins | MEDIUM | Policy | ❓ Pending | Customer | Confirm approval process |

---

## Part B — Risk Register

| ID | Risk | Likelihood | Impact | Severity | Mitigation | Status |
|----|------|-----------|--------|----------|------------|--------|
| RK-001 | Customer decisions on tax, country, and currency are delayed, blocking data model design | High | High | 🔴 Critical | Ask one priority question per session; document dependency chain | Active |
| RK-002 | The three operations are more complex than estimated, causing scope creep in Release 1 | Medium | High | 🔴 Critical | Strict Must/Should/Could classification; defer non-essential features explicitly | Active |
| RK-003 | Shared inventory ledger is designed incorrectly for one operation, requiring schema changes after implementation | Low | High | 🟠 High | Complete workflow discovery for all three operations before ERD is finalized | Active |
| RK-004 | Serialized / IMEI tracking is required but was not scoped, adding significant complexity after build starts | Medium | High | 🟠 High | Confirm serial tracking requirement before data model is designed | Active |
| RK-005 | Credit sales and receivables management are assumed out of scope, but customer requires them for wholesale | Medium | High | 🟠 High | Explicitly confirm credit policy before wholesale module is designed | Active |
| RK-006 | Repair parts consumption interacts with retail stock, causing availability conflicts and overselling | Low | High | 🟠 High | Parts reservation workflow designed and tested before repair module launches | Active |
| RK-007 | Offline POS is assumed not required; if the customer needs it, it requires a significantly different architecture | Low | High | 🟠 High | Confirm connectivity requirements before architecture is finalized | Active |
| RK-008 | Fiscal device integration (government-mandated tax receipts) is required by local law but not scoped | Medium | High | 🟠 High | Confirm country before confirming Release 1 is complete without fiscal compliance | Active |
| RK-009 | Customer changes role/permission requirements after implementation, requiring significant refactoring | Medium | Medium | 🟡 Medium | Complete permission matrix review before development; build RBAC as configurable | Active |
| RK-010 | Multiple concurrent POS sales deplete the same stock item, causing negative inventory | Low | High | 🟠 High | Atomic transactions and row-level locking designed before POS is built | Active |
| RK-011 | Customer expects the system to replace their accounting software, but the system is designed as inventory + invoicing only | Medium | High | 🟠 High | Explicitly document accounting boundary; get written agreement | Active |
| RK-012 | Data migration from spreadsheets introduces bad data (duplicate SKUs, inconsistent product names) | Medium | Medium | 🟡 Medium | Build import validation with preview and error report; never import directly to production | Active (if migration needed) |
| RK-013 | Wholesale and repair workflows are not fully discovered before development begins, causing rework | High | High | 🔴 Critical | Complete workflow documentation and customer review before Phase 2 | Active |
| RK-014 | No formal UAT process agreed, leading to disputed acceptance at go-live | Medium | Medium | 🟡 Medium | Define UAT scope, acceptance criteria, and sign-off process in Phase 1 | Active |

---

## Part C — Open Customer Decisions

The following decisions block design or development work. They are listed in priority order.

| Priority | Decision ID | Question | Blocks | Status |
|----------|-------------|---------|--------|--------|
| 1 | OD-001 | In which country does the business operate, and what is the primary currency? | Tax rules, invoice format, fiscal compliance, timezone | ❓ Open |
| 2 | OD-002 | Is serial number / IMEI tracking required for any product categories? | Inventory data model, POS workflow, repair workflow | ❓ Open |
| 3 | OD-003 | How many branches or warehouse locations does the business have at launch? | Multi-branch architecture, transfer workflow | ❓ Open |
| 4 | OD-004 | Will wholesale customers be offered credit sales (buy now, pay later)? What is the credit limit policy? | Wholesale workflow, receivables module | ❓ Open |
| 5 | OD-005 | What costing method should be used? (Weighted average, FIFO, or specific identification) | Stock valuation, gross margin reports | ❓ Open |
| 6 | OD-006 | What are the retail and repair return policies (days, conditions, refund method)? | Returns workflow, refund logic | ❓ Open |
| 7 | OD-007 | Is internet connectivity reliable at all business locations, or is offline capability needed? | System architecture choice | ❓ Open |
| 8 | OD-008 | Is data migration from an existing system required? | Delivery timeline and scope | ❓ Open |
| 9 | OD-009 | What POS or barcode hardware will be used, if any? | Hardware integration scope | ❓ Open |
| 10 | OD-010 | Is integration with an external accounting system required at launch? | Delivery scope, finance boundary | ❓ Open |

---

*This register is maintained throughout Phase 1 and updated as customer responses are received.*
