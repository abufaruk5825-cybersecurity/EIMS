# EIMS — Electronics Inventory Management System

Unified platform for electronics **Retail (POS)**, **Wholesale**, and **Repair & Service** operations sharing one product catalog, one inventory ledger, one customer base, and one audit trail.

## Repository Layout

```
EIMS/
├── docs/               Phase 1–3 discovery and design documents
│   ├── phase1/         Business discovery, scope, workflows, rules, RTM
│   ├── phase2/         Architecture, ERD, data dictionary, Prisma schema, API spec
│   └── phase3/         Design system, navigation, UX patterns
├── backend/            NestJS REST API (Node.js + TypeScript + Prisma)
└── frontend/           React SPA (TypeScript + Tailwind CSS + Vite)
```

## Prerequisites

- Node.js ≥ 20 (built and verified on 24)
- npm ≥ 10
- PostgreSQL ≥ 16 running locally (verified against 18)

## Backend Setup

```powershell
cd backend
copy .env.example .env     # then edit .env with real values — never commit it
npm install
npx prisma generate
npx prisma migrate dev    # requires DATABASE_URL pointing at eims_dev
npm run start:dev         # http://localhost:3000/api/v1
```

Swagger UI: `http://localhost:3000/api/docs` (non-production only)

## Frontend Setup

```powershell
cd frontend
npm install
npm run dev               # http://localhost:5173 (proxies /api to :3000)
```

## Verification Commands

| Check | Command | Working directory |
|-------|---------|-------------------|
| Backend type-check | `npx tsc --noEmit` | `backend/` |
| Backend build | `npx nest build` | `backend/` |
| Backend unit tests | `npx jest --silent` | `backend/` |
| Prisma client | `npx prisma generate` | `backend/` |
| Migrations | `npx prisma migrate dev` | `backend/` |
| Frontend type-check | `npx tsc --noEmit` | `frontend/` |
| Frontend build | `npx vite build` | `frontend/` |
| Frontend tests | `npx vitest run` | `frontend/` |

## Security Notes

- All secrets live in `backend/.env`, which is git-ignored. Only `.env.example` placeholders are committed.
- Passwords are hashed with Argon2id. Refresh tokens are stored hashed (SHA-256) and rotated on every use.
- Every endpoint is guarded by default: throttle → JWT → RBAC permission string.
- Access tokens expire in 15 minutes; the frontend silently refreshes via rotating refresh tokens.

## Status

Phase 4 (Engineering Foundation) — backend and frontend scaffolds build, type-check, and pass unit tests. Database migration and end-to-end auth run are pending `backend/.env` configuration. See the Phase 4 report for details.
