<#
.SYNOPSIS
  EIMS M8 Live PostgreSQL Acceptance Execution Script (Windows PowerShell 5.1).

.DESCRIPTION
  Runs Steps 1 through 6 of backend/docs/M8_LIVE_EXECUTION_GUIDE.md inside ONE
  single Windows PowerShell 5.1 process targeting ONLY the local disposable
  database: eims_acceptance_test (localhost:5432, PostgreSQL 18.7, user eims_app).

  Safety guarantees:
  - Never hardcodes, prints, logs, or saves passwords or DATABASE_URL.
  - Never reads or modifies backend/.env.
  - Only permits explicitly allowlisted disposable test databases:
    eims_acceptance_test (default) or eims_m8_prisma7_test.
  - Never targets eims_dev, production, or any remote host.
  - Never runs prisma migrate reset, prisma db push, db:seed, DROP DATABASE, or CREATE DATABASE.
  - Stops immediately on any failure and never automatically retries.
  - Clears session DATABASE_URL, PGPASSWORD, and M8_EXPECTED_DB on completion or catchable error.
    (Note: forced termination or some Ctrl+C interruptions may bypass finally;
     if interrupted, run Remove-Item Env:DATABASE_URL, Env:PGPASSWORD, Env:M8_EXPECTED_DB -ErrorAction SilentlyContinue
     or close the PowerShell window.)
#>

param(
  [ValidateSet('eims_acceptance_test', 'eims_m8_prisma7_test')]
  [string]$TargetDb = 'eims_acceptance_test'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$currentStep = 'Initializing'
$allowedTargetDbs = @('eims_acceptance_test', 'eims_m8_prisma7_test')
if ($TargetDb -notin $allowedTargetDbs) {
  throw "STOP: TargetDb '$TargetDb' is not in the explicit allowlist ($($allowedTargetDbs -join ', '))."
}

function Clear-M8SessionEnv {
  Remove-Item Env:DATABASE_URL, Env:PGPASSWORD, Env:M8_EXPECTED_DB -ErrorAction SilentlyContinue
  $dbCleared = -not (Test-Path Env:DATABASE_URL)
  $pwCleared = -not (Test-Path Env:PGPASSWORD)
  return "DATABASE_URL_CLEARED=$dbCleared; PGPASSWORD_CLEARED=$pwCleared"
}

function Remove-M8SecretText {
  param([string]$Text)
  if ([string]::IsNullOrEmpty($Text)) { return '' }
  return ($Text -replace 'postgres(ql)?://[^@\s]+@', 'postgresql://[REDACTED]@')
}

function Assert-M8TestTarget {
  param([string]$ExpectedDb = $TargetDb)
  if ($ExpectedDb -notin $allowedTargetDbs) {
    throw "STOP: Expected database '$ExpectedDb' is not in the explicit allowlist."
  }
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
      $uDb -ne $ExpectedDb -or
      $uUser -ne 'eims_app') {
    throw "STOP: Effective DATABASE_URL does not match $ExpectedDb on localhost:5432 as eims_app (got db='$uDb', host='$uHost', port='$($u.Port)', user='$uUser')."
  }
  $prevEapLocal = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $env:M8_EXPECTED_DB = $ExpectedDb
    $ncLines = @(& node -e "const u = new URL(process.env.DATABASE_URL || ''); console.log([u.protocol, u.hostname, u.port, u.pathname.slice(1), u.username].join('|'));" 2>&1 | ForEach-Object { "$_" })
    $ncExit = $LASTEXITCODE
  } finally {
    Remove-Item Env:M8_EXPECTED_DB -ErrorAction SilentlyContinue
    $ErrorActionPreference = $prevEapLocal
  }
  $nc = ($ncLines -join '').Trim()
  if ($ncExit -ne 0) {
    throw "STOP: Node child-process DATABASE_URL check failed with exit code $ncExit"
  }
  $expectedNc = "postgresql:|localhost|5432|${ExpectedDb}|eims_app"
  if ($nc -ne $expectedNc) {
    throw "STOP: Child process saw unexpected DATABASE_URL target: $(Remove-M8SecretText $nc)"
  }
  return [pscustomobject]@{
    Scheme   = $u.Scheme
    Host     = $uHost
    Port     = $u.Port
    Database = $uDb
    User     = $uUser
    HasQuery = [bool]$u.Query
    NodeView = $nc
  }
}

try {
  # -- Step 1: Confirm directory, psql.exe & set session-only DATABASE_URL (hidden input) --
  $currentStep = 'Step 1 - Confirm directory and configure session-only DATABASE_URL'
  $expectedDir = 'C:\Users\seyna\EIMS\backend'
  Set-Location -LiteralPath $expectedDir
  if ((Get-Location).ProviderPath -ne $expectedDir) {
    throw "STOP: Current directory is '$((Get-Location).ProviderPath)', expected '$expectedDir'."
  }
  Write-Host "Working directory confirmed: $((Get-Location).ProviderPath)"

  $psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
  if (-not (Test-Path -LiteralPath $psql)) {
    throw "STOP: psql.exe not found at $psql"
  }
  Write-Host "psql.exe confirmed: $psql"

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
    $env:DATABASE_URL = "postgresql://eims_app:${encodedPw}@localhost:5432/${TargetDb}?schema=public"
    $env:PGPASSWORD = $plainPw
  } finally {
    if ($bstr -ne [IntPtr]::Zero) {
      [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    Remove-Variable plainPw, encodedPw, bstr, secPw -ErrorAction SilentlyContinue
  }

  # -- Step 2: Verify effective DATABASE_URL in PowerShell & Node child process (redacted) --
  $currentStep = 'Step 2 - Verify effective DATABASE_URL (redacted)'
  $targetInfo = Assert-M8TestTarget
  $targetInfo | Select-Object Scheme, Host, Port, Database, User, HasQuery | Format-List | Out-String | Write-Host
  Write-Host "Child-process target verified: $($targetInfo.NodeView)"

  # -- Step 3: Read-only DB identity, owner, version & 11 empty-state checks --
  $currentStep = 'Step 3 - Read-only DB identity, owner, version, and empty-state checks'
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
    $null = Assert-M8TestTarget
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
      $verifyRows = @($verifySql | & $psql -h localhost -p 5432 -U eims_app -d $TargetDb -v ON_ERROR_STOP=1 -X -A -t -F '|' 2>&1 | ForEach-Object { "$_" })
      $psqlExit = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $prevEap
    }
  } finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  }

  $verifyRows | ForEach-Object { Write-Host (Remove-M8SecretText $_) }
  if ($psqlExit -ne 0) {
    throw "STOP: psql read-only verification failed with exit code $psqlExit"
  }

  $idRow = $verifyRows | Where-Object { $_ -like 'IDENTITY|*' } | Select-Object -First 1
  if (-not $idRow) { throw 'STOP: Missing IDENTITY verification row from psql.' }
  $idParts = $idRow -split '\|'
  if ($idParts.Count -ne 7 -or
      $idParts[1] -ne $TargetDb -or
      $idParts[2] -ne 'eims_app' -or
      $idParts[3] -ne 'eims_app' -or
      $idParts[4] -notin @('127.0.0.1', '127.0.0.1/32', '::1', '::1/128') -or
      $idParts[5] -ne '5432' -or
      $idParts[6] -ne '18.7') {
    throw "STOP: Unexpected database identity/owner/version row: $idRow"
  }

  $countRows = @($verifyRows | Where-Object { $_ -notlike 'IDENTITY|*' -and $_ -match '\|' })
  if ($countRows.Count -ne 11) {
    throw "STOP: Expected 11 empty-check rows, got $($countRows.Count)."
  }
  foreach ($row in $countRows) {
    $parts = $row -split '\|'
    if ($parts[1] -ne '0') {
      throw "STOP: Database $TargetDb is NOT empty ($row). Do not run migrations."
    }
  }
  Write-Host 'Empty disposable database check passed: all 11 non-system object checks returned 0.'

  # -- Step 4: Verify local migration inventory, Prisma version & all 6 pending --
  $currentStep = 'Step 4 - Migration inventory and pre-deployment status check'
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
  Write-Host 'Local migration inventory verified: exact 6 expected migration folders.'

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
  $prismaVer | Where-Object { $_ -match '^prisma\s*:' -or $_ -match '^@prisma/client\s*:' } | ForEach-Object { Write-Host $_ }

  $null = Assert-M8TestTarget
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $statusLines = @(& npx prisma migrate status 2>&1 | ForEach-Object { ("$_" -replace '\x1b\[[0-9;]*m', '') })
    $statusExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $statusLines | ForEach-Object { Write-Host (Remove-M8SecretText $_) }
  $statusText = $statusLines -join "`n"

  if ($statusText -match '\bP10\d\d\b|\bP30\d\d\b|failed migration|drift') {
    throw "STOP: Prisma migrate status reported a database/migration error (exit $statusExit)."
  }
  $targetPattern = '\b' + [regex]::Escape($TargetDb) + '\b'
  if ($statusText -match '\beims_dev\b') {
    throw "STOP: Prisma migrate status referenced eims_dev instead of $TargetDb."
  }
  if ($statusText -notmatch $targetPattern) {
    throw "STOP: Prisma migrate status did not confirm target database $TargetDb."
  }
  foreach ($mig in $expectedMigrations) {
    if ($statusText -notmatch [regex]::Escape($mig)) {
      throw "STOP: Migration name missing from prisma migrate status output: $mig"
    }
  }
  if ($statusExit -ne 1) {
    throw "STOP: Expected prisma migrate status exit code 1 (all 6 migrations pending on empty $TargetDb), got exit code $statusExit."
  }
  Write-Host "Verified: all 6 expected pending migrations reported against $TargetDb (status exit $statusExit)."

  # -- Step 5: Apply all 6 migrations only to allowlisted target & verify DB --
  $currentStep = 'Step 5 - Apply 6 migrations and verify public._prisma_migrations'
  $null = Assert-M8TestTarget
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $deployLines = @(& npm run db:migrate:deploy 2>&1 | ForEach-Object { ("$_" -replace '\x1b\[[0-9;]*m', '') })
    $deployExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $deployLines | ForEach-Object { Write-Host (Remove-M8SecretText $_) }
  $deployText = $deployLines -join "`n"
  if ($deployText -match '\beims_dev\b') {
    throw "STOP: npm run db:migrate:deploy referenced eims_dev instead of $TargetDb."
  }
  if ($deployText -notmatch $targetPattern) {
    throw "STOP: npm run db:migrate:deploy did not confirm target database $TargetDb."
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
  $postLines | ForEach-Object { Write-Host (Remove-M8SecretText $_) }
  $postText = $postLines -join "`n"
  if ($postText -match '\beims_dev\b') {
    throw "STOP: Post-deploy prisma migrate status referenced eims_dev instead of $TargetDb."
  }
  if ($postText -notmatch $targetPattern) {
    throw "STOP: Post-deploy prisma migrate status did not confirm target database $TargetDb."
  }
  if ($postExit -ne 0) {
    throw "STOP: Post-deploy prisma migrate status failed with exit code $postExit"
  }
  if ($postText -notmatch 'Database schema is up to date!') {
    throw 'STOP: Post-deploy prisma migrate status exited 0, but did not confirm "Database schema is up to date!".'
  }

  $null = Assert-M8TestTarget
  $verifyMigJs = @'
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');
const { PrismaClient } = require('./dist/generated/prisma/client.js');
const expected = [
  '20261218065138_init',
  '20261225010500_add_product_image_url',
  '20261225235000_add_online_store',
  '20261226010500_add_multi_currency_support',
  '20261226020000_complete_multi_currency_accounting',
  '20261226030000_add_supplier_return_items',
];
(async () => {
  const allowed = new Set(['eims_acceptance_test', 'eims_m8_prisma7_test']);
  const expectedDb = (process.env.M8_EXPECTED_DB || '').trim();
  if (!allowed.has(expectedDb)) {
    throw new Error('Expected database not in allowlist: ' + expectedDb);
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const adapter = new PrismaPg(pool, { schema: 'public', disposeExternalPool: true });
  const prisma = new PrismaClient({ adapter });
  try {
    const id = await prisma.$queryRawUnsafe('SELECT current_database() AS db');
    const db = id[0] && id[0].db;
    if (db !== expectedDb) {
      throw new Error('Unexpected connected database: ' + db + ' (expected ' + expectedDb + ')');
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
    try {
      await prisma.$disconnect();
    } finally {
      if (!pool.ended) {
        await pool.end();
      }
    }
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
'@

  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $env:M8_EXPECTED_DB = $TargetDb
    $migCheckOut = @($verifyMigJs | & node 2>&1 | ForEach-Object { "$_" })
    $migCheckExit = $LASTEXITCODE
  } finally {
    Remove-Item Env:M8_EXPECTED_DB -ErrorAction SilentlyContinue
    $ErrorActionPreference = $prevEap
  }
  $migCheckOut | ForEach-Object { Write-Host (Remove-M8SecretText $_) }
  if ($migCheckExit -ne 0) {
    throw "STOP: Post-deploy _prisma_migrations database verification failed with exit code $migCheckExit"
  }
  $expectedMigBanner = 'DB_MIGRATIONS_VERIFIED:' + [regex]::Escape($TargetDb) + ':6'
  if (($migCheckOut -join "`n") -notmatch $expectedMigBanner) {
    throw "STOP: Did not receive expected DB_MIGRATIONS_VERIFIED:${TargetDb}:6 confirmation."
  }

  # -- Step 6: Run 8 guard + 6 live PostgreSQL acceptance tests (JSON validation) --
  $currentStep = 'Step 6 - Run M8 E2E suite (8 guard + 6 live PostgreSQL)'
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

    $guardSuite = @($report.testResults | Where-Object { $_.name -match 'test-db-guard\.e2e-spec\.ts$' })
    $liveSuite  = @($report.testResults | Where-Object { $_.name -match 'eims\.acceptance\.e2e-spec\.ts$' })
    if ($guardSuite.Count -ne 1 -or $guardSuite[0].status -ne 'passed' -or $guardSuite[0].assertionResults.Count -ne 8) {
      throw 'STOP: Guard suite did not execute and pass all 8 tests.'
    }
    if ($liveSuite.Count -ne 1 -or $liveSuite[0].status -ne 'passed' -or $liveSuite[0].assertionResults.Count -ne 6) {
      throw 'STOP: Live PostgreSQL acceptance suite did not execute and pass all 6 tests.'
    }

    foreach ($a in @($guardSuite[0].assertionResults) + @($liveSuite[0].assertionResults)) {
      if ($a.status -ne 'passed') {
        throw "STOP: Test did not pass: [$($a.status)] $($a.fullName)"
      }
    }
    foreach ($title in $expectedLiveTests) {
      $match = @($liveSuite[0].assertionResults | Where-Object { $_.title -eq $title -and $_.status -eq 'passed' })
      if ($match.Count -ne 1) {
        throw "STOP: Expected live acceptance test missing or not passed: $title"
      }
    }

    Write-Host 'M8 PASSED: guard=8/8, live_postgresql=6/6, total=14/14, failed=0, pending/skipped=0, todo=0.' -ForegroundColor Green
  } finally {
    Remove-Item -LiteralPath $jsonReport -Force -ErrorAction SilentlyContinue
  }
} catch {
  $cleanupStatus = Clear-M8SessionEnv
  $safeErr = Remove-M8SecretText $_.Exception.Message
  Write-Host "FAILED_STEP: $currentStep" -ForegroundColor Red
  Write-Host "ERROR: $safeErr" -ForegroundColor Red
  Write-Host "CLEANUP_CONFIRMED: $cleanupStatus" -ForegroundColor Yellow
  Write-Host 'NO_RETRY: Migrations and tests were NOT retried. Current database state was preserved (no drop, recreate, or reset).' -ForegroundColor Yellow
  throw
} finally {
  $finalCleanup = Clear-M8SessionEnv
  Write-Host "SESSION_ENV_CHECK: $finalCleanup"
}
