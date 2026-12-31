# EIMS Phase 2 — Database Migration & Permission Synchronization Plan

> **Status:** Plan prepared — **NO database mutations executed.**
> Target `eims_dev` was **not** accessed or modified. Do **not** execute any migration or SQL mutation without explicit approval for the exact target database and a verified pre-change backup.

---

## 1. Prisma Migration Inventory & Ordering

Provider: `postgresql` (`backend/prisma/migrations/migration_lock.toml`). All six migrations are strictly additive and ordered chronologically:

| # | Migration Directory | Size | Purpose / Key Notes |
|---|---|---|---|
| 1 | `20261218065138_init` | 39,467 B | Core schema (`SerialUnitStatus`, `CustomerType`, users, roles, branches, warehouses, products, stock, sales, wholesale, repair, purchasing, audit logs) |
| 2 | `20261225010500_add_product_image_url` | 131 B | Adds nullable `products.imageUrl` |
| 3 | `20261225235000_add_online_store` | 12,047 B | Adds `ONLINE_RESERVATION`, `ONLINE_RESERVATION_RELEASE`, `ONLINE_SALE` enum values and Online Store tables |
| 4 | `20261226010500_add_multi_currency_support` | 3,011 B | Creates `CurrencyCode` (`ETB`, `USD`); leaves historical rows `NULL` (unclassified) with zero currency conversion |
| 5 | `20261226020000_complete_multi_currency_accounting` | 2,396 B | Adds PO/accounting currency safeguards; depends on migration #4 |
| 6 | `20261226030000_add_supplier_return_items` | 1,486 B | Adds `warehouseId`, `currency` (`CurrencyCode`), and return line-item tracking to `supplier_returns`; depends on migration #4 |

**Pending status note:** Four migrations (#3–#6) remain documented as pending on `eims_dev`. Confirm exact status using read-only `npx prisma migrate status` only after target database approval.

---

## 2. Mandatory Pre-Migration Checklist

1. Explicit written approval naming the exact target database (`eims_dev` / staging / `eims_prod`).
2. Verified PostgreSQL 18 backup created with [backup-eims-prod.ps1](file:///C:/Users/seyna/EIMS/backend/scripts/backup-eims-prod.ps1) or [backup-eims-prod.sh](file:///C:/Users/seyna/EIMS/backend/scripts/backup-eims-prod.sh) and SHA-256 manifest recorded.
3. Backup TOC checked (`pg_restore --list`) and restore drill verified on an isolated `*_test` database (never `eims_dev` or `eims_prod`).
4. Ensure maintenance window / low write traffic if deploying to production.
5. Confirm PR #3 (`migrator` Docker stage separation) is merged when running via Docker Compose.

---

## 3. Exact Migration Execution Commands (DO NOT RUN WITHOUT APPROVAL)

```bash
# 1. Read-only status check using dedicated migration role
npx prisma migrate status

# 2. Apply pending migrations (Docker Compose after PR #3 merge)
docker compose -f docker-compose.prod.example.yml --profile migrate run --rm migrate

# 3. Verify applied state
npx prisma migrate status
```

Runtime backend role (`eims_app`) must remain least-privilege (no DDL rights). Only `eims_migrator` should execute `prisma migrate deploy`.

---

## 4. `AUDITOR` Permission Synchronization (`AUD-01`)

`AUDITOR` previously held `purchasing:pay` in `role-catalog.ts` (removed in commit `938a5a6`). Existing seeded databases still retain the row in `role_permissions` until explicitly synced.

Script: [sync-auditor-permissions.sql](file:///C:/Users/seyna/EIMS/backend/scripts/sync-auditor-permissions.sql)

- **Default mode:** Ends with `ROLLBACK;` (dry-run inspection).
- **Idempotency:** Safe to re-run; `DELETE` affects `0` rows once revoked.
- **Scope:** Touches **only** `role = 'AUDITOR'` and `permission = 'purchasing:pay'`.
- **Execution (only after approval & backup):**
  1. Run script unmodified first to inspect pre-check and post-check SELECT output.
  2. Replace final `ROLLBACK;` with `COMMIT;` only after explicit approval for that target DB.

---

## 5. Post-Migration Verification Queries (Read-Only)

```sql
BEGIN TRANSACTION READ ONLY;

-- 1. Confirm all 6 Prisma migrations succeeded
SELECT migration_name, finished_at, rolled_back_at
FROM _prisma_migrations
ORDER BY started_at;

-- 2. Confirm CurrencyCode enum exists
SELECT enumlabel FROM pg_enum
JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
WHERE pg_type.typname = 'CurrencyCode'
ORDER BY enumsortorder;

-- 3. Confirm AUDITOR no longer holds purchasing:pay (must return 0 rows)
SELECT r.name, rp.permission
FROM role_permissions rp
JOIN roles r ON r.id = rp."roleId"
WHERE r.name = 'AUDITOR' AND rp.permission = 'purchasing:pay';

-- 4. Confirm Online Store remains disabled by default
SELECT key, value FROM settings WHERE key = 'onlineStoreEnabled';

ROLLBACK;
```

---

## 6. Rollback & Recovery Procedure

Because migrations #2–#6 are additive, schema rollback is typically **forward-fix** or **full backup restore**:

1. **Application rollback:** Deploy previous compatible container image tag (if schema changes remain backward-compatible).
2. **Permission rollback (not recommended for `AUD-01`):** Only restore `role_permissions` from the pre-change backup if strictly required by incident command.
3. **Database rollback:** Restore the verified pre-migration `.dump` file into a clean target database after checking SHA-256 manifest, verifying table counts in `BEGIN TRANSACTION READ ONLY`, and swapping connection traffic only after approval.
4. Never run `prisma migrate reset` or destructive `DROP TABLE` against `eims_dev` or production.
