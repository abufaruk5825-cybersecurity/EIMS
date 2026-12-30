# EIMS Phase 8 — Chapa & Telebirr Sandbox Readiness Guide

> **Status:** **BLOCKED for live sandbox execution** (no authorized sandbox credentials provided; Online Store remains **disabled and unpublished**).
> Never use live payment keys or execute real transactions during testing.

---

## 1. Chapa Integration Audit (Code Verification)

Location: [store-orders.service.ts](file:///C:/Users/seyna/EIMS/backend/src/modules/storefront/store-orders.service.ts#L634-L790)

| Requirement | Current Branch (`origin/main` base `80ae339`) | PR #3 (`fix/m10-07-production-hardening`, `9bc739b`) | Status |
|---|---|---|---|
| Missing key fail-closed | Returns `503` if `CHAPA_SECRET_KEY` / `CHAPA_WEBHOOK_SECRET` unset | Preserved + Online Store `store-enabled.util.ts` fail-closed guard | **PASS (unit)** |
| ETB-only enforcement | Rejects non-`ETB` order or payment on initiation & webhook | Preserved | **PASS (unit)** |
| Customer email check | Rejects initiation without valid email | Preserved | **PASS (unit)** |
| Raw-body HMAC-SHA256 | Uses `timingSafeEqual` on HMAC hex digest | Enhanced raw-body validation + safe JSON parsing | **PASS (PR #3)** |
| Server-to-server verify | Calls `GET /v1/transaction/verify/:txRef` (never trusts webhook alone) | Preserved + 10s request timeout | **PASS (PR #3)** |
| Provider `tx_ref` match | Rejects missing or mismatched `verified.data.tx_ref` | Preserved | **PASS (unit)** |
| Exact amount & currency | Compares `Decimal(2)` exact equality & `ETB` | Preserved | **PASS (unit)** |
| Duplicate webhook / race | Checks `status === 'PAID'` or `providerEventId === eventId` | Hardened atomic `updateMany` guard | **PASS (PR #3)** |
| Refund handling | `adminCreateRefund` (ETB-only, restores stock, records `ONLINE_REFUND`) | Preserved (manual provider refund reference recorded; no automatic Chapa refund API call) | **PASS (manual ref)** |
| Live sandbox test | Not executed | Not executed | **BLOCKED (awaiting sandbox creds)** |

---

## 2. Telebirr Integration Status

- **Current implementation:** `TELEBIRR` appears as a payment-method enum/label option during checkout (`store-orders.service.ts:264`), **not** as a standalone Telebirr OpenAPI integration.
- **Policy:** Do **not** invent or build an unofficial standalone Telebirr integration.
- **Recommended path:** Verify against official Chapa documentation and your Chapa merchant dashboard whether Telebirr checkout is enabled natively inside Chapa's hosted ETB checkout page in sandbox and production, and confirm fee/settlement/refund terms before enabling the Online Store.
- **Status:** **BLOCKED — PENDING OFFICIAL CHAPA/TELEBIRR SANDBOX CONFIRMATION**.

---

## 3. Sandbox Test Checklist (Run Only After PR #3 Merge & Explicit Approval)

1. Confirm `onlineStoreEnabled = 'false'` on production; enable **only** on an isolated staging DB.
2. Supply authorized Chapa **test** keys (`CHAPA_SECRET_KEY` starting with `CHASECK_TEST-...`, `CHAPA_WEBHOOK_SECRET`) strictly via staging runtime secret store (never in Git or `.env.example`).
3. Execute:
   - ETB order checkout → Chapa initialize → hosted test payment → webhook confirmation (`CONFIRMED` / `PAID`).
   - Duplicate webhook replay → returns `{ ok: true, idempotent: true }` with zero double state change.
   - Invalid HMAC signature → HTTP `400`, order unchanged.
   - Amount/currency mismatch mock → HTTP `400`, order unchanged.
   - Cancel/timeout unpaid order → verify reservation expiry releases reserved stock.
   - Confirm whether Telebirr appears and completes inside Chapa sandbox checkout.
4. Keep `onlineStoreEnabled = 'false'` until business, legal, security, and operational sign-offs are recorded.
