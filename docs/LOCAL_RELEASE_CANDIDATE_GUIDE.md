# EIMS — Local Release Candidate & Future VPS Deployment Guide

> **Release Candidate Baseline:** `main` @ `17d9acd97f13cae0813e36eeed5d7952058b34aa` (PR #1–#5 merged, CI Run #23 `4/4` green) + local branch `fix/rc-local-hardening` (late-payment Chapa webhook audit history + doc refresh).
> **Online Store:** Remains **disabled and unpublished** by default (`onlineStoreEnabled !== 'true'`).

---

## 1. Local Verified vs Not Verified Matrix

| Category | Status | Evidence |
|---|---|---|
| Backend typecheck, ESLint, Jest, Nest build, Prisma validate | **LOCAL VERIFIED** | `0` errors/warnings; `41/41` suites; Prisma 7 schema valid |
| Frontend typecheck, ESLint, Vitest, Vite build | **LOCAL VERIFIED** | `0` errors; `16/16` files; `234` modules built |
| Production dependency audits (`npm audit --omit=dev`) | **LOCAL VERIFIED** | Backend `0`, Frontend `0` |
| PowerShell scripts AST syntax (`backend/scripts/*.ps1`) | **LOCAL VERIFIED** | `parseErrors=0` on all 4 scripts |
| Remote CI (`origin/main` `17d9acd`, Run #23) | **CI VERIFIED** | `backend`, `frontend`, `docker-build`, `playwright-e2e` all `success` |
| Local Docker Compose runtime | **NOT VERIFIED** | Docker CLI not installed on this Windows host |
| Local Nginx (`nginx -t`), TLS 1.2/1.3, live HSTS/CSP | **NOT VERIFIED** | Nginx not installed; requires staging/VPS host + certificates |
| `bash -n` & Linux staging backup/restore drill (RPO/RTO) | **NOT VERIFIED** | `bash`/`psql` not in PATH; requires Linux staging PG18 host |
| External monitoring/alerting stack & log shipping | **NOT VERIFIED** | Health endpoints ready; external collector requires hosting |
| Chapa & Telebirr live sandbox checkout | **NOT VERIFIED** | No authorized sandbox keys configured |
| `OD-001` (Tax), `OD-006` (Repair Refunds), Release 2 email reset, UAT sign-off | **NOT VERIFIED / BLOCKED** | Requires project owner decisions & formal sign-off |

---

## 2. Running EIMS Locally for Demonstration (Windows PowerShell)

> Never print or commit `backend/.env`. Ensure your local `backend/.env` points to your approved local PostgreSQL 18 demo database (do not point tests at `eims_dev`).

```powershell
# Terminal 1 — Start Backend API (http://localhost:3000/api/v1)
Set-Location C:\Users\seyna\EIMS\backend
npm.cmd run start:dev

# Terminal 2 — Start Frontend UI (http://localhost:5173)
Set-Location C:\Users\seyna\EIMS\frontend
npm.cmd run dev

# Optional smoke checks (once running)
Invoke-RestMethod http://localhost:3000/api/v1/health/live
Invoke-RestMethod http://localhost:3000/api/v1/health/ready
```

### Safe Automated Local Checks (Zero DB Writes)

```powershell
# Backend
Set-Location C:\Users\seyna\EIMS\backend
npm.cmd run typecheck
npx.cmd eslint "src/**/*.ts"
npm.cmd test -- --silent
npm.cmd run build
npm.cmd audit --omit=dev

# Frontend
Set-Location C:\Users\seyna\EIMS\frontend
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd audit --omit=dev
```

---

## 3. Future Staging / VPS Deployment Checklist (When Hosting Becomes Available)

1. Provision isolated Linux host (Ubuntu LTS + Docker Engine + Compose plugin + Nginx + Certbot/TLS 1.2–1.3 + firewall allowing only 22/80/443).
2. Clone `main` (never copy local `.env` or untracked PDF/DOCX files). Configure runtime secrets outside Git (distinct `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CUSTOMER_JWT_ACCESS_SECRET`, least-privilege `DATABASE_URL` for `eims_app`, separate `MIGRATION_DATABASE_URL` for `eims_migrator`, empty `CHAPA_*` keys).
3. Validate Compose & build images:
   - `docker compose -f docker-compose.prod.example.yml config`
   - `docker compose -f docker-compose.prod.example.yml up -d postgres`
4. Take pre-migration backup (`backend/scripts/backup-eims-prod.sh`), verify SHA-256 & TOC, and confirm `bash -n` on both `.sh` scripts.
5. Apply pending Prisma migrations via dedicated `migrator` stage:
   - `docker compose -f docker-compose.prod.example.yml --profile migrate run --rm migrate`
6. Run [sync-auditor-permissions.sql](file:///C:/Users/seyna/EIMS/backend/scripts/sync-auditor-permissions.sql) dry-run (`ROLLBACK;`) first, review output, then commit after approval to revoke `purchasing:pay` from `AUDITOR`.
7. Start `backend` and `frontend`, verify `/api/v1/health/live`, `/api/v1/health/ready`, and disabled Online Store (`/api/v1/store/products`).
8. Install TLS reverse proxy based on [nginx.tls.example.conf](file:///C:/Users/seyna/EIMS/frontend/nginx.tls.example.conf), run `nginx -t`, verify TLS 1.2/1.3, HSTS (HTTPS only), and POS receipt printing under live CSP.
9. Execute isolated Linux restore drill ([verify-restore-drill.sh](file:///C:/Users/seyna/EIMS/backend/scripts/verify-restore-drill.sh)) against a disposable `*_test` DB and record measured **RPO/RTO**.
10. Wire monitoring/alerts ([MONITORING_AND_ALERTING_GUIDE.md](file:///C:/Users/seyna/EIMS/docs/MONITORING_AND_ALERTING_GUIDE.md)), close `OD-001` & `OD-006` ([BUSINESS_DECISIONS_PACKAGE.md](file:///C:/Users/seyna/EIMS/docs/BUSINESS_DECISIONS_PACKAGE.md)), and complete formal UAT sign-off ([UAT_ACCEPTANCE_PLAN.md](file:///C:/Users/seyna/EIMS/docs/UAT_ACCEPTANCE_PLAN.md)).
