# EIMS — M8 Live PostgreSQL Execution Guide (Windows PowerShell 5.1)

> **Target database:** `eims_acceptance_test` (local disposable PostgreSQL 18.7 database only)
> **Project root:** `C:\Users\seyna\EIMS`
> **Backend directory:** `C:\Users\seyna\EIMS\backend`
> **Strict boundary:** Never run this guide against `eims_dev`, any production database, or any remote host. Do **not** run `db:seed`, `prisma migrate reset`, `prisma db push`, `DROP DATABASE`, or `CREATE DATABASE`.
>
> **WARNING — Never run bare `npx prisma migrate status`, `npm run db:migrate:deploy`, or `npm run test:e2e` standalone:** Without session-only `$env:DATABASE_URL` set first, Prisma automatically loads `backend/.env` and targets **`eims_dev`**. Always run these commands only through Section 3 or Section 3B below, where `Assert-M8TestTarget` verifies `$env:DATABASE_URL` points to `eims_acceptance_test` immediately before each command. (Note: even when `$env:DATABASE_URL` is set, Prisma 6 may still print `Environment variables loaded from .env` for unrelated variables; always verify the `Datasource "db": PostgreSQL database "eims_acceptance_test"` line.)

---

## 1. Preconditions

Confirm all of the following before running:

1. You are using **Windows PowerShell 5.1** on the local machine where PostgreSQL 18.7 is running.
2. `C:\Program Files\PostgreSQL\18\bin\psql.exe` exists.
3. The disposable database `eims_acceptance_test` already exists on `localhost:5432`, is owned by `eims_app`, and is **empty** (never reuse `eims_dev` or a populated database).
4. Node.js, npm, and `backend/node_modules` are already installed (no `npm install` required).
5. You know the PostgreSQL password for `eims_app` (entered interactively via hidden input — **never** paste it into chat, logs, or scripts).
6. You will **not** edit `backend/.env`. Setting `$env:DATABASE_URL` affects only this PowerShell session and takes precedence over `.env` for Prisma CLI, Node, and Jest child processes.
7. Separate scope remains untouched:
   - **M1 (`eims_dev`)**: 4 pending migrations remain unapplied.
   - **M5 (Repair Refunds)** & **M6 (Dynamic Tax Engine / OD-001)**: pending business/tax policy decisions.
   - **Online Store**: remains disabled and unpublished.

---

## 2. How Each Safety Check Works

| Step | Purpose | Stops Immediately If |
| :--- | :--- | :--- |
| **1** | Confirms working directory `C:\Users\seyna\EIMS\backend`, verifies `psql.exe`, and builds session-only `$env:DATABASE_URL` from hidden input (`Read-Host -AsSecureString` + `Marshal::PtrToStringBSTR` + `ZeroFreeBSTR`) | Wrong directory, missing `psql.exe`, or empty password |
| **2** | Defines `Assert-M8TestTarget` (checks scheme, loopback host, port `5432`, no `?host=`/`?hostaddr=`, exact DB `eims_acceptance_test`, user `eims_app`, and matching Node child-process view) and invokes it before Steps 4, 5, and 6 | Any URL/target mismatch in PowerShell or spawned Node child process, or forbidden query-param host override |
| **3** | Runs `BEGIN TRANSACTION READ ONLY;` via `psql.exe` to verify DB identity, DB owner (`eims_app`), PG version `18.7`, and `0` objects across **11** non-system categories (`public` and any extra user schemas), then immediately clears `Env:PGPASSWORD` | Non-zero exit, wrong identity/owner/version, or any non-zero object count |
| **4** | Verifies exact 6 local `prisma/migrations` folders, prints installed Prisma version, and runs ANSI-stripped `npx prisma migrate status` | Folder mismatch, `P10xx`/`P30xx`/drift error, any mention of `eims_dev`, missing `eims_acceptance_test`, or missing migration name |
| **5** | Calls `Assert-M8TestTarget`, runs `npm run db:migrate:deploy` (`prisma migrate deploy` only) while verifying output targets `eims_acceptance_test` (never `eims_dev`), calls `Assert-M8TestTarget` again before post-deploy `prisma migrate status`, and verifies `current_database()` + all 6 `public._prisma_migrations` rows via `PrismaClient` bound explicitly to `process.env.DATABASE_URL` | Target mismatch, `eims_dev` referenced, non-zero exit, wrong connected DB, missing row, `rolled_back_at` set, or `applied_steps_count < 1` |
| **6** | Calls `Assert-M8TestTarget`, runs `npm run test:e2e -- --verbose --json "--outputFile=$jsonReport"` (temp JSON in `$env:TEMP`, always deleted in `finally`), and validates exact JSON totals and per-test results (`test-db.ts` also checks `assertSafeTestDatabaseUrl` + live `current_database()`) | Target mismatch, non-zero exit, missing report, guard suite != `8/8` passed, live suite != `6/6` passed, any non-`passed` test, or missing live test title |
| **Catch / Finally** | Immediately clears `Env:DATABASE_URL` and `Env:PGPASSWORD` and reports `DATABASE_URL_CLEARED=True; PGPASSWORD_CLEARED=True` without printing previous values | Runs on normal completion and catchable errors (not guaranteed on forced termination or every Ctrl+C interruption — run Section 4 manually if interrupted) |

### Empty-Database Inspection Scope (Step 3)

Inspects `public` **and** any other non-system schema for:
1. `extra_user_schemas`
2. `tables_and_foreign` (`r`, `p`, `f`)
3. `views_and_matviews` (`v`, `m`)
4. `sequences` (`S`)
5. `composite_types` (`c`)
6. `enums_and_domains` (`e`, `d`)
7. `routines_all_user_schemas` (`pg_proc`)
8. `user_triggers` (non-internal triggers in non-system schemas)
9. `event_triggers` (`pg_event_trigger`)
10. `prisma_migrations_table` (`_prisma_migrations` in any non-system schema)
11. `non_default_extensions` (`pg_extension` excluding `plpgsql`)

Intentionally excluded: PostgreSQL internal catalogs (`pg_catalog`, `information_schema`, `pg_toast`), session temp schemas (`pg_temp_%`, `pg_toast_temp_%`), the built-in `plpgsql` extension, and cluster-wide roles/tablespaces that are not database-local.

---

## 3. Complete Copyable PowerShell 5.1 Execution Sequence

Open a **fresh Windows PowerShell 5.1 window** and run the block below only after you authorize M8 execution:

```powershell
$ErrorActionPreference = 'Stop'
$currentStep = 'Initializing'

try {
  # ── Step 1: Confirm working directory & set session-only DATABASE_URL (hidden input) ──
  $currentStep = 'Step 1 — Confirm directory & configure session-only DATABASE_URL'
  $expectedDir = 'C:\Users\seyna\EIMS\backend'
  Set-Location -LiteralPath $expectedDir
  if ((Get-Location).ProviderPath -ne $expectedDir) {
    throw "STOP: Current directory is '$((Get-Location).ProviderPath)', expected '$expectedDir'."
  }
  "Working directory confirmed: $((Get-Location).ProviderPath)"

  $psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
  if (-not (Test-Path -LiteralPath $psql)) {
    throw "STOP: psql.exe not found at $psql"
  }

  $secPw = Read-Host -Prompt 'Enter PostgreSQL password for eims_app (hidden input)' -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPw)
  $plainPw = $null
  $encodedPw = $null
  try {
    $plainPw = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    if ([string]::IsNullOrEmpty($plainPw)) {
      throw 'STOP: Password cannot be empty.'
    }
    $encodedPw = [System.Uri]::EscapeDataString($plainPw)
    $env:DATABASE_URL = "postgresql://eims_app:${encodedPw}@localhost:5432/eims_acceptance_test?schema=public"
    $env:PGPASSWORD = $plainPw
  } finally {
    if ($bstr -ne [IntPtr]::Zero) {
      [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    Remove-Variable plainPw, encodedPw, bstr, secPw -ErrorAction SilentlyContinue
  }

  # ── Step 2: Define Assert-M8TestTarget & verify effective DATABASE_URL (redacted) ──
  $currentStep = 'Step 2 — Verify effective DATABASE_URL (redacted)'
  function Assert-M8TestTarget {
    if (-not (Test-Path Env:DATABASE_URL) -or [string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
      throw 'STOP: Session DATABASE_URL is not set. Refusing to let Prisma or Jest fall back to .env (eims_dev).'
    }
    $u = [System.Uri]$env:DATABASE_URL
    $uUser = ($u.UserInfo -split ':', 2)[0]
    $uHost = $u.Host.Trim('[', ']')
    $uDb = $u.AbsolutePath.TrimStart('/')
    $uQuery = $u.Query.TrimStart('?')
    if ($uQuery -match '(^|&)(host|hostaddr)=') {
      throw 'STOP: Forbidden host/hostaddr query parameter detected in session DATABASE_URL.'
    }
    if ($u.Scheme -notin @('postgresql', 'postgres') -or
        $uHost -notin @('localhost', '127.0.0.1', '::1') -or
        $u.Port -ne 5432 -or
        $uDb -ne 'eims_acceptance_test' -or
        $uUser -ne 'eims_app') {
      throw "STOP: Effective DATABASE_URL does not match eims_acceptance_test on localhost:5432 as eims_app (got db='$uDb', host='$uHost', port='$($u.Port)', user='$uUser')."
    }
    $nc = node -e "const u = new URL(process.env.DATABASE_URL || ''); console.log([u.protocol, u.hostname, u.port, u.pathname.slice(1), u.username].join('|'));"
    if ($LASTEXITCODE -ne 0) {
      throw "STOP: Node child-process DATABASE_URL check failed with exit code $LASTEXITCODE"
    }
    if ($nc.Trim() -ne 'postgresql:|localhost|5432|eims_acceptance_test|eims_app') {
      throw "STOP: Child process saw unexpected DATABASE_URL target: $($nc.Trim())"
    }
    return [pscustomobject]@{
      Scheme   = $u.Scheme
      Host     = $uHost
      Port     = $u.Port
      Database = $uDb
      User     = $uUser
      HasQuery = [bool]$u.Query
      NodeView = $nc.Trim()
    }
  }

  $targetInfo = Assert-M8TestTarget
  $targetInfo | Select-Object Scheme, Host, Port, Database, User, HasQuery | Format-List
  "Child-process target verified: $($targetInfo.NodeView)"

  # ── Step 3: Verify DB identity, version & empty state across all non-system schemas ──
  $currentStep = 'Step 3 — Read-only DB identity & empty-state verification'
  $verifySql = @'
BEGIN TRANSACTION READ ONLY;
SELECT 'IDENTITY',
       current_database(),
       current_user,
       pg_get_userbyid(d.datdba),
       coalesce(inet_server_addr()::text, ''),
       coalesce(inet_server_port()::text, ''),
       current_setting('server_version')
  FROM pg_database d
 WHERE d.datname = current_database();
SELECT 'extra_user_schemas', count(*)
  FROM pg_namespace n
 WHERE n.nspname NOT IN ('public', 'pg_catalog', 'information_schema', 'pg_toast')
   AND n.nspname NOT LIKE 'pg_temp_%'
   AND n.nspname NOT LIKE 'pg_toast_temp_%'
UNION ALL
SELECT 'tables_and_foreign', count(*)
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
   AND n.nspname NOT LIKE 'pg_temp_%'
   AND n.nspname NOT LIKE 'pg_toast_temp_%'
   AND c.relkind IN ('r', 'p', 'f')
UNION ALL
SELECT 'views_and_matviews', count(*)
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
   AND n.nspname NOT LIKE 'pg_temp_%'
   AND n.nspname NOT LIKE 'pg_toast_temp_%'
   AND c.relkind IN ('v', 'm')
UNION ALL
SELECT 'sequences', count(*)
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
   AND n.nspname NOT LIKE 'pg_temp_%'
   AND n.nspname NOT LIKE 'pg_toast_temp_%'
   AND c.relkind = 'S'
UNION ALL
SELECT 'composite_types', count(*)
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
   AND n.nspname NOT LIKE 'pg_temp_%'
   AND n.nspname NOT LIKE 'pg_toast_temp_%'
   AND c.relkind = 'c'
UNION ALL
SELECT 'enums_and_domains', count(*)
  FROM pg_type t
  JOIN pg_namespace n ON n.oid = t.typnamespace
 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
   AND n.nspname NOT LIKE 'pg_temp_%'
   AND n.nspname NOT LIKE 'pg_toast_temp_%'
   AND t.typtype IN ('e', 'd')
UNION ALL
SELECT 'routines_all_user_schemas', count(*)
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
   AND n.nspname NOT LIKE 'pg_temp_%'
   AND n.nspname NOT LIKE 'pg_toast_temp_%'
UNION ALL
SELECT 'user_triggers', count(*)
  FROM pg_trigger tg
  JOIN pg_class c ON c.oid = tg.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE NOT tg.tgisinternal
   AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
   AND n.nspname NOT LIKE 'pg_temp_%'
   AND n.nspname NOT LIKE 'pg_toast_temp_%'
UNION ALL
SELECT 'event_triggers', count(*)
  FROM pg_event_trigger
UNION ALL
SELECT 'prisma_migrations_table', count(*)
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
   AND n.nspname NOT LIKE 'pg_temp_%'
   AND n.nspname NOT LIKE 'pg_toast_temp_%'
   AND c.relname = '_prisma_migrations'
UNION ALL
SELECT 'non_default_extensions', count(*)
  FROM pg_extension
 WHERE extname <> 'plpgsql';
COMMIT;
'@

  $verifyRows = $null
  $psqlExit = 0
  try {
    $verifyRows = @($verifySql | & $psql -h localhost -p 5432 -U eims_app -d eims_acceptance_test -v ON_ERROR_STOP=1 -X -A -t -F '|')
    $psqlExit = $LASTEXITCODE
  } finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  }

  if ($psqlExit -ne 0) {
    throw "STOP: psql read-only verification failed with exit code $psqlExit"
  }

  $verifyRows | ForEach-Object { $_ }

  $idRow = $verifyRows | Where-Object { $_ -like 'IDENTITY|*' } | Select-Object -First 1
  if (-not $idRow) { throw 'STOP: Missing IDENTITY verification row from psql.' }
  $idParts = $idRow -split '\|'
  if ($idParts.Count -ne 7 -or
      $idParts[1] -ne 'eims_acceptance_test' -or
      $idParts[2] -ne 'eims_app' -or
      $idParts[3] -ne 'eims_app' -or
      $idParts[4] -notin @('127.0.0.1', '127.0.0.1/32', '::1', '::1/128') -or
      $idParts[5] -ne '5432' -or
      $idParts[6] -ne '18.7') {
    throw "STOP: Unexpected database identity/owner/version row: $idRow"
  }

  $countRows = $verifyRows | Where-Object { $_ -notlike 'IDENTITY|*' -and $_ -match '\|' }
  if ($countRows.Count -ne 11) {
    throw "STOP: Expected 11 empty-check rows, got $($countRows.Count)."
  }
  foreach ($row in $countRows) {
    $parts = $row -split '\|'
    if ($parts[1] -ne '0') {
      throw "STOP: Database eims_acceptance_test is NOT empty ($row). Do not run migrations."
    }
  }
  'Empty disposable database check passed: all 11 non-system object checks returned 0.'

  # ── Step 4: Verify local migration inventory, Prisma version & pending status ──
  $currentStep = 'Step 4 — Migration inventory & Prisma status check'
  $expectedMigrations = @(
    '20261218065138_init',
    '20261225010500_add_product_image_url',
    '20261225235000_add_online_store',
    '20261226010500_add_multi_currency_support',
    '20261226020000_complete_multi_currency_accounting',
    '20261226030000_add_supplier_return_items'
  )

  $localMigrations = @(Get-ChildItem -LiteralPath '.\prisma\migrations' -Directory | Sort-Object Name | Select-Object -ExpandProperty Name)
  if ($localMigrations.Count -ne $expectedMigrations.Count -or
      (@(Compare-Object -ReferenceObject $expectedMigrations -DifferenceObject $localMigrations -SyncWindow 0).Count -ne 0)) {
    throw "STOP: Local prisma/migrations directories do not match the expected 6 migrations. Found: $($localMigrations -join ', ')"
  }
  'Local migration inventory verified: exact 6 expected migration folders.'

  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $prismaVer = @(& npx prisma --version 2>&1 | ForEach-Object { ("$_" -replace '\x1b\[[0-9;]*m', '') })
    $prismaVerExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  if ($prismaVerExit -ne 0) {
    throw "STOP: npx prisma --version failed with exit code $prismaVerExit"
  }
  $prismaVer | Where-Object { $_ -match '^prisma\s*:' -or $_ -match '^@prisma/client\s*:' } | ForEach-Object { $_ }

  $null = Assert-M8TestTarget
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $statusLines = @(& npx prisma migrate status 2>&1 | ForEach-Object { ("$_" -replace '\x1b\[[0-9;]*m', '') })
    $statusExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $statusLines | ForEach-Object { $_ }
  $statusText = $statusLines -join "`n"

  if ($statusText -match '\bP10\d\d\b|\bP30\d\d\b|failed migration|drift') {
    throw "STOP: Prisma migrate status reported a database/migration error (exit $statusExit)."
  }
  if ($statusText -match '\beims_dev\b') {
    throw 'STOP: Prisma migrate status referenced eims_dev instead of eims_acceptance_test.'
  }
  if ($statusText -notmatch '\beims_acceptance_test\b') {
    throw 'STOP: Prisma migrate status did not confirm target database eims_acceptance_test.'
  }
  foreach ($mig in $expectedMigrations) {
    if ($statusText -notmatch [regex]::Escape($mig)) {
      throw "STOP: Migration name missing from prisma migrate status output: $mig"
    }
  }
  if ($statusExit -ne 1) {
    throw "STOP: Expected prisma migrate status exit code 1 (all 6 migrations pending on empty eims_acceptance_test), got exit code $statusExit."
  }
  "Verified: all 6 expected pending migrations reported against eims_acceptance_test (status exit $statusExit)."

  # ── Step 5: Apply all 6 migrations using prisma migrate deploy only & verify DB ──
  $currentStep = 'Step 5 — Apply 6 migrations & verify _prisma_migrations'
  $null = Assert-M8TestTarget
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $deployLines = @(& npm run db:migrate:deploy 2>&1 | ForEach-Object { ("$_" -replace '\x1b\[[0-9;]*m', '') })
    $deployExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $deployLines | ForEach-Object { $_ }
  $deployText = $deployLines -join "`n"
  if ($deployText -match '\beims_dev\b') {
    throw 'STOP: npm run db:migrate:deploy referenced eims_dev instead of eims_acceptance_test.'
  }
  if ($deployText -notmatch '\beims_acceptance_test\b') {
    throw 'STOP: npm run db:migrate:deploy did not confirm target database eims_acceptance_test.'
  }
  if ($deployExit -ne 0) {
    throw "STOP: npm run db:migrate:deploy failed with exit code $deployExit"
  }

  $null = Assert-M8TestTarget
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $postLines = @(& npx prisma migrate status 2>&1 | ForEach-Object { ("$_" -replace '\x1b\[[0-9;]*m', '') })
    $postExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $postLines | ForEach-Object { $_ }
  $postText = $postLines -join "`n"
  if ($postText -match '\beims_dev\b') {
    throw 'STOP: Post-deploy prisma migrate status referenced eims_dev instead of eims_acceptance_test.'
  }
  if ($postText -notmatch '\beims_acceptance_test\b') {
    throw 'STOP: Post-deploy prisma migrate status did not confirm target database eims_acceptance_test.'
  }
  if ($postExit -ne 0) {
    throw "STOP: Post-deploy prisma migrate status failed with exit code $postExit"
  }

  $null = Assert-M8TestTarget

  $verifyMigJs = @'
const { PrismaClient } = require('@prisma/client');
const expected = [
  '20261218065138_init',
  '20261225010500_add_product_image_url',
  '20261225235000_add_online_store',
  '20261226010500_add_multi_currency_support',
  '20261226020000_complete_multi_currency_accounting',
  '20261226030000_add_supplier_return_items',
];
(async () => {
  const prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  try {
    const id = await prisma.$queryRawUnsafe('SELECT current_database() AS db');
    const db = id[0] && id[0].db;
    if (db !== 'eims_acceptance_test') {
      throw new Error('Unexpected connected database: ' + db);
    }
    const rows = await prisma.$queryRawUnsafe(
      'SELECT migration_name, finished_at, rolled_back_at, applied_steps_count FROM public._prisma_migrations ORDER BY started_at ASC, migration_name ASC'
    );
    if (rows.length !== expected.length) {
      throw new Error('Expected ' + expected.length + ' applied migration rows, got ' + rows.length);
    }
    for (let i = 0; i < expected.length; i++) {
      const r = rows[i];
      if (r.migration_name !== expected[i] || !r.finished_at || r.rolled_back_at || Number(r.applied_steps_count) < 1) {
        throw new Error('Invalid migration row at index ' + i + ': ' + JSON.stringify(r));
      }
    }
    console.log('DB_MIGRATIONS_VERIFIED:' + db + ':' + rows.length);
  } finally {
    await prisma.$disconnect();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
'@

  $migCheckOut = $verifyMigJs | & node
  if ($LASTEXITCODE -ne 0) {
    throw "STOP: Post-deploy _prisma_migrations database verification failed with exit code $LASTEXITCODE"
  }
  $migCheckOut | ForEach-Object { $_ }
  if (($migCheckOut -join "`n") -notmatch 'DB_MIGRATIONS_VERIFIED:eims_acceptance_test:6') {
    throw 'STOP: Did not receive expected DB_MIGRATIONS_VERIFIED:eims_acceptance_test:6 confirmation.'
  }

  # ── Step 6: Run 8 guard + 6 live PostgreSQL acceptance tests (JSON validation) ──
  $currentStep = 'Step 6 — Run M8 E2E suite (8 guard + 6 live PostgreSQL)'
  $null = Assert-M8TestTarget
  $expectedLiveTests = @(
    'enforces PostgreSQL CHECK (currency = ETB) on online_orders, online_payments, and online_refunds',
    'prevents concurrent overselling across two simultaneous POS sales using FOR UPDATE locks',
    'blocks unclassified legacy variants in typed sales and preserves historical cost snapshots after price edits',
    'conserves exact inventory across warehouse stock transfer dispatch and shortage receipt',
    'executes full purchasing AP lifecycle in USD with mismatch rejection and supplier return stock deduction',
    'separates ETB and USD across sales, credit limits, and profitability/dashboard reports'
  )

  $jsonReport = Join-Path ([System.IO.Path]::GetTempPath()) ("eims-m8-jest-" + [guid]::NewGuid().ToString('N') + '.json')
  try {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
      & npm run test:e2e -- --verbose --json "--outputFile=$jsonReport"
      $e2eExit = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $prevEap
    }

    if ($e2eExit -ne 0) {
      throw "STOP: npm run test:e2e exited with code $e2eExit"
    }
    if (-not (Test-Path -LiteralPath $jsonReport)) {
      throw 'STOP: Jest JSON report was not created.'
    }

    $report = Get-Content -LiteralPath $jsonReport -Raw | ConvertFrom-Json
    if (-not $report.success -or
        $report.numTotalTestSuites -ne 2 -or
        $report.numPassedTestSuites -ne 2 -or
        $report.numFailedTestSuites -ne 0 -or
        $report.numPendingTestSuites -ne 0 -or
        $report.numTotalTests -ne 14 -or
        $report.numPassedTests -ne 14 -or
        $report.numFailedTests -ne 0 -or
        $report.numPendingTests -ne 0 -or
        $report.numTodoTests -ne 0) {
      throw ("STOP: Unexpected Jest totals: suites=$($report.numPassedTestSuites)/$($report.numTotalTestSuites) failedSuites=$($report.numFailedTestSuites) pendingSuites=$($report.numPendingTestSuites) tests=$($report.numPassedTests)/$($report.numTotalTests) failed=$($report.numFailedTests) pending=$($report.numPendingTests) todo=$($report.numTodoTests)")
    }

    $guardSuite = $report.testResults | Where-Object { $_.name -match 'test-db-guard\.e2e-spec\.ts$' }
    $liveSuite  = $report.testResults | Where-Object { $_.name -match 'eims\.acceptance\.e2e-spec\.ts$' }
    if (-not $guardSuite -or $guardSuite.status -ne 'passed' -or $guardSuite.assertionResults.Count -ne 8) {
      throw 'STOP: Guard suite did not execute and pass all 8 tests.'
    }
    if (-not $liveSuite -or $liveSuite.status -ne 'passed' -or $liveSuite.assertionResults.Count -ne 6) {
      throw 'STOP: Live PostgreSQL acceptance suite did not execute and pass all 6 tests.'
    }

    foreach ($a in @($guardSuite.assertionResults) + @($liveSuite.assertionResults)) {
      if ($a.status -ne 'passed') {
        throw "STOP: Test did not pass: [$($a.status)] $($a.fullName)"
      }
    }
    foreach ($title in $expectedLiveTests) {
      $match = $liveSuite.assertionResults | Where-Object { $_.title -eq $title -and $_.status -eq 'passed' }
      if (-not $match) {
        throw "STOP: Expected live acceptance test missing or not passed: $title"
      }
    }

    'M8 PASSED: guard=8/8, live_postgresql=6/6, total=14/14, failed=0, pending/skipped=0, todo=0.'
  } finally {
    Remove-Item -LiteralPath $jsonReport -Force -ErrorAction SilentlyContinue
  }
} catch {
  Remove-Item Env:DATABASE_URL, Env:PGPASSWORD -ErrorAction SilentlyContinue
  $dbUrlCleared = -not (Test-Path Env:DATABASE_URL)
  $pgPwCleared  = -not (Test-Path Env:PGPASSWORD)
  Write-Host "FAILED_STEP: $currentStep" -ForegroundColor Red
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "CLEANUP_CONFIRMED: DATABASE_URL_CLEARED=$dbUrlCleared; PGPASSWORD_CLEARED=$pgPwCleared" -ForegroundColor Yellow
  Write-Host 'NO_RETRY: Migrations and tests were NOT retried. Current database state was preserved (no drop, recreate, or reset).' -ForegroundColor Yellow
  throw
} finally {
  Remove-Item Env:DATABASE_URL, Env:PGPASSWORD -ErrorAction SilentlyContinue
  $dbUrlClearedFinal = -not (Test-Path Env:DATABASE_URL)
  $pgPwClearedFinal  = -not (Test-Path Env:PGPASSWORD)
  Write-Host "SESSION_ENV_CHECK: DATABASE_URL_CLEARED=$dbUrlClearedFinal; PGPASSWORD_CLEARED=$pgPwClearedFinal"
}
```

---

## 3B. Standalone Safe Migration Status Check (Read-Only, `eims_acceptance_test` Only)

Use this block if you ever want to check migration status **by itself** without running migrations or tests. Do **not** run bare `npx prisma migrate status` (which loads `backend/.env` and targets `eims_dev`).

> **Expected migration state:**
> - On a newly created, empty **`eims_acceptance_test`**, the expected state is **all 6 migrations pending** (`0` applied). *(The "4 pending, 2 applied" state belongs only to `eims_dev`, which M8 never touches.)*
> - **Exit-code behavior (Prisma 6):** `prisma migrate status` returns exit code `0` when all 6 migrations are applied (up to date) and exit code `1` when migrations are pending. Because the block below enforces `$statusExit -ne 0`, it **deliberately stops** if any migration is still pending (after printing the output). For pre-deployment verification of an empty `eims_acceptance_test` with all 6 pending migrations, use **Section 3 Step 4**, which validates all 6 expected migration names and permits exit code `1` only when there are no `P10xx`/`P30xx`/drift errors.

```powershell
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath 'C:\Users\seyna\EIMS\backend'

try {
  $secPw = Read-Host -Prompt 'Enter PostgreSQL password for eims_app (hidden input)' -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPw)
  $plainPw = $null
  $encodedPw = $null
  try {
    $plainPw = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    if ([string]::IsNullOrEmpty($plainPw)) { throw 'STOP: Password cannot be empty.' }
    $encodedPw = [System.Uri]::EscapeDataString($plainPw)
    $env:DATABASE_URL = "postgresql://eims_app:${encodedPw}@localhost:5432/eims_acceptance_test?schema=public"
  } finally {
    if ($bstr -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    Remove-Variable plainPw, encodedPw, bstr, secPw -ErrorAction SilentlyContinue
  }

  $nc = node -e "const u = new URL(process.env.DATABASE_URL || ''); console.log([u.protocol, u.hostname, u.port, u.pathname.slice(1), u.username].join('|'));"
  if ($LASTEXITCODE -ne 0 -or $nc.Trim() -ne 'postgresql:|localhost|5432|eims_acceptance_test|eims_app') {
    throw "STOP: Refusing unexpected DATABASE_URL target: $($nc.Trim())"
  }

  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $lines = @(& npx prisma migrate status 2>&1 | ForEach-Object { ("$_" -replace '\x1b\[[0-9;]*m', '') })
    $statusExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $lines | ForEach-Object { $_ }
  $text = $lines -join "`n"
  if ($text -match '\beims_dev\b' -or $text -notmatch '\beims_acceptance_test\b') {
    throw 'STOP: prisma migrate status did not target eims_acceptance_test exclusively.'
  }
  if ($text -match '\bP10\d\d\b|\bP30\d\d\b|failed migration|drift') {
    throw "STOP: Prisma migrate status reported a database/migration error (exit $statusExit)."
  }
  if ($statusExit -ne 0) {
    throw "STOP: Prisma migrate status failed with exit code $statusExit."
  }
  if ($text -notmatch 'Database schema is up to date!') {
    throw 'STOP: Prisma migrate status exited 0, but did not confirm "Database schema is up to date!".'
  }
  "Confirmed read-only status target: eims_acceptance_test (exit $statusExit; schema up to date)."
} finally {
  Remove-Item Env:DATABASE_URL, Env:PGPASSWORD -ErrorAction SilentlyContinue
  Write-Host "SESSION_ENV_CHECK: DATABASE_URL_CLEARED=$(-not (Test-Path Env:DATABASE_URL)); PGPASSWORD_CLEARED=$(-not (Test-Path Env:PGPASSWORD))"
}
```

### Database Target Verification Matrix (Every M8 Command)

| Step / Command | Target Mechanism | `eims_dev` Protection |
| :--- | :--- | :--- |
| Step 3 `psql.exe` | Explicit `-h localhost -p 5432 -U eims_app -d eims_acceptance_test` | SQL asserts `current_database() = 'eims_acceptance_test'` and owner `eims_app` |
| Step 4 `npx prisma migrate status` | Session `$env:DATABASE_URL` verified by `Assert-M8TestTarget` | Rejects output matching `\beims_dev\b`; requires `\beims_acceptance_test\b` |
| Step 5 `npm run db:migrate:deploy` | Session `$env:DATABASE_URL` verified by `Assert-M8TestTarget` | Rejects output matching `\beims_dev\b`; requires `\beims_acceptance_test\b` |
| Step 5 post-deploy `npx prisma migrate status` | Session `$env:DATABASE_URL` verified by `Assert-M8TestTarget` | Rejects output matching `\beims_dev\b`; requires `\beims_acceptance_test\b` |
| Step 5 `node` `_prisma_migrations` check | `PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } })` + `Assert-M8TestTarget` | Asserts live `SELECT current_database()` equals `'eims_acceptance_test'` |
| Step 6 `npm run test:e2e` | Session `$env:DATABASE_URL` verified by `Assert-M8TestTarget` + explicit `createTestPrismaClient(dbUrl)` | `test-db.ts` enforces `assertSafeTestDatabaseUrl()` + live `SELECT current_database()` before `TRUNCATE` |
| Section 3B standalone `migrate status` | Session `$env:DATABASE_URL` verified by Node check | Rejects `\beims_dev\b`, requires `\beims_acceptance_test\b`, rejects `P10xx`/`P30xx`/drift, stops on `$statusExit -ne 0`, requires `Database schema is up to date!`, clears env in `finally` |

---

## 4. Clearing Temporary Environment Variables Manually

> **Important:** PowerShell's `finally` block runs on normal completion and catchable errors, but it is **not guaranteed** to execute after forced termination (for example, closing the window, `Stop-Process`, or task kill) or every Ctrl+C interruption. If execution is interrupted before `SESSION_ENV_CHECK: DATABASE_URL_CLEARED=True; PGPASSWORD_CLEARED=True` appears—or if you run commands individually—immediately run the standalone manual cleanup block below (or close the PowerShell session):

```powershell
Remove-Item Env:DATABASE_URL, Env:PGPASSWORD -ErrorAction SilentlyContinue
$dbUrlCleared = -not (Test-Path Env:DATABASE_URL)
$pgPwCleared  = -not (Test-Path Env:PGPASSWORD)
"CLEANUP_CONFIRMED: DATABASE_URL_CLEARED=$dbUrlCleared; PGPASSWORD_CLEARED=$pgPwCleared"
```

Expected output: `CLEANUP_CONFIRMED: DATABASE_URL_CLEARED=True; PGPASSWORD_CLEARED=True` (previous values are never shown).

---

## 5. What to Do If Any Step Fails

1. **Do not retry** migrations or tests automatically.
2. Confirm `DATABASE_URL_CLEARED=True; PGPASSWORD_CLEARED=True` appeared in the output. If execution was interrupted (Ctrl+C or forced termination) or that confirmation did not print, run Section 4 manually right away.
3. **Preserve the current database state** — do **not** drop, recreate, or reset `eims_acceptance_test` or `eims_dev`.
4. Copy only the redacted `FAILED_STEP`, `ERROR`, and any non-secret step output (never passwords or `DATABASE_URL`).
5. Review what happened before deciding next action:
   - **Step 1–2 failure:** Fix directory, `psql.exe` path, or password input; DB was never contacted.
   - **Step 3 failure:** Verify PostgreSQL 18.7 service, `eims_app` auth, or inspect why `eims_acceptance_test` is not empty.
   - **Step 4 failure:** Check `prisma/migrations` folders and Prisma connection/error code.
   - **Step 5 failure:** Inspect `public._prisma_migrations` read-only on `eims_acceptance_test` to see which migration failed before taking any corrective step.
   - **Step 6 failure:** Review the failing Jest test name/stack trace from `--verbose` output (note: `resetTestDatabase()` runs in `beforeEach`, leaving synthetic test fixtures inside `eims_acceptance_test` only).

---

## 6. Final M8 Verification Checklist

- [ ] `test/test-db-guard.e2e-spec.ts` — **8** database guard tests executed and passed
- [ ] `test/eims.acceptance.e2e-spec.ts` — **6** live PostgreSQL acceptance tests executed and passed
- [ ] Total Jest result — **14** passed, **0** failed, **0** skipped/pending, **0** todo
- [ ] All **6** migrations recorded in `eims_acceptance_test.public._prisma_migrations` with `finished_at IS NOT NULL`, `rolled_back_at IS NULL`, `applied_steps_count >= 1`:
  1. `20261218065138_init`
  2. `20261225010500_add_product_image_url`
  3. `20261225235000_add_online_store`
  4. `20261226010500_add_multi_currency_support`
  5. `20261226020000_complete_multi_currency_accounting`
  6. `20261226030000_add_supplier_return_items`
- [ ] `DATABASE_URL_CLEARED=True; PGPASSWORD_CLEARED=True` confirmed after completion
- [ ] `eims_dev` (**M1**), **M5**, **M6**, and Online Store disabled state remain unchanged
