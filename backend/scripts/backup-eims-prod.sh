#!/usr/bin/env bash
# EIMS Production PostgreSQL Backup Script (Linux / Staging & Prod)
#
# Safety guarantees:
# - Never reads .env, never hardcodes or prints credentials.
# - Uses strict umask (077) and chmod 600 on backup and manifest files.
# - Uses custom compressed format (-Fc -Z 6 --no-owner) and validates TOC via pg_restore --list.
# - Writes a SHA-256 checksum manifest alongside every backup.
# - Supports optional age/GPG encryption hook and retention pruning.
#
# Required environment variables:
#   DATABASE_NAME   Target database (e.g. eims_prod)
#   DB_USER         Read-only backup role or approved DB user (e.g. eims_backup)
# Optional environment variables:
#   DB_HOST         Default: 127.0.0.1
#   DB_PORT         Default: 5432
#   OUTPUT_DIR      Default: /var/backups/eims
#   RETENTION_DAYS  Default: 30 (set 0 to disable local pruning)
#   PGPASSFILE      Recommended for unattended cron/systemd timers (chmod 600)
#   GPG_RECIPIENT   If set, encrypts dump to .dump.gpg and removes plaintext dump

set -euo pipefail
umask 077

: "${DATABASE_NAME:?Set DATABASE_NAME (e.g. eims_prod)}"
: "${DB_USER:?Set DB_USER (e.g. eims_backup)}"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5432}"
OUTPUT_DIR="${OUTPUT_DIR:-/var/backups/eims}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
GPG_RECIPIENT="${GPG_RECIPIENT:-}"

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "STOP: pg_dump not found in PATH" >&2
  exit 1
fi
if ! command -v pg_restore >/dev/null 2>&1; then
  echo "STOP: pg_restore not found in PATH" >&2
  exit 1
fi
if ! command -v sha256sum >/dev/null 2>&1; then
  echo "STOP: sha256sum not found in PATH" >&2
  exit 1
fi

mkdir -p "${OUTPUT_DIR}"
chmod 700 "${OUTPUT_DIR}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
START_TS="$(date -u +%s)"
DUMP_FILE="${OUTPUT_DIR}/${DATABASE_NAME}_${STAMP}.dump"

echo "Starting backup of ${DATABASE_NAME} on ${DB_HOST}:${DB_PORT} -> ${DUMP_FILE}"
pg_dump -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DATABASE_NAME}" \
  -Fc -Z 6 --no-owner -f "${DUMP_FILE}"

TOC_COUNT="$(pg_restore --list "${DUMP_FILE}" | wc -l | tr -d ' ')"
if [[ "${TOC_COUNT}" -eq 0 ]]; then
  echo "STOP: pg_restore --list returned 0 entries for ${DUMP_FILE}" >&2
  rm -f "${DUMP_FILE}"
  exit 1
fi

FINAL_FILE="${DUMP_FILE}"
if [[ -n "${GPG_RECIPIENT}" ]]; then
  if ! command -v gpg >/dev/null 2>&1; then
    echo "STOP: GPG_RECIPIENT set but gpg is not installed" >&2
    exit 1
  fi
  gpg --batch --yes --encrypt --recipient "${GPG_RECIPIENT}" --output "${DUMP_FILE}.gpg" "${DUMP_FILE}"
  shred -u "${DUMP_FILE}" 2>/dev/null || rm -f "${DUMP_FILE}"
  FINAL_FILE="${DUMP_FILE}.gpg"
fi

chmod 600 "${FINAL_FILE}"
MANIFEST_FILE="${FINAL_FILE}.sha256"
(cd "$(dirname "${FINAL_FILE}")" && sha256sum "$(basename "${FINAL_FILE}")") > "${MANIFEST_FILE}"
chmod 600 "${MANIFEST_FILE}"

SIZE_BYTES="$(wc -c < "${FINAL_FILE}" | tr -d ' ')"
END_TS="$(date -u +%s)"
DURATION_SEC="$((END_TS - START_TS))"

echo "BACKUP_OK=${FINAL_FILE}"
echo "MANIFEST=${MANIFEST_FILE}"
echo "SIZE_BYTES=${SIZE_BYTES}"
echo "TOC_ENTRIES=${TOC_COUNT}"
echo "DURATION_SECONDS=${DURATION_SEC}"

if [[ "${RETENTION_DAYS}" -gt 0 ]]; then
  echo "Pruning backups older than ${RETENTION_DAYS} days in ${OUTPUT_DIR}"
  find "${OUTPUT_DIR}" -maxdepth 1 -type f \( -name "${DATABASE_NAME}_*.dump*" -o -name "${DATABASE_NAME}_*.sha256" \) -mtime "+${RETENTION_DAYS}" -print -delete
fi
