# EIMS — Electronics Inventory Management System

Unified enterprise platform for electronics **Retail (POS)**, **Wholesale**, and **Repair & Service** operations sharing one product catalog, one multi-branch inventory ledger, one customer/supplier directory, and one append-only audit trail. Supports **ETB** and **USD** with strict currency separation (never silently summing unlike currencies).

> **Deployment & Online Store Status:** **NOT deployed to production.** The Online Store (`/shop`, `/account/*`) uses a separate customer auth realm and is strictly **fail-closed disabled and unpublished** by default (only exact normalized `onlineStoreEnabled = 'true'` enables it) until separate business sign-off and live Chapa verification.

## Repository Layout

```text
EIMS/
├── .github/workflows/ci.yml        CI pipeline (PostgreSQL 18, unit/E2E, audit, Docker builds)
├── docker-compose.prod.example.yml Production Compose template (HTTPS terminated upstream)
├── docs/
│   ├── PRODUCTION_RUNBOOK.md       Runbook, pending M5/M6 decisions, rollout & activation checklist
│   ├── phase1/ – phase4/           Discovery, architecture, design system, engineering reports
│   └── phase9/                     Pre-deployment verification report
├── backend/                        NestJS 11 + Prisma 7.10.1 (@prisma/adapter-pg) + PostgreSQL 18 REST API
│   ├── Dockerfile                  Multi-stage Node 22 Alpine: `migrator` (Prisma CLI) & lean non-root `runner` (no CLI/devDeps)
│   ├── .dockerignore
│   ├── prisma/migrations/          6 ordered SQL migrations (4 pending on eims_dev; 6 applied on eims_acceptance_test)
│   ├── scripts/                    run-m8-acceptance.ps1, backup-eims-prod.ps1, verify-restore-drill.ps1
│   └── test/                       M8 safety-guard & live PostgreSQL acceptance suite + M9 user seeder
└── frontend/                       React 18 + Vite 6 + Tailwind CSS + React Query + Zustand SPA
    ├── Dockerfile                  Multi-stage build -> Nginx 1.27 Alpine
    ├── nginx.conf                  CSP, gzip, security headers, 6 MB upload limit, /api proxy
    ├── .dockerignore
    └── e2e/                        Playwright config & browser acceptance suite (desktop & mobile Chrome)
```

## Prerequisites

- Node.js ≥ 20 (verified on 24)
- npm ≥ 10
- PostgreSQL ≥ 16 running locally (verified against PostgreSQL 18.7)
- Docker (required for production container image builds; optional for local dev)

## Quick Start (Local Development)

```powershell
# Backend (http://localhost:3000/api/v1, Swagger at /api/docs in non-production)
cd backend
copy .env.example .env    # configure real local values — NEVER commit .env
npm ci
npx prisma generate
npm run db:migrate:deploy # apply pending migrations after verifying target DB & backup
npm run start:dev

# Frontend (http://localhost:5173, proxies /api -> :3000)
cd frontend
npm ci
npm run dev
```

## Implemented Modules

- **Auth & RBAC:** Staff JWT access + HttpOnly cookie refresh rotation, lockout, `mustChangePassword` flow, 12 system roles, append-only audit log. *(Self-service email password reset via `forgot-password` is deferred to Release 2; Release 1 returns a generic anti-enumeration response without sending email.)*
- **Catalog & Inventory:** Categories, brands, products, variants (optional images up to 5 MB), price lists, stock balances, stock counts, adjustments, and **stock transfers** (confirm → dispatch → receive with shortage quarantine).
- **Retail POS & Sales History:** Barcode/variant search, stock checks, role-based discounts, multi-currency payments, receipt printing, returns.
- **Wholesale:** Quotations, orders, invoices, payments, credit notes, per-currency **ETB/USD customer credit limits**.
- **Repair & Service:** Job cards, diagnosis, technician assignment, parts reserve/consume/release, warranty checks, invoices & payments. *(Formal repair refunds pending M5 business decision.)*
- **Purchasing & Payables:** Purchase orders (inheriting currency), goods receiving, **supplier invoices, payments, and supplier returns** with stock deduction.
- **Reports & Analytics:** 8-tab hub (Sales, Wholesale, Repair, Purchases, Customers, Suppliers, Profitability, Balances) separating `ETB`, `USD`, and unclassified legacy currencies. *(Dynamic tax engine pending M6 / OD-001 policy confirmation.)*
- **Operations & Health:** `GET /api/v1/health` (`@SkipThrottle()`), fail-fast `validateEnv()`, `helmet()`, `trust proxy`, strict `ValidationPipe` (`forbidNonWhitelisted: true`).

## Safe Seeding & Backups (No Fake Business Data)

- `backend/prisma/seed.ts` is idempotent and **preserve-existing** by default (`SEED_SYNC_PERMISSIONS=false`); it never inserts mock customers, products, sales, or invoices.
- Initial dev admin creation uses optional `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` and is skipped in `NODE_ENV=production`.
- **Backup:** `backend/scripts/backup-eims-prod.ps1` (custom-format `pg_dump`, `pg_restore --list` verification, SHA-256 manifest, hidden password prompt).
- **Restore Drill:** `backend/scripts/verify-restore-drill.ps1` (strictly targets disposable `*_test` DBs only, verifies SHA-256 and empty target before restoring).

## Verification Commands

| Check | Command | Directory |
| :--- | :--- | :--- |
| Prisma validate / generate | `npx prisma validate; npx prisma generate` | `backend/` |
| Backend typecheck / lint / build | `npm run typecheck; npx eslint "src/**/*.ts" --quiet; npm run build` | `backend/` |
| Backend unit tests | `npm test -- --silent` | `backend/` |
| M8 live PostgreSQL suite (14 tests) | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\run-m8-acceptance.ps1` | `backend/` |
| Frontend typecheck / lint / build | `npx tsc --noEmit; npm run lint -- --quiet; npm run build` | `frontend/` |
| Frontend unit tests | `npm test -- --run` | `frontend/` |
| M9 Playwright E2E *(after installing `@playwright/test`)* | `npm run test:e2e` | `frontend/` |

## Security & Boundaries

- Secrets live only in ignored `.env` files or deployment secret managers — never committed.
- Passwords hashed with Argon2id; refresh tokens stored hashed (SHA-256) and rotated on every use.
- **CI Security Gates:** Backend and frontend CI jobs enforce blocking `npm audit --omit=dev` (all severities). Both production trees currently report **0 vulnerabilities** (`2026-12-30` full dev-only audits: `frontend` `1 moderate` in `minimatch` `GHSA-p9q2-3w37-w9wr`; `backend` `3 moderate` in `@nestjs/cli` -> `glob` -> `minimatch`).
- **Migrations & Docker:** Run `docker compose --profile migrate run --rm migrate` (uses dedicated `migrator` stage containing Prisma CLI 7.10.1) **before** starting the lean `runner` backend container (no Prisma CLI/devDeps).
- **Chapa Webhooks:** Strict raw-body HMAC-SHA256 (`timingSafeEqual`), no `JSON.stringify` fallback, 10s provider timeouts, server-side `/transaction/verify/:txRef`, exact `ETB` + amount + `tx_ref` checks, and atomic idempotent status transitions.
- See [PRODUCTION_RUNBOOK.md](docs/PRODUCTION_RUNBOOK.md) for M5/M6 open decisions, pending `eims_dev` migrations, rollout order, and Online Store activation requirements.
