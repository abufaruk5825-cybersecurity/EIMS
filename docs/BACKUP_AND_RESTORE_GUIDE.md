# EIMS Phase 4 — Backup, Retention, Encryption & Restore Guide

> **Status:** Scripts implemented (Windows & Linux); **staging Linux restore drill NOT YET EXECUTED** (Docker CLI and staging Linux host unavailable in this environment).

---

## 1. Available Scripts

| Platform | Backup Script | Restore Verification Script |
|---|---|---|
| Linux (Staging/Prod) | [backup-eims-prod.sh](file:///C:/Users/seyna/EIMS/backend/scripts/backup-eims-prod.sh) | [verify-restore-drill.sh](file:///C:/Users/seyna/EIMS/backend/scripts/verify-restore-drill.sh) |
| Windows (Local/Admin) | [backup-eims-prod.ps1](file:///C:/Users/seyna/EIMS/backend/scripts/backup-eims-prod.ps1) | [verify-restore-drill.ps1](file:///C:/Users/seyna/EIMS/backend/scripts/verify-restore-drill.ps1) |

Both backup scripts:
- Never read `.env` and never print or hardcode passwords.
- Produce PostgreSQL custom compressed format (`pg_dump -Fc -Z 6 --no-owner`).
- Validate archive table-of-contents immediately via `pg_restore --list`.
- Generate a `.sha256` integrity manifest alongside every backup file.
- Linux script enforces `umask 077`, `chmod 700` on backup directory, `chmod 600` on dump/manifest files, optional GPG encryption (`GPG_RECIPIENT`), and retention pruning (`RETENTION_DAYS`).

---

## 2. Recommended Production Retention & Encryption Policy

| Backup Tier | Frequency | Local Retention | Off-Host Encrypted Copy |
|---|---|---|---|
| Daily automated | `02:00 UTC` daily | `30` days (`RETENTION_DAYS=30`) | `90` days (object storage / separate host) |
| Pre-migration / release | Before every `prisma migrate deploy` | `90` days | `180` days |
| Monthly archive | 1st of month | Off-host only | `12` months (adjust for legal/tax rules once `OD-001` closes) |

- **Encryption at rest:** Set `GPG_RECIPIENT` (or use encrypted block volume / server-side KMS on off-host object storage). Store decryption private key **offline** outside the application host.
- **Unattended auth:** Use a `chmod 600` `.pgpass` file referenced via `PGPASSFILE` owned by the dedicated backup user (`eims_backup` with read-only DB privileges).

---

## 3. Linux Automated Scheduling Example (systemd / cron)

```cron
# /etc/cron.d/eims-backup (mode 0644, runs as dedicated backup user)
0 2 * * * eimsbackup DATABASE_NAME=eims_prod DB_USER=eims_backup DB_HOST=127.0.0.1 PGPASSFILE=/home/eimsbackup/.pgpass OUTPUT_DIR=/var/backups/eims RETENTION_DAYS=30 GPG_RECIPIENT=backups@example.com /opt/eims/backend/scripts/backup-eims-prod.sh >> /var/log/eims/backup.log 2>&1
```

Configure log monitoring to alert if `BACKUP_OK=` is not emitted within 26 hours or exit code is non-zero.

---

## 4. Isolated Restore Drill Execution (Staging Only)

```bash
# 1. Create a disposable *_test database on loopback staging PostgreSQL 18 (approved host)
# 2. Decrypt if .dump.gpg was created
# 3. Execute restore drill + source parity check:
DUMP_FILE=/var/backups/eims/eims_staging_YYYYMMDDTHHMMSSZ.dump \
TARGET_TEST_DB=eims_restore_verify_test \
SOURCE_DB=eims_staging \
DB_USER=eims_app \
DB_HOST=127.0.0.1 \
  ./backend/scripts/verify-restore-drill.sh
```

Safety guards enforce:
- Refuses `eims_dev`, `eims_prod`, `postgres`, `template0`, `template1`, or any DB not ending in `_test`.
- Refuses non-loopback `DB_HOST`.
- Never drops or creates databases automatically.
- Measures `RESTORE_DURATION_SECONDS` and compares exact `public` table list + row counts inside `BEGIN TRANSACTION READ ONLY`.

---

## 5. RPO / RTO Measurement Record

| Metric | Target Baseline | Measured Value | Status |
|---|---|---|---|
| **RPO** (max acceptable data loss) | `<= 24h` (daily dump) — shorten with WAL archiving if business requires | Pending staging/prod schedule | **NOT RUN** |
| **RTO** (full restore + smoke verification) | `<= 60 min` | Pending `RESTORE_DURATION_SECONDS` from Linux staging drill | **NOT RUN** |
| **Last executed restore drill** | Quarterly + pre-major release | None executed against staging Linux PostgreSQL 18 yet | **BLOCKED (no staging host)** |
