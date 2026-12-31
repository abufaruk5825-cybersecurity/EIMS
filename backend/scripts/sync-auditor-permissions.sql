-- EIMS AUD-01 Remediation: Revoke 'purchasing:pay' from the AUDITOR role.
--
-- IMPORTANT SAFETY RULES:
-- 1. DO NOT RUN against eims_dev or production without explicit approval and
--    a verified pre-change backup.
-- 2. Inspect the pre-check SELECT output before committing.
-- 3. Default script ends with ROLLBACK (dry-run mode). Change ROLLBACK to
--    COMMIT only when explicitly executing the approved change.
-- 4. This script is strictly idempotent: re-running after commit deletes 0 rows.

BEGIN;

-- Pre-check: inspect any existing AUDITOR -> purchasing:pay assignment
SELECT r.name AS role_name, rp.permission
FROM role_permissions rp
JOIN roles r ON r.id = rp."roleId"
WHERE r.name = 'AUDITOR'
ORDER BY rp.permission;

-- Revoke ONLY purchasing:pay from AUDITOR (leaves all other roles untouched)
DELETE FROM role_permissions rp
USING roles r
WHERE rp."roleId" = r.id
  AND r.name = 'AUDITOR'
  AND rp.permission = 'purchasing:pay';

-- Post-check: must return 0 rows
SELECT r.name AS role_name, rp.permission
FROM role_permissions rp
JOIN roles r ON r.id = rp."roleId"
WHERE r.name = 'AUDITOR'
  AND rp.permission = 'purchasing:pay';

-- Optional verification that AUDITOR still has zero write/pay/approve permissions
SELECT r.name AS role_name, rp.permission
FROM role_permissions rp
JOIN roles r ON r.id = rp."roleId"
WHERE r.name = 'AUDITOR'
  AND (
    rp.permission LIKE '%:create'
    OR rp.permission LIKE '%:edit'
    OR rp.permission LIKE '%:delete'
    OR rp.permission LIKE '%:pay'
    OR rp.permission LIKE '%:approve'
    OR rp.permission LIKE '%:void'
    OR rp.permission LIKE '%:return'
    OR rp.permission LIKE '%:archive'
    OR rp.permission LIKE '%:close'
  );

-- Dry-run safeguard: replace with COMMIT; only after reviewing output above
-- and receiving explicit change approval for the exact target database.
ROLLBACK;
