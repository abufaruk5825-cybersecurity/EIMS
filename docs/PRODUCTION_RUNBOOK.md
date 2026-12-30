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
- Container & proxy hardening (`docker-compose.prod.example.yml`, `frontend/nginx.conf`, `frontend/nginx.tls.example.conf`):
  - `postgres:18-alpine` mounts `pgdata:/var/lib/postgresql` (PostgreSQL 18 default `PGDATA=/var/lib/postgresql/18/docker`; do **not** mount `/var/lib/postgresql/data`). Port `5432` is never published on the host.
  - All services use `no-new-privileges:true`, `cap_drop: [ALL]` (with minimal required `cap_add` only for `postgres` and `nginx:1.27-alpine`), CPU/memory limits, and `internal: true` networking (`frontend` bridges `edge` + `internal` and binds `127.0.0.1:8080:80`).
  - Database responsibilities are separated via dedicated Docker targets: `backend` uses `target: runner` (lean runtime, **no Prisma CLI / no `devDependencies`**) with least-privilege `DATABASE_URL` (`eims_app`), while the opt-in `migrate` profile uses `target: migrator` (includes Prisma CLI `7.10.1`, `prisma.config.ts`, schema & migrations) with `MIGRATION_DATABASE_URL` (`eims_migrator`). Always run `docker compose --profile migrate run --rm migrate` **before** starting `backend`.
  - `backend/Dockerfile` runs both `migrator` and `runner` as non-root `eims` and supports `read_only: true` + `tmpfs: [/tmp]` (uploads volume stays writable on `runner`).
  - `frontend/nginx.conf` is **HTTP-only** (no HSTS) and repeats all 5 security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`) inside `location /assets/` so Nginx header inheritance is preserved. CSP retains `style-src 'self' 'unsafe-inline'` for Tailwind/runtime styles.
  - `frontend/nginx.tls.example.conf` provides the separate HTTPS/TLS terminator template (HTTP→HTTPS `301`, TLS `1.2`/`1.3`, placeholder cert/key paths, HSTS in HTTPS block only, forwarding headers to `127.0.0.1:8080`).
- Production logging hardening: `NODE_ENV=production` disables Nest `'debug'` logs and Prisma query events, and `LoggingInterceptor` emits single-entry structured JSON logs (`X-Request-Id`, sanitized URL, status, duration, safe `errorName`) for both success and error responses without logging bodies, headers, cookies, tokens, or error messages.
- **Dependency security status (`2026-12-30`):** Both `backend` and `frontend` CI jobs run **blocking** `npm audit --omit=dev` (all severities). Both production trees report **`0` vulnerabilities**. Full dev-only audits: frontend **`1 moderate`** (`minimatch` `GHSA-p9q2-3w37-w9wr`), backend **`3 moderate`** (`@nestjs/cli` -> `glob` -> `minimatch`).
- **Online Store fail-closed policy:** Only the exact normalized setting `onlineStoreEnabled = 'true'` enables catalog listings/details, cart writes, checkout, and Chapa payment initiation. Missing, empty, malformed, `'false'`, `'0'`, or database-error states keep the store disabled (`503`).
- **Chapa webhook security requirements:** `rawBody: true` must be preserved; missing/empty raw body is rejected (`400`, never falling back to `JSON.stringify`); HMAC-SHA256 checked with `timingSafeEqual`; both Chapa HTTP calls enforce a 10-second timeout and safe JSON parsing; webhook processing verifies server-side against `/transaction/verify/:txRef` (exact `tx_ref`, `ETB`, and exact amount); payment confirmation and status history creation run atomically via conditional `updateMany` so concurrent duplicate events cannot duplicate history rows.
- **Password reset (Release 1 boundary):** Self-service email password reset (`POST /api/v1/auth/forgot-password`) is intentionally deferred to Release 2 (requires an email-provider decision and token-table migration); the endpoint returns a generic anti-enumeration `200` without sending email.

---

## 4. Backup, Restore & Zero-Downtime Rollout

1. **Automated daily backups:** Run `backend/scripts/backup-eims-prod.ps1` (Windows) or `pg_dump -Fc -Z 6 -U eims_app -d eims_prod -f /backups/eims_prod_$(date +%F).dump` + `pg_restore --list` verification + off-host encrypted copy + SHA-256 manifest. *(Linux `.sh` automation, scheduling, retention pruning, `/app/uploads` backup, and alerting remain pending hosting.)*
2. **Monthly restore drill:** Run `backend/scripts/verify-restore-drill.ps1 -DumpFile <dump> -TargetTestDb <disposable_test_db> -SourceDb <source_db>` targeting a **disposable empty `*_test` database** only (refuses `eims_dev`, `eims_prod`, `postgres`). Compares SHA-256, public table identities (missing/unexpected tables), and exact per-table row counts inside read-only transactions. Passing `-AllowRestoreOnly` skips source comparison and explicitly outputs `RESTORE_DRILL_PARTIAL` (not a full verification).
3. **Release rollout order:** Backup DB → `docker compose --profile migrate run --rm migrate` (or `npm run db:migrate:deploy` — never `migrate dev` / `reset`) → deploy backend container → verify `/api/v1/health` → deploy frontend container → smoke test critical workflows behind HTTPS/TLS reverse proxy.
4. **Rollback:** Restore pre-release backup into a new database and swap DNS/compose target only after forensic capture of failed state. *(Confirm concrete RPO/RTO targets and validate rollback steps on staging before production launch.)*

---

## 5. Online Store Separate Activation Checklist (DO NOT RUN NOW)

1. Confirm explicit `ETB` `onlinePrice` for every published variant (never expose `USD` price as `ETB`).
2. Designate exactly one active `isOnlineFulfillment = true` warehouse.
3. Configure live HTTPS `STORE_PUBLIC_URL`, `CHAPA_SECRET_KEY`, and `CHAPA_WEBHOOK_SECRET` (webhook URL pointing to `POST /api/v1/store/orders/payments/chapa/webhook`).
4. Run live Chapa sandbox tests (valid/invalid signature, exact `ETB`, underpay, overpay, missing `tx_ref`, replay idempotency).
5. Enable `onlineStoreEnabled = 'true'` only after written business sign-off.
