# EIMS — Phase 4 Engineering Foundation Report
**Date:** 2026-12-16  
**Status:** Foundation complete and verified; database migration pending one local action

---

## 1. Verified Environment

| Component | Version | Status |
|-----------|---------|--------|
| Node.js | v24.12.0 | ✅ |
| npm | 11.6.2 | ✅ |
| TypeScript (backend) | 5.x strict | ✅ |
| NestJS | 11.x (CLI 12 detected locally) | ✅ |
| Prisma CLI / Client | 6.19.3 | ✅ |
| PostgreSQL service | 18 (postgresql-x64-18, Running, :5432 listening) | ✅ |
| React + Vite | React 18 / Vite 6 | ✅ |
| Tailwind CSS | 3.4 | ✅ |
| Git | 2.56.1 (repo initialised, branch `main`) | ✅ |
| Docker | Not installed | ⚠️ Not required — PostgreSQL runs as a native Windows service |

---

## 2. What Was Built

### 2.1 Backend (`backend/`)

**Configuration**
- `package.json` — all scripts: build, start:dev, typecheck, test, db:migrate, db:generate
- `tsconfig.json` / `tsconfig.build.json` — strict mode, path aliases
- `nest-cli.json` — Swagger plugin enabled
- `.env.example` — placeholders only, committed
- `prisma/schema.prisma` — **copied verbatim from the approved Phase 2 schema** (`docs/phase2/05_prisma_schema.prisma`); no schema was invented or altered

**Core infrastructure**
- `src/main.ts` — Helmet, CORS allowlist, `/api` prefix + URI versioning (`/api/v1`), global ValidationPipe (whitelist + transform), global exception filter, transform + logging interceptors, Swagger UI at `/api/docs` (non-production)
- `src/app.module.ts` — ConfigModule (app config factory), ThrottlerModule (default + auth named throttles), global guard chain **Throttler → JwtAuthGuard → RbacGuard** (deny by default), PrismaModule, AuditModule, and all 14 feature modules registered
- `src/prisma/` — PrismaService extends PrismaClient with lifecycle connect/disconnect logging and a soft-delete helper
- `src/audit/` — AuditService writing append-only `audit_logs` rows (failures logged, never crash the request)
- `src/common/` — exception filter mapping Nest and Prisma errors (P2002 duplicate, P2025 not found) to the structured error envelope with requestId; transform interceptor producing `{success, message, data, meta}`; logging interceptor; JWT guard with `@Public()` bypass; RBAC guard checking permission strings from `@RequirePermission()`; `@CurrentUser()` decorator; pagination DTO with meta builder
- `src/modules/auth/` — full implementation: login (Argon2id verify, lockout after N failures with 15-minute lock, failure-count reset, generic credential error to prevent enumeration), rotating refresh tokens (SHA-256 hashed at rest, revocation on rotation/logout), profile endpoint, change-password, forgot-password stub returning 200 unconditionally, JWT strategy validating the UserPayload; controller with Swagger decorators and stricter auth throttle; unit tests

**Stub feature modules (Phase 5 targets)**
users, roles, branches, products, customers, suppliers, inventory, purchasing, sales, wholesale, repair, reports, settings — each with controller/service/module wired and registered, returning an explicit "not yet implemented" payload behind JWT auth

### 2.2 Frontend (`frontend/`)

- Vite + React + TypeScript, Tailwind (design tokens from Phase 3: primary/success/warning/danger/info scales, Inter + JetBrains Mono)
- `services/api.ts` — typed Axios client: bearer injection from auth store, structured `ApiError`, single-retry silent refresh on 401 with request queueing
- `services/auth.service.ts` — login/logout/profile/change-password typed calls
- `store/auth.store.ts` — Zustand store with persistence of the user only; **access token intentionally never persisted**
- `hooks/useSilentRefresh.ts` — restores the access token on boot via rotating refresh
- Layout shell matching Phase 3: collapsible dark Sidebar (nav filtered by the user's permission strings), Header (global search, notifications, user menu with sign-out), AuthLayout
- Routes: `/login` (guest-guarded), protected `/*` under AppLayout with Dashboard and 404 pages
- `LoginPage` — React Hook Form + zod validation, inline field errors, server-error banner, submitting state
- Vitest setup with jsdom and Testing Library

### 2.3 Root

- `.gitignore` covering `.env` variants, node_modules, dist, coverage, migration artifacts
- `README.md` — layout, prerequisites, setup, full verification command table, security notes

---

## 3. Verification Results (all executed, none assumed)

| Check | Command | Result |
|-------|---------|--------|
| Backend dependency install | `npm install` | ✅ 761 packages |
| Prisma client generation | `npx prisma generate` | ✅ Client v6.19.3 generated from approved schema |
| Prisma schema validation | `npx prisma validate` | ✅ "The schema is valid" |
| Backend type-check | `npx tsc --noEmit` | ✅ 0 errors |
| Backend build | `npx nest build` | ✅ exit 0 |
| Backend unit tests | `npx jest --silent` | ✅ 2 suites, 8/8 tests passed |
| Backend boot check | `node dist/main.js` | ✅ All modules resolved; every controller route mapped under `/api/v1`; process exited cleanly only at Prisma connect due to missing `DATABASE_URL` (expected fail-safe) |
| Frontend dependency install | `npm install` | ✅ 404 packages |
| Frontend type-check | `npx tsc --noEmit` | ✅ 0 errors |
| Frontend production build | `npx vite build` | ✅ 164 modules transformed, bundle emitted |
| Frontend unit tests | `npx vitest run` | ✅ 4/4 tests passed |

Type errors found during type-checking were fixed in code (audit actor typing, Prisma-6 error-class handling in the exception filter, JWT sign overloads, expiry-string casts, frontend store destructuring bug) — each fix was re-verified by a passing re-run.

---

## 4. Items Requiring Manual Local Action

**Only one item remains:** `backend/.env` does not exist yet on this machine.

You stated the database (`eims_dev`), owner (`eims_app`), host and port are already configured locally. To finish the remaining verification steps, create `backend/.env` with the exact keys from `backend/.env.example`, filling in your real values:

```
NODE_ENV=development
PORT=3000
DATABASE_URL="postgresql://eims_app:<your eims_app password>@localhost:5432/eims_dev"
JWT_ACCESS_SECRET=<long random string>
JWT_REFRESH_SECRET=<different long random string>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
ALLOWED_ORIGINS=http://localhost:5173
THROTTLE_TTL=60000
THROTTLE_LIMIT=100
```

Generate suitable secrets in PowerShell:

```powershell
-join ((1..64) | ForEach-Object { [char](Get-Random -Minimum 33 -Maximum 127) })
```

Once the file exists, the remaining steps I will run immediately:

1. `npx prisma migrate dev --name init` — first migration generated **from the approved Phase 2 schema only**
2. `npx prisma migrate status` and a table-count verification query against `eims_dev`
3. Backend boot against the real database (connection verified in logs)
4. End-to-end check: boot backend + frontend, call `/api/v1/auth/login` and `/auth/me`, confirm the response envelope and 401 behaviour on missing tokens

---

## 5. Not Claimed Complete (intentionally)

- **Database migration** — not executed; blocked only on `backend/.env`. No migration files exist yet, so nothing can be "assumed" migrated.
- **First admin user seed** — deferred until migration runs; will be created via a one-time development seed script with a forced password change, never with default credentials in production.
- **E2E/API tests against a live database** — written expectations exist (envelope shape, 401/403 behaviour verified in unit tests); live-run pending migration.
- **Feature modules** — stubs only by design; full implementations are Phase 5+ scope per the phase plan.

## 6. Known Non-Blocking Observations

- `npm audit` reports vulnerabilities in both dependency trees (backend: 25 incl. 4 high; frontend: 9 incl. 2 critical). These are pre-release scaffold dependencies; per the Phase 2 security checklist they must be resolved before any production deployment and are tracked as release-gate items, not foundation blockers.
- recharts 2.x is end-of-life upstream; upgrading to v3 is scheduled with the dashboard work in a later phase.
- Docker is absent on this machine; the PostgreSQL-native setup satisfies development. The compose file from the architecture remains optional tooling for environments that want it.
