#!/usr/bin/env bash
# EIMS Isolated Restore Drill Verification Script (Linux / Staging)
#
# Safety guarantees:
# - Strictly REFUSES eims_dev, eims_prod, postgres, or any DB not ending in _test.
# - Only permits loopback hosts (127.0.0.1, localhost, ::1) for the restore target.
# - Does not drop or create databases automatically.
# - Verifies SHA-256 checksum manifest when provided.
# - Measures exact restore duration in seconds for RTO evidence.
# - Compares public schema tables and row counts in BEGIN TRANSACTION READ ONLY.

set -euo pipefail

: "${DUMP_FILE:?Set DUMP_FILE path}"
: "${TARGET_TEST_DB:?Set TARGET_TEST_DB (must end with _test)}"
: "${DB_USER:?Set DB_USER}"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5432}"
EXPECTED_SHA256="${EXPECTED_SHA256:-}"
SOURCE_DB="${SOURCE_DB:-}"

case "${TARGET_TEST_DB}" in
  eims_dev|eims_prod|postgres|template0|template1)
    echo "STOP: Refusing forbidden restore target '${TARGET_TEST_DB}'" >&2
    exit 1
    ;;
  *_test) ;;
  *)
    echo "STOP: TARGET_TEST_DB '${TARGET_TEST_DB}' must end with _test" >&2
    exit 1
    ;;
esac

case "${DB_HOST}" in
  127.0.0.1|localhost|::1) ;;
  *)
    echo "STOP: Restore target DB_HOST '${DB_HOST}' must be loopback" >&2
    exit 1
    ;;
esac

if [[ ! -f "${DUMP_FILE}" ]]; then
  echo "STOP: Dump file not found: ${DUMP_FILE}" >&2
  exit 1
fi

if [[ -n "${EXPECTED_SHA256}" ]]; then
  ACTUAL_SHA="$(sha256sum "${DUMP_FILE}" | awk '{print $1}')"
  if [[ "${ACTUAL_SHA}" != "${EXPECTED_SHA256}" ]]; then
    echo "STOP: SHA-256 mismatch (expected=${EXPECTED_SHA256}, actual=${ACTUAL_SHA})" >&2
    exit 1
  fi
  echo "SHA256_OK=${ACTUAL_SHA}"
elif [[ -f "${DUMP_FILE}.sha256" ]]; then
  (cd "$(dirname "${DUMP_FILE}")" && sha256sum -c "$(basename "${DUMP_FILE}.sha256")")
  echo "MANIFEST_CHECK_OK"
fi

START_TS="$(date -u +%s)"
echo "Restoring ${DUMP_FILE} into ${TARGET_TEST_DB} on ${DB_HOST}:${DB_PORT}..."
pg_restore --clean --if-exists --no-owner --single-transaction \
  -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${TARGET_TEST_DB}" "${DUMP_FILE}"
END_TS="$(date -u +%s)"
RESTORE_SEC="$((END_TS - START_TS))"
echo "RESTORE_DURATION_SECONDS=${RESTORE_SEC}"

collect_counts() {
  local db="$1"
  psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${db}" -X -q -v ON_ERROR_STOP=1 -A -t <<'SQL'
BEGIN TRANSACTION READ ONLY;
DO $$
DECLARE
  r record;
  cnt bigint;
BEGIN
  FOR r IN
    SELECT schemaname, tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY schemaname, tablename
  LOOP
    EXECUTE format('SELECT count(*) FROM %I.%I', r.schemaname, r.tablename) INTO cnt;
    RAISE NOTICE '%|%', r.schemaname || '.' || r.tablename, cnt;
  END LOOP;
END $$;
ROLLBACK;
SQL
}

TMP_TARGET="$(mktemp)"
trap 'rm -f "${TMP_TARGET}" "${TMP_SOURCE:-}"' EXIT
collect_counts "${TARGET_TEST_DB}" 2>&1 | sed -n 's/^NOTICE:  //p' | sort > "${TMP_TARGET}"
TARGET_TABLES="$(wc -l < "${TMP_TARGET}" | tr -d ' ')"
echo "RESTORED_PUBLIC_TABLES=${TARGET_TABLES}"

if [[ "${TARGET_TABLES}" -eq 0 ]]; then
  echo "STOP: Restored database has 0 public tables" >&2
  exit 1
fi

if [[ -n "${SOURCE_DB}" ]]; then
  TMP_SOURCE="$(mktemp)"
  collect_counts "${SOURCE_DB}" 2>&1 | sed -n 's/^NOTICE:  //p' | sort > "${TMP_SOURCE}"
  if diff -u "${TMP_SOURCE}" "${TMP_TARGET}"; then
    echo "ROW_COUNT_VERIFICATION=EXACT_MATCH"
  else
    echo "STOP: Row count / table mismatch detected between ${SOURCE_DB} and ${TARGET_TEST_DB}" >&2
    exit 1
  fi
else
  echo "ROW_COUNT_VERIFICATION=NOT_COMPARED (set SOURCE_DB for full parity check)"
fi

echo "RESTORE_DRILL_OK"
