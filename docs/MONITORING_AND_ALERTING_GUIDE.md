# EIMS Phase 5 — Production Monitoring, Logging & Alerting Guide

> **Status:** Health probes implemented & unit-tested in [health.controller.ts](file:///C:/Users/seyna/EIMS/backend/src/modules/health/health.controller.ts). External monitoring/alerting stack deployment remains pending staging/production host provisioning.

---

## 1. Health, Liveness & Readiness Endpoints

All health endpoints are `@Public()` and `@SkipThrottle()`, and return zero secrets, SQL strings, or credentials:

| Endpoint | Purpose | DB Query | Success (`200`) | Failure (`503`) |
|---|---|---|---|---|
| `GET /api/v1/health` | Combined check (Docker `HEALTHCHECK` & backwards-compatible) | `SELECT 1` | `{ status, database, dbLatencyMs, uptimeSeconds, timestamp }` | `ServiceUnavailableException` |
| `GET /api/v1/health/live` | Process liveness probe (prevents restart loops during brief DB outage) | None | `{ status, uptimeSeconds, memoryRssBytes, timestamp }` | Process hung / unreachable |
| `GET /api/v1/health/ready` | Load balancer / orchestrator readiness probe | `SELECT 1` | `{ status, database, dbLatencyMs, timestamp }` | `ServiceUnavailableException` |

---

## 2. Structured Logging & Redaction Contract

- Backend emits structured JSON request/response logs via `LoggingInterceptor` with `X-Request-Id` correlation.
- Docker Compose rotates container logs (`json-file`, `max-size: "10m"`, `max-file: "3"`).
- **Never logged:** passwords, `Authorization` headers, cookies, JWTs, `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, full `DATABASE_URL`, or customer PII beyond operational IDs.
- **Recommended retention:**
  - Application logs: `30` days hot, `90` days compressed archive.
  - Security / `audit_logs` & `stock_movements` (DB append-only): retain per business/tax policy (do **not** purge).

---

## 3. Alert Matrix & Recommended Thresholds

| Signal | Warning Threshold | Critical Threshold | Suggested Action |
|---|---|---|---|
| Backend `/api/v1/health/ready` | 1 failed probe | 2+ consecutive failures (`>= 60s`) | Check backend container, DB status, `X-Request-Id` error logs |
| Frontend `/` HTTP availability | Latency `> 2s` | Non-200 for `>= 60s` | Check Nginx container, TLS expiry, upstream backend health |
| DB connectivity / latency | `dbLatencyMs > 250ms` | `dbLatencyMs > 1000ms` or `503` | Inspect PG18 locks, active connections, disk I/O |
| DB connection pool | `>= 75%` of `max_connections` | `>= 90%` of `max_connections` | Identify long-running queries; tune pool size |
| API HTTP 5xx rate | `>= 1%` over 5 min | `>= 5%` over 5 min | Inspect stack traces by `X-Request-Id`; consider rollback |
| Auth failures (`401`/`403`) | Spike `> 20/min` per IP | Sustained brute-force / lockout wave | Verify rate limiting (`@Throttle`); inspect offending IPs |
| Container restarts | `>= 1` restart in 1h | Crash-loop (`>= 3` in 15m) | Inspect `docker logs` and memory limits (`OOMKilled`) |
| Host disk usage | `>= 75%` | `>= 85%` | Prune old logs/images; expand volume before PG18 fills disk |
| Host / container memory | `>= 80%` | `>= 90%` | Inspect `memoryRssBytes` trend & leak suspects |
| Automated backup job | Missing `BACKUP_OK=` for `26h` | Exit code != 0 or missing `36h` | Re-run backup manually; verify disk, `.pgpass`, and permissions |
| Chapa webhook failures | Any signature mismatch | `>= 3` failed/timeout webhooks in 15m | Keep Online Store disabled if anomalous; reconcile `tx_ref` |
| TLS certificate expiry | `< 21` days | `< 7` days | Trigger ACME renewal and `nginx -t && systemctl reload nginx` |

---

## 4. Safe Staging Smoke Verification Commands

```bash
# Liveness (must return 200 without DB load)
curl -sfS http://127.0.0.1:8080/api/v1/health/live

# Readiness (must return 200 with database=up and dbLatencyMs)
curl -sfS http://127.0.0.1:8080/api/v1/health/ready

# Combined health check
curl -sfS http://127.0.0.1:8080/api/v1/health

# Confirm security headers & CSP on frontend root
curl -sI http://127.0.0.1:8080/ | grep -iE 'content-security-policy|x-content-type-options|x-frame-options|referrer-policy|permissions-policy'

# Verify Online Store remains disabled by default (must fail closed)
curl -i -sS http://127.0.0.1:8080/api/v1/store/products
```

---

## 5. Escalation & Incident Runbook Reference

See [INCIDENT_RESPONSE_AND_STAGING_CHECKLIST.md](file:///C:/Users/seyna/EIMS/docs/INCIDENT_RESPONSE_AND_STAGING_CHECKLIST.md) for SEV-1/2/3 severity definitions, secret rotation sequence, and recovery steps.
