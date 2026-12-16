# EIMS — Backup and Recovery Strategy
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## 1. Recovery Objectives

The following targets are proposed. Customer must confirm acceptable values before production deployment.

| Metric | Definition | Proposed Target | Status |
|--------|-----------|----------------|--------|
| RPO (Recovery Point Objective) | Maximum data loss if the system fails | ≤ 1 hour | ❓ Pending customer confirmation |
| RTO (Recovery Time Objective) | Maximum downtime before system is restored | ≤ 4 hours | ❓ Pending customer confirmation |
| Backup retention | How long backups are kept | 30 days rolling | ❓ Pending customer confirmation |

---

## 2. What Must Be Backed Up

| Data | Location | Criticality |
|------|---------|-------------|
| PostgreSQL database | All tables — especially stock_movements, sales, invoices, audit_logs | Critical |
| Uploaded product images | File storage (local disk or cloud bucket) | Medium |
| Environment configuration | .env files and secrets | High — but stored separately from code |
| Application code | Git repository | Low — code can be redeployed from git |

---

## 3. Backup Types

### 3.1 Automated Daily Full Backup

```
Schedule: Daily at 02:00 local business time (low-traffic window)
Tool: pg_dump (PostgreSQL native)
Format: Custom format (-Fc) — allows selective restore
Retention: 30 rolling days
Storage: Off-site (separate cloud region or separate provider from production)

Command:
  pg_dump \
    --dbname=eims_production \
    --format=custom \
    --file=/backups/eims_$(date +%Y%m%d_%H%M%S).dump \
    --no-password

Verification after each backup:
  pg_restore --list /backups/eims_<latest>.dump | wc -l
  → Fail alert if line count drops >10% from previous backup
```

### 3.2 Continuous WAL Archiving (Point-in-Time Recovery)

```
PostgreSQL WAL (Write-Ahead Log) archiving allows recovery to any point in time,
not just the last daily backup snapshot.

Configuration:
  wal_level = replica
  archive_mode = on
  archive_command = 'cp %p /wal_archive/%f'  (or cloud storage equivalent)

This covers the gap between the last daily backup and the moment of failure.
Combined with daily backup + WAL = RPO of minutes, not hours.
```

### 3.3 Pre-Migration Snapshot

```
Before every database migration (Prisma migrate deploy):
  1. Take a manual pg_dump snapshot tagged with migration version
  2. Store separately from rolling backups
  3. Keep until the following migration is confirmed stable

This enables rollback of a failed migration without data loss.
```

---

## 4. Recovery Procedures

### 4.1 Full Database Restore (complete failure)

```bash
# Step 1: Stop the application
docker compose stop api

# Step 2: Drop and recreate the database
psql -c "DROP DATABASE IF EXISTS eims_production;"
psql -c "CREATE DATABASE eims_production;"

# Step 3: Restore from the latest full backup
pg_restore \
  --dbname=eims_production \
  --no-owner \
  /backups/eims_<latest>.dump

# Step 4: If WAL archiving is active, replay WAL up to desired recovery point
# (requires PostgreSQL recovery configuration)

# Step 5: Restart the application
docker compose up -d api

# Step 6: Verify row counts and spot-check recent transactions
```

### 4.2 Point-in-Time Recovery

```bash
# Restore to 14:30:00 on 2026-12-15 (e.g., just before an accidental bulk delete):

# Step 1: Restore latest full backup before the target time
pg_restore --dbname=eims_recovery /backups/eims_20261215_020000.dump

# Step 2: Configure PostgreSQL to replay WAL up to recovery target
# recovery.conf:
#   recovery_target_time = '2026-12-15 14:30:00'
#   restore_command = 'cp /wal_archive/%f %p'

# Step 3: Start PostgreSQL in recovery mode; it will stop at the target time
# Step 4: Verify data integrity at recovery point
# Step 5: Promote to normal operation
```

### 4.3 Single-Table Restore (accidental data loss)

```bash
# If a specific table was corrupted or accidentally truncated:

# Restore to a temporary database
pg_restore \
  --dbname=eims_temp \
  --table=stock_movements \
  /backups/eims_<latest>.dump

# Then selectively copy rows from temp to production
psql eims_production -c "
  INSERT INTO stock_movements
  SELECT * FROM dblink('dbname=eims_temp', 'SELECT * FROM stock_movements')
  AS t(id text, ...)
  ON CONFLICT DO NOTHING;
"
```

---

## 5. Backup Monitoring and Alerting

| Alert | Trigger | Action |
|-------|---------|--------|
| Backup job failed | pg_dump exits non-zero | Alert system admin immediately |
| Backup size anomaly | File size drops >15% from previous day | Alert; investigate before next business day |
| Backup age exceeded | No successful backup in 25 hours | Critical alert; check schedule |
| WAL gap detected | WAL sequence gap in archive | Alert; PITR continuity may be broken |
| Disk space | Backup storage >80% full | Alert; prune old backups or expand storage |

---

## 6. Backup Security

| Requirement | Implementation |
|-------------|---------------|
| Backup files encrypted at rest | AES-256 encryption on the backup storage volume |
| Access to backup storage restricted | Only the backup service account; no developer access to production backups |
| Backup credentials stored securely | In environment variables / secret manager; not in code |
| Off-site storage | Separate cloud region or provider from production |
| Backup restore tested | Monthly restore drill to a staging environment to confirm recoverability |

---

## 7. Environment Configuration Backup

```
Application secrets (.env, database credentials, JWT secrets) are:
  - Never committed to git
  - Stored in a secret manager (e.g., AWS Secrets Manager, HashiCorp Vault, or encrypted .env.vault)
  - The secret manager itself is backed up by the cloud provider

In case of disaster:
  - Retrieve secrets from the secret manager
  - Redeploy application from git
  - Restore database from backup
  - System is fully operational
```

---

## 8. Maintenance Window Policy

| Activity | Recommended Window | Expected Downtime |
|---------|-------------------|------------------|
| Database migrations | Off-peak hours (11 PM – 5 AM) | 2–10 minutes |
| Application deployments | Off-peak hours | < 1 minute (rolling restart) |
| Major infrastructure changes | Scheduled; customer notified 48 hours in advance | Up to 2 hours |
| Emergency patches | Immediate; customer notified by SMS/email | Varies |

---

## 9. Data Retention Policy

| Data | Retention | Reason |
|------|-----------|--------|
| Transaction records (sales, invoices) | Minimum 7 years | Tax and legal compliance (pending country confirmation) |
| Audit logs | Minimum 7 years | Compliance |
| Stock movements | Permanent | Operational integrity |
| Soft-deleted records | Permanent | Referenced by transactions |
| Refresh tokens (revoked) | 90 days after expiry | Security audit |
| Password reset tokens (used) | 30 days | Security audit |

Retention periods depend on the country's legal requirements, which are pending OD-001 confirmation.
