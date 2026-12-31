# EIMS — Incident Response, Disaster Recovery & Staging Verification Checklist

> **Status:** Operational runbook supplement (Phase 7). **Production deployment has NOT occurred.**
> Online Store remains **disabled and unpublished** until separate activation approval.

---

## 1. Staging Verification Sequence (Run on Docker Host Before Production)

1. **Image builds & separation:**
   - `docker build --target migrator -t eims-backend-migrator:staging ./backend`
   - `docker build --target runner -t eims-backend:staging ./backend`
   - Confirm `migrator` runs `./node_modules/.bin/prisma --version` (`7.10.1`).
   - Confirm `runner` excludes `/app/node_modules/.bin/prisma`, `/app/node_modules/prisma`, and `/app/node_modules/@prisma/config`.
2. **Database & migrations (strict order):**
   - Start PostgreSQL 18 (`docker compose up -d postgres`) and wait until healthy.
   - Verify backup exists before any migration.
   - Run one-shot migrator: `docker compose --profile migrate run --rm migrate` (uses `MIGRATION_DATABASE_URL`, never runtime `DATABASE_URL`).
   - Only after exit `0`, start application services: `docker compose up -d backend frontend`.
3. **Health & TLS verification:**
   - Confirm `GET /api/v1/health` returns `200 { status: "ok", database: "up" }`.
   - Validate TLS reverse-proxy config (`nginx -t`) with real certificates; confirm HTTP→HTTPS `301`, HSTS only on HTTPS, and security headers present on both `/` and `/assets/*`.
4. **Post-deploy smoke tests:**
   - Admin login, refresh rotation, logout.
   - `AUDITOR` account receives `403` on `POST /api/v1/purchasing/invoices/:id/payments` while `GET` succeeds.
   - Cross-branch access attempt by non-global user receives `403`.
   - Public `/shop` shows disabled/paused banner; direct checkout/cart-write API returns `503`.
   - POS receipt Print button works under active CSP (`script-src 'self'`).
5. **Backup & restore drill:**
   - Run custom-format `pg_dump` + SHA-256 manifest + `pg_restore --list`.
   - Restore into a disposable empty `*_test` database and compare per-table identities & row counts (`verify-restore-drill.ps1 -SourceDb ...`).
   - Confirm `/app/uploads/` volume is included in off-host encrypted backup schedule.

---

## 2. Database Migration Plan (4 Pending Migrations on `eims_dev` / Production)

1. Take verified pre-migration backup (`pg_dump -Fc -Z 6`, SHA-256 manifest, `pg_restore --list`).
2. Verify target database identity (never run `migrate dev` or `migrate reset` on shared/prod DBs).
3. Run `prisma migrate deploy` using dedicated DDL role (`MIGRATION_DATABASE_URL`).
4. Verify `_prisma_migrations` shows all `6/6` migrations finished cleanly.
5. After `eims_dev` migrations, review role-permission synchronization (`SEED_SYNC_PERMISSIONS=true` **only** after approval) so `AUDITOR` has `purchasing:pay` revoked in already-seeded databases.
6. **Rollback rule:** Do not attempt destructive down-migrations in production. Capture logs/state, stop backend writes, restore pre-migration dump into a clean database, re-point app target, and verify `/api/v1/health`.

---

## 3. Incident Response Checklist

| Severity | Examples | Immediate Actions |
| :--- | :--- | :--- |
| **SEV-1 (Critical)** | Suspected credential leak, unauthorized payment/stock manipulation, DB outage | 1. Isolate affected endpoint/service (keep `onlineStoreEnabled = 'false'`). 2. Rotate compromised secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CUSTOMER_JWT_ACCESS_SECRET`, `CHAPA_WEBHOOK_SECRET`, DB credentials). 3. Preserve structured JSON logs & append-only `audit_logs` / `stock_movements`. 4. Restore from verified backup only if data integrity is compromised. |
| **SEV-2 (High)** | Chapa webhook mismatch / late payment on cancelled order, repeated 5xx errors | 1. Check `online_payments` vs provider dashboard for exact `tx_ref`, `ETB`, and amount. 2. Reconcile paid-but-cancelled orders for manual refund review. 3. Verify `X-Request-Id` correlation in logs without logging secrets. |
| **SEV-3 (Medium)** | Single-view UI error, slow query, disk usage > 75% | 1. Capture `UI_ERROR_BOUNDARY` `{ scope, errorName }`. 2. Check `/app/uploads` disk & DB pool saturation. 3. Schedule hotfix on feature branch with regression test. |

---

## 4. RPO / RTO Targets (To Be Formally Signed Off by Project Owner)

| Metric | Suggested Baseline | Status |
| :--- | :--- | :---: |
| **RPO (Recovery Point Objective)** | <= 24 hours (daily `pg_dump` + uploads sync) — tighten to <= 1 hour with WAL archiving if required | **Pending owner approval** |
| **RTO (Recovery Time Objective)** | <= 4 hours (restore dump + verify row counts + redeploy containers) | **Pending owner approval** |
| **Monitoring / Alerting** | Uptime check on `/api/v1/health`, 5xx spike alert, backup-failure alert, disk-space alert | **Pending hosting setup** |
