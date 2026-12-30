# EIMS Phase 6 — Open Business Decisions Package

> **Status:** All three items below are **`BLOCKED — PENDING BUSINESS OWNER DECISION`**.
> No tax rates, refund rules, legal obligations, or email delivery policies have been invented or implemented.

---

## 1. `OD-001` — Country, Currency & Dynamic Tax Engine

- **Status:** **BLOCKED** (Active decision in [08_open_customer_decisions.md](file:///C:/Users/seyna/EIMS/docs/phase1/08_open_customer_decisions.md))
- **Current implementation:**
  - `tax_rates` table and CRUD UI exist in Settings, and multi-currency (`ETB`, `USD`) is stored without mixing totals.
  - Dynamic automatic tax calculation across Retail POS, Wholesale, Repair, and Online Store is **not** activated; invoice format remains non-fiscal.
- **Exact unresolved questions for business owner:**
  1. Primary operating country and statutory tax regime (e.g., VAT vs. TOT vs. tax-exempt categories).
  2. Tax-inclusive vs. tax-exclusive pricing per sales channel (Retail, Wholesale, Repair, Online).
  3. Whether product/customer-level tax exemptions apply.
  4. Whether government fiscal receipt device integration is legally mandatory at launch.
  5. Official legal invoice fields required (TIN, registration number, sequential numbering rules, rounding policy).
- **Implementation options:**
  - **Option A (Recommended for Release 1):** Configure explicit, opt-in per-line tax rules using existing `tax_rates` once approved (inclusive/exclusive flag, immutable tax snapshot on invoice lines).
  - **Option B:** Tax-exempt / manual tax entry only until fiscal device & legal review completes.
  - **Option C:** External fiscal device / tax API integration (higher effort & hardware dependency).
- **Impacts:**
  - **Accounting:** Misapplying inclusive/exclusive tax distorts revenue, COGS margin, and payables.
  - **Legal:** Non-compliant invoices can incur statutory penalties.
  - **Security/Integrity:** Tax snapshots must be immutable once invoiced (same pattern as `unitCostSnapshot`).
- **Required tests after approval:** Unit & workflow tests for inclusive/exclusive rounding (`Decimal(19,4)`), mixed taxable/exempt baskets, credit-note/return tax reversal, multi-currency separation, and E2E receipt display.

---

## 2. `OD-006` — Retail & Repair Return / Refund Policies

- **Status:** **BLOCKED** (Queued decision in [08_open_customer_decisions.md](file:///C:/Users/seyna/EIMS/docs/phase1/08_open_customer_decisions.md))
- **Current implementation:**
  - Retail sales returns (`createReturn`), wholesale credit notes (`issueCreditNote`), supplier returns (`createReturn`), and online store ETB-only refunds (`adminCreateRefund`) exist.
  - **Repair job refunds** (refunding labour or consumed parts after invoice payment) are **not** implemented pending policy approval.
- **Exact unresolved questions for business owner:**
  1. Maximum return/claim window (days) for Retail, Wholesale, and Repair.
  2. Whether labour charges are refundable vs. non-refundable on repair cancellations/reworks.
  3. Restocking rules for consumed/opened spare parts (return to sellable stock vs. damaged/write-off).
  4. Refund method rules (original payment method, cash limit, store credit) and approval thresholds.
  5. Warranty rework vs. paid refund interaction (`OD-013`).
- **Implementation options:**
  - **Option A (Recommended):** Explicit Repair Credit/Refund workflow with manager approval permission, immutable ledger reversal, optional restock-to-warehouse toggle (default: non-sellable/inspection), and currency match enforcement.
  - **Option B:** Rework-only warranty policy (no cash refund after repair delivery; only void unpaid draft invoices).
- **Impacts:**
  - **Accounting:** Refunds must reduce net revenue and receivables without overwriting historical paid invoices.
  - **Security:** High fraud risk — require dedicated permission, branch scope check, and immutable `audit_logs` entry.
- **Required tests after approval:** Unauthorized role rejection (`403`), cross-branch denial (`403`), over-refund rejection, stock balance/movement ledger parity, currency match (`ETB`/`USD`), and audit-log verification.

---

## 3. Release 2 — `forgot-password` Email Delivery

- **Status:** **BLOCKED / DEFERRED TO RELEASE 2**
- **Current implementation:**
  - `POST /api/v1/auth/forgot-password` ([auth.controller.ts](file:///C:/Users/seyna/EIMS/backend/src/modules/auth/auth.controller.ts#L158-L165)) safely returns HTTP `200` with a generic anti-enumeration message (`If that email exists, a reset link has been sent`), rate-limited (`10/min`).
  - No SMTP/transactional email provider or token-issuance email pipeline is configured. Admins can reset staff accounts administratively.
- **Exact unresolved questions for business owner:**
  1. Approved transactional email provider (SMTP relay, Resend, SES, Postmark, etc.) and sender domain (`SPF`/`DKIM`/`DMARC`).
  2. Reset token expiry duration (e.g., 15–60 min) and whether admin accounts may self-reset via email.
- **Implementation options:**
  - **Option A (Release 1 status quo — Recommended):** Keep self-service email reset deferred; admin-assisted password reset + forced change-on-login.
  - **Option B (Release 2):** Hashed single-use reset token table, short expiry, anti-enumeration constant-time response, revoke all refresh tokens on password reset, audited events.
- **Impacts:**
  - **Security:** Improper token handling or unauthenticated email spoofing leads to account takeover.
  - **Operational:** Requires provider credentials stored outside Git and bounce/delivery monitoring.
- **Required tests after approval:** Anti-enumeration response parity, expired/reused token rejection, refresh-token revocation after reset, rate limiting, and zero plaintext tokens in logs/DB.

---

## Decision Sign-Off Block

| Decision | Approved Option | Approved By | Date |
|---|---|---|---|
| `OD-001` Tax & Fiscal Rules | Pending | _TBD_ | _TBD_ |
| `OD-006` Repair Refunds & Return Window | Pending | _TBD_ | _TBD_ |
| Release 2 `forgot-password` Email | Pending | _TBD_ | _TBD_ |
