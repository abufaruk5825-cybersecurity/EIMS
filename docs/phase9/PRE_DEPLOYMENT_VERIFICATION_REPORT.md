# EIMS — Pre-Deployment Verification Report

**Date:** 2026-12-26 *(updated 2026-12-28 with verified M10-04A–D merge & M10-07 hardening status)*
**Project Root:** `C:\Users\seyna\EIMS`  
**Overall Release 1 Decision:** **NOT APPROVED FOR PRODUCTION DEPLOYMENT** *(hosting, TLS, backup/restore, monitoring, UAT, OD-001/OD-006, and `eims_dev` migration gates remain open)*
**Online Store Status:** **DISABLED & UNPUBLISHED** (fail-closed; separate activation approval required)

> **2026-12-28 Status Update (preserving the 2026-12-26 snapshot below):**
> - **M10-04A–D merged to `main` (`80ae3396425ee8b775678bcbce4287bf59388b4f`, PR #2):** Upgraded backend to **Prisma `7.10.1` + `@prisma/adapter-pg`**, remediated frontend production (`react-router-dom@7.18.8`, removed `zod`/`@hookform/resolvers`) and dev (`vitest@4.1.12`, `jsdom@29.1.1`, `parse5@8.1.1`) dependencies, and restored **blocking** `npm audit --omit=dev` gates in CI. Post-merge **CI Run #16 ([`52262267698`](https://github.com/abufaruk5825-cybersecurity/EIMS/actions/runs/52262267698))** completed **`success`**.
> - **M10-07 hardening (`fix/m10-07-production-hardening`):** Added dedicated Docker `migrator` stage (lean `runner` without Prisma CLI), strict fail-closed Online Store enforcement (`onlineStoreEnabled === 'true'`), hardened Chapa webhook (no `rawBody` fallback, 10s timeouts, safe JSON parse, atomic idempotent payment update), React `ErrorBoundary` (root, `AppLayout`, `StoreLayout`), and refreshed documentation.
- **Current audit state (`2026-12-30`):** Backend & frontend production audits = **`0` vulnerabilities**; full dev-only audits: frontend **`1 moderate`** (`minimatch` `GHSA-p9q2-3w37-w9wr`), backend **`3 moderate`** (`@nestjs/cli` -> `glob` -> `minimatch`). **Production deployment has NOT occurred.**

> **2026-12-27 Status Update (preserving the 2026-12-26 snapshot below):**
> - **Git & migrations:** All `6/6` Prisma migration SQL files plus `migration_lock.toml` are now tracked in Git (commit `cbc7ffe5895d8feba270d54d61a9bed9ae98a4b6`, pushed to `origin/main`).
> - **M9 E2E Testing (`COMPLETE` — `10/10 = 100%`):** Local live execution on `eims_acceptance_test` passed **`18/18` baseline + `4/4` desktop workflows + `4/4` mobile workflows = `26/26` Playwright tests** and **`14/14` PostgreSQL acceptance checks**. Remote GitHub Actions run [`52024036366`](https://github.com/abufaruk5825-cybersecurity/EIMS/actions/runs/52024036366) succeeded across all `4` jobs (`frontend`, `backend`, `playwright-e2e`, `docker-build`).
> - **M10 Batch 1 hardening applied (`2026-12-27`):** `docker-compose.prod.example.yml` (PG18 `/var/lib/postgresql` volume, `internal` network, `no-new-privileges`, `cap_drop`, resource limits, `migrate` profile), `frontend/nginx.conf` (`/assets/` security header inheritance, HTTP-only no HSTS), `frontend/nginx.tls.example.conf` (separate TLS template with HSTS), backend prod logging (`debug`/Prisma query events disabled in prod, `LoggingInterceptor` error-path logging + unit tests), and `backend/scripts/verify-restore-drill.ps1` (read-only per-table identity & row-count comparison via `-SourceDb`).
> - **M10 remains INCOMPLETE:** Live online `npm audit --omit=dev` (`2026-12-27`) **failed** (`M10-04` blocker: backend `4 high`, frontend `2 high, 1 moderate`), and live Docker/TLS/backup/monitoring/UAT validations remain pending.

---

## 1. Automated Verification Summary (Actual Executed Evidence)

### Backend (`C:\Users\seyna\EIMS\backend`)

| Check | Command | Exit | Result |
| :--- | :--- | :---: | :--- |
| Prisma schema validation | `npx prisma validate` | `0` | Valid |
| Prisma client generation | `npx prisma generate` | `0` | Generated `v6.19.3` |
| TypeScript typecheck | `npm run typecheck` | `0` | `0` errors |
| ESLint (`src/**/*.ts`) | `npx eslint "src/**/*.ts" --quiet` | `0` | `0` errors |
| Unit tests | `npm test -- --silent` | `0` | **37/37 suites, 286/286 tests passed** (34.843 s) |
| Safety-guard E2E suite (offline) | `npm run test:e2e` | `0` | **8/8 guard tests passed** (6 live tests safely skipped without `DATABASE_URL`) |
| Live PostgreSQL acceptance (M8) | `scripts/run-m8-acceptance.ps1` (user local run) | `0` | **14/14 passed** on `eims_acceptance_test` (user-confirmed baseline) |
| E2E user-seed helper typecheck | `npx tsc --noEmit ... test/helpers/seed-e2e-users.ts` | `0` | `0` errors |
| Production build | `npm run build` (`nest build`) | `0` | Built `dist/` |

### Frontend (`C:\Users\seyna\EIMS\frontend`)

| Check | Command | Exit | Result |
| :--- | :--- | :---: | :--- |
| TypeScript typecheck | `npx tsc --noEmit` | `0` | `0` errors |
| ESLint | `npm run lint -- --quiet` | `0` | `0` errors |
| Unit / component tests | `npm test -- --run` | `0` | **13/13 files, 45/45 tests passed** (22.29 s) |
| Production build | `npm run build` (`tsc --noEmit && vite build`) | `0` | Built `dist/` (237 modules, 12.49 s) |

### PowerShell Operational Scripts

| Script | Syntax Errors | Non-ASCII Chars |
| :--- | :---: | :---: |
| `backend/scripts/run-m8-acceptance.ps1` | `0` | `0` |
| `backend/scripts/backup-eims-prod.ps1` | `0` | `0` |
| `backend/scripts/verify-restore-drill.ps1` | `0` | `0` |

---

## 2. Database & Migration Status

- **`eims_acceptance_test` (disposable):** M8 verified all 6 migrations applied and `14/14` tests passed.
- **`eims_dev` (development):** **4 pending migrations unapplied** (requires separate explicit user approval):
  1. `20261218065138_init` (applied)
  2. `20261225010500_add_product_image_url` (applied; checksum verified `9775e143...`)
  3. `20261225235000_add_online_store` (**pending**)
  4. `20261226010500_add_multi_currency_support` (**pending**)
  5. `20261226020000_complete_multi_currency_accounting` (**pending**)
  6. `20261226030000_add_supplier_return_items` (**pending**)
- **Git tracking (updated 2026-12-27):** `git ls-files 'backend/prisma/migrations'` confirms all **`6/6` migration SQL files + `migration_lock.toml` are tracked in Git** (commit `cbc7ffe`).
- **`.env` hygiene:** `git ls-files '*.env' '*/*.env'` returned empty (zero secrets committed).

---

## 3. Open Blockers & Pending Decisions (Must Resolve Before Production Go-Live)

1. **Git commits & CI execution (M10):** *Resolved for Release 1 baseline (`2026-12-27`):* `228` files (including all `6` Prisma migrations and `migration_lock.toml`) committed as `cbc7ffe` and pushed to `origin/main`; GitHub Actions run `52024036366` passed all `4` jobs. *(Note: M10 Batch 1 changes are local/uncommitted pending review.)*
2. **M1 (`eims_dev`):** Explicitly approve applying the 4 pending migrations to `eims_dev` (backup verified at `backups/eims_dev_pre_phase_b.dump`).
3. **M5 (Repair Refunds):** Business decision pending (include formal repair refunds in Release 1 or formally defer).
4. **M6 (Dynamic Tax Engine / OD-001):** Ethiopian tax policy decision pending (rates, inclusive/exclusive mode, exemptions, rounding, receipt TIN/FS requirements).
5. **M9 (Playwright E2E Execution):** *Resolved (`2026-12-27` — `10/10 = 100%` COMPLETE):* Local live run on `eims_acceptance_test` passed `18/18` baseline, `4/4` desktop, `4/4` mobile (`26/26` total), and `14/14` PostgreSQL acceptance checks. Remote GitHub Actions run `52024036366` passed all `4` jobs.
6. **M10 Infrastructure & Security Checks (updated 2026-12-27):**
   - **M10-04 blocker (resolved `2026-12-28`; re-verified `2026-12-30`):** Backend & frontend `npm audit --omit=dev` report **`0` vulnerabilities** and are **blocking** in CI (merged via PR #2 `80ae339`, Run #16 `52262267698` `success`). Dev-only deltas: frontend `1 moderate` (`minimatch` `GHSA-p9q2-3w37-w9wr`), backend `3 moderate` (`@nestjs/cli` toolchain).
   - Run full Compose runtime validation on a Docker-enabled staging host (`docker` and `nginx` are not installed locally; image builds passed in CI `docker-build`).
   - Provision real domain, DNS, and TLS certificates using `frontend/nginx.tls.example.conf` (or Caddy/Traefik/ALB) with HSTS enabled strictly on HTTPS.
   - Configure centralized logging/monitoring/alerting, off-host encrypted backup automation (plus Linux `.sh` scripts), and execute a real restore drill using `backend/scripts/verify-restore-drill.ps1 -SourceDb <source>`.
7. **Formal UAT & Deployment Sign-Off:** Obtain written business acceptance and RPO/RTO confirmation before any production deployment. Keep Online Store disabled until separate Chapa & ETB-pricing activation sign-off.

---

*This report reflects verified offline execution evidence on 2026-12-26 and confirmed M8 baseline status. Blocked or unexecuted checks are marked explicitly.*
