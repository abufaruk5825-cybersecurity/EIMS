# EIMS Production Runbook & Open Business Decisions

> **Deployment Status:** **NOT DEPLOYED.** Online Store remains **disabled & unpublished** pending separate explicit approval.

---

## 1. Pending Business Decisions

### M5 — Repair Refunds (Pending Decision — Not Implemented)
- **Question:** Must Release 1 support formal refunds on paid or partially paid Repair Invoices (e.g., cancelled repair after deposit, overpayment, or warranty goodwill refund)?
- **Implementation Impact (if approved):**
  - **Database:** Additive `repair_refunds` table (`invoiceId`, `amount DECIMAL(19,4)`, `currency CurrencyCode?`, `method PaymentMethod`, `reason`, `reference?`, `refundedById`, `createdAt`) inheriting `RepairInvoice.currency` (remains `NULL` for legacy rows).
  - **Backend:** `POST /api/v1/repair/:id/invoices/:invoiceId/refunds` (RBAC: `repair:refund` or `repair:invoice`), atomic cap `refund <= paidAmount - priorRefunds`, audit log, `refundsByCurrency` in `reports.service.ts` (`repairReport`, `profitabilityReport`).
  - **Frontend:** Refund dialog and history list in `RepairPage.tsx`.

### M6 — Dynamic Tax Engine / OD-001 (Pending Tax Policy — Not Implemented)
Do **not** invent tax rates or exemptions. Confirm the following before implementation:
1. Applicable tax rate(s) for Ethiopia (e.g., standard VAT %, TOT %, or 0% exempt)?
2. Default calculation mode: **`EXCLUSIVE`** (tax added on top of unit price) or **`INCLUSIVE`** (tax extracted from unit price)?
3. Scope: identical across **Retail POS**, **Wholesale**, **Repair & Service** (parts vs labour), and **Online Store**?
4. Exemptions: per **product**, per **category**, or per **customer** (TIN/VAT-exempt buyer)?
5. Rounding rule: per-line vs per-invoice rounding to 2 or 4 decimal places?
6. Receipt requirements: TIN/FS number fields required on printed receipts/invoices?
- **Affected Modules:** `backend/src/common/utils/tax.util.ts` (new), `sales.service.ts` (line 214), `wholesale.service.ts`, `repair.service.ts`, `store-orders.service.ts`, `POSPage.tsx`, `WholesalePage.tsx`, `RepairPage.tsx`, `receiptPrint.ts`.

---

## 2. Database Migrations (Pending on `eims_dev` — Exact 4 Pending)

Applied in `eims_dev` (verified backup SHA-256 `C7CFB986D1C564BC8A63AB68B63CE2EAAA2390C6B1D452A57E251C799ADF3493`):
1. `20261218065138_init`
2. `20261225010500_add_product_image_url` (SHA-256 `9775e143...`)

Pending (apply via `npm run db:migrate:deploy` only after explicit approval):
3. `20261225235000_add_online_store`
4. `20261226010500_add_multi_currency_support`
5. `20261226020000_complete_multi_currency_accounting`
6. `20261226030000_add_supplier_return_items` *(added in M4)*

---

## 3. Environment & Security Prerequisites

- Provide distinct, strong (`>= 32 chars`) random secrets for:
  - `JWT_ACCESS_SECRET`
  - `JWT_REFRESH_SECRET`
  - `CUSTOMER_JWT_ACCESS_SECRET`
- Set `TRUST_PROXY=1` behind a single reverse proxy (Nginx/Caddy), or the exact hop count (validated on startup by `env.validation.ts`).
- Set `ALLOWED_ORIGINS` to exact `https://` production frontend origin(s) — wildcards and plain `http://` are rejected in `NODE_ENV=production`.
- Set `PORT` to a valid integer (`1–65535`).
- Pass a URL-encoded `DATABASE_URL` in Compose/container environments so reserved password characters never break URI parsing.
- Keep `backend/uploads/private-receipts/` **never** mounted as public static storage.
- Health check endpoint: `GET /api/v1/health` (`@SkipThrottle()`, returns HTTP 200 `{ status: "ok", database: "up" }`, HTTP 503 if DB unreachable).
- Container security: `backend/Dockerfile` prunes `devDependencies` and runs as non-root `eims`; `frontend/nginx.conf` enables `server_tokens off`, `gzip`, CSP, `Permissions-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and 6 MB upload limit. Both directories have `.dockerignore` files.

---

## 4. Backup, Restore & Zero-Downtime Rollout

1. **Automated daily backups:** Run `backend/scripts/backup-eims-prod.ps1` (Windows) or `pg_dump -Fc -Z 6 -U eims_app -d eims_prod -f /backups/eims_prod_$(date +%F).dump` + `pg_restore --list` verification + off-host encrypted copy + SHA-256 manifest.
2. **Monthly restore drill:** Run `backend/scripts/verify-restore-drill.ps1` targeting a **disposable empty `*_test` database** only (refuses `eims_dev`, `eims_prod`, `postgres`), verifying SHA-256 and public table count.
3. **Release rollout order:** Backup DB → `prisma migrate deploy` (never `migrate dev` / `reset`) → deploy backend container → verify `/api/v1/health` → deploy frontend container → smoke test critical workflows behind HTTPS/TLS reverse proxy.
4. **Rollback:** Restore pre-release backup into a new database and swap DNS/compose target only after forensic capture of failed state.

---

## 5. Online Store Separate Activation Checklist (DO NOT RUN NOW)

1. Confirm explicit `ETB` `onlinePrice` for every published variant (never expose `USD` price as `ETB`).
2. Designate exactly one active `isOnlineFulfillment = true` warehouse.
3. Configure live HTTPS `STORE_PUBLIC_URL`, `CHAPA_SECRET_KEY`, and `CHAPA_WEBHOOK_SECRET` (webhook URL pointing to `POST /api/v1/store/orders/payments/chapa/webhook`).
4. Run live Chapa sandbox tests (valid/invalid signature, exact `ETB`, underpay, overpay, missing `tx_ref`, replay idempotency).
5. Enable `onlineStoreEnabled = 'true'` only after written business sign-off.
