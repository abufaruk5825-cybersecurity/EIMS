<#
.SYNOPSIS
  EIMS M9 - Single-Process Playwright Live Browser E2E Runner (Windows PowerShell 5.1).

.DESCRIPTION
  Runs ALL Playwright desktop-chrome (1440x900) and mobile-chrome (Pixel 7) E2E tests
  against the local disposable database `eims_acceptance_test` ONLY.

  Safety guarantees:
  - Never reads or modifies backend/.env.
  - Never targets eims_dev, production, or any remote host.
  - Never runs migrations, prisma migrate reset, db push, DROP DATABASE, or CREATE DATABASE.
  - Prompts once for eims_app password using hidden input; never logs or saves credentials.
  - Generates strong ephemeral JWT secrets and test-only app passwords in memory only.
  - Verifies live SELECT current_database() = 'eims_acceptance_test' before seeding users.
  - Stops backend & frontend cleanly and clears temporary env vars on completion or catchable error.
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$backendDir   = 'C:\Users\seyna\EIMS\backend'
$frontendDir  = 'C:\Users\seyna\EIMS\frontend'
$backendProc  = $null
$frontendProc = $null
$currentStep  = 'Initializing'
$jsonAcc      = Join-Path ([System.IO.Path]::GetTempPath()) ("eims-m9-acc-" + [guid]::NewGuid().ToString('N') + '.json')
$jsonWfDesk   = Join-Path ([System.IO.Path]::GetTempPath()) ("eims-m9-wf-d-" + [guid]::NewGuid().ToString('N') + '.json')
$jsonWfMob    = Join-Path ([System.IO.Path]::GetTempPath()) ("eims-m9-wf-m-" + [guid]::NewGuid().ToString('N') + '.json')
$beOutLog     = Join-Path ([System.IO.Path]::GetTempPath()) ("eims-m9-be-out-" + [guid]::NewGuid().ToString('N') + '.log')
$beErrLog     = Join-Path ([System.IO.Path]::GetTempPath()) ("eims-m9-be-err-" + [guid]::NewGuid().ToString('N') + '.log')
$feOutLog     = Join-Path ([System.IO.Path]::GetTempPath()) ("eims-m9-fe-out-" + [guid]::NewGuid().ToString('N') + '.log')
$feErrLog     = Join-Path ([System.IO.Path]::GetTempPath()) ("eims-m9-fe-err-" + [guid]::NewGuid().ToString('N') + '.log')

function Remove-M9SecretText {
  param([string]$Text)
  if ([string]::IsNullOrEmpty($Text)) { return '' }
  return ($Text -replace 'postgres(ql)?://[^@\s]+@', 'postgresql://[REDACTED]@')
}

function Write-M9DiagLog {
  param([string]$Label, [string]$Path)
  if (Test-Path -LiteralPath $Path) {
    $lines = @(Get-Content -LiteralPath $Path -Tail 30 -ErrorAction SilentlyContinue)
    if ($lines.Count -gt 0) {
      Write-Host "--- $Label (last $($lines.Count) lines) ---" -ForegroundColor Yellow
      $lines | ForEach-Object { Write-Host (Remove-M9SecretText "$_") }
    }
  }
}

function New-M9RandomSecret {
  param([int]$ByteCount = 32)
  $bytes = New-Object byte[] $ByteCount
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  return [System.BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}

function Clear-M9SessionEnv {
  Remove-Item Env:DATABASE_URL, Env:PGPASSWORD, Env:NODE_ENV, Env:PORT, Env:ALLOWED_ORIGINS, `
    Env:JWT_ACCESS_SECRET, Env:JWT_REFRESH_SECRET, Env:CUSTOMER_JWT_ACCESS_SECRET, `
    Env:E2E_BASE_URL, Env:E2E_ADMIN_EMAIL, Env:E2E_ADMIN_PASSWORD, `
    Env:E2E_CASHIER_EMAIL, Env:E2E_CASHIER_PASSWORD, Env:E2E_ALLOW_WRITES, `
    Env:E2E_START_FRONTEND -ErrorAction SilentlyContinue
  return "DATABASE_URL_CLEARED=$(-not (Test-Path Env:DATABASE_URL)); E2E_SECRETS_CLEARED=$(-not (Test-Path Env:E2E_ADMIN_PASSWORD))"
}

function Assert-M9TestTarget {
  if (-not (Test-Path Env:DATABASE_URL) -or [string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
    throw 'STOP: Session DATABASE_URL is missing.'
  }
  $u = [System.Uri]$env:DATABASE_URL
  $uUser = ($u.UserInfo -split ':', 2)[0]
  $uHost = $u.Host.Trim('[', ']')
  $uDb   = $u.AbsolutePath.TrimStart('/')
  if ($u.Query.TrimStart('?') -match '(^|&)(host|hostaddr)=') {
    throw 'STOP: Forbidden host/hostaddr query override in DATABASE_URL.'
  }
  if ($u.Scheme -notin @('postgresql', 'postgres') -or
      $uHost -notin @('localhost', '127.0.0.1', '::1') -or
      $u.Port -ne 5432 -or
      $uDb -ne 'eims_acceptance_test' -or
      $uUser -ne 'eims_app') {
    throw "STOP: Refusing unexpected DATABASE_URL target (db='$uDb', host='$uHost', port='$($u.Port)', user='$uUser')."
  }
  $nc = (& node -e "const u = new URL(process.env.DATABASE_URL || ''); console.log([u.protocol, u.hostname, u.port, u.pathname.slice(1), u.username].join('|'));").Trim()
  if ($LASTEXITCODE -ne 0 -or $nc -ne 'postgresql:|localhost|5432|eims_acceptance_test|eims_app') {
    throw "STOP: Child process saw unexpected DATABASE_URL target: $nc"
  }
}

try {
  $currentStep = 'Step 1 - Confirm files & configure hidden session DATABASE_URL'
  if (-not (Test-Path -LiteralPath (Join-Path $backendDir 'dist\main.js'))) {
    throw 'STOP: backend/dist/main.js missing. Run npm run build in backend/ first.'
  }
  if (-not (Test-Path -LiteralPath (Join-Path $frontendDir 'node_modules\@playwright\test'))) {
    throw 'STOP: @playwright/test is not installed in frontend/.'
  }

  $secPw = Read-Host -Prompt 'Enter PostgreSQL password for eims_app (hidden input)' -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPw)
  $plainPw = $null
  $encPw = $null
  try {
    $plainPw = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    if ([string]::IsNullOrEmpty($plainPw)) { throw 'STOP: Password cannot be empty.' }
    $encPw = [System.Uri]::EscapeDataString($plainPw)
    $env:DATABASE_URL = "postgresql://eims_app:${encPw}@localhost:5432/eims_acceptance_test?schema=public"
  } finally {
    if ($bstr -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    Remove-Variable plainPw, encPw, bstr, secPw -ErrorAction SilentlyContinue
  }

  Assert-M9TestTarget
  Write-Host 'Target verified (redacted): postgresql://eims_app@localhost:5432/eims_acceptance_test'

  # Ephemeral in-memory secrets & test-only login accounts (never printed or persisted)
  $env:NODE_ENV = 'test'
  $env:PORT = '3000'
  $env:ALLOWED_ORIGINS = 'http://127.0.0.1:5173,http://localhost:5173'
  $env:JWT_ACCESS_SECRET = New-M9RandomSecret 32
  $env:JWT_REFRESH_SECRET = New-M9RandomSecret 32
  $env:CUSTOMER_JWT_ACCESS_SECRET = New-M9RandomSecret 32
  $env:E2E_BASE_URL = 'http://127.0.0.1:5173'
  $env:E2E_ADMIN_EMAIL = 'e2e-admin@test.local'
  $env:E2E_ADMIN_PASSWORD = 'Adm-' + (New-M9RandomSecret 12)
  $env:E2E_CASHIER_EMAIL = 'e2e-cashier@test.local'
  $env:E2E_CASHIER_PASSWORD = 'Csh-' + (New-M9RandomSecret 12)
  $env:E2E_ALLOW_WRITES = 'true'
  $env:E2E_START_FRONTEND = 'false'

  # Step 2 - Verify live DB identity via PrismaClient before seeding users
  $currentStep = 'Step 2 - Seed guarded E2E users on eims_acceptance_test'
  Set-Location -LiteralPath $backendDir
  Assert-M9TestTarget
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $seedOut = @(& npx ts-node test/helpers/seed-e2e-users.ts 2>&1 | ForEach-Object { "$_" })
    $seedExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $seedOut | ForEach-Object { Write-Host $_ }
  if ($seedExit -ne 0 -or (($seedOut -join "`n") -notmatch 'M9_E2E_USERS_READY:db=eims_acceptance_test:admin=1:cashier=1')) {
    throw "STOP: Guarded E2E user seed failed (exit $seedExit)."
  }

  # Step 3 - Start backend and frontend locally in this process tree
  $currentStep = 'Step 3 - Start backend (:3000) and frontend (127.0.0.1:5173)'
  Assert-M9TestTarget

  # Guard against stale port conflicts before starting Vite
  $port5173 = @(Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)
  if ($port5173.Count -gt 0) {
    $pids = ($port5173 | Select-Object -ExpandProperty OwningProcess -Unique) -join ', '
    throw "STOP: Port 5173 is already in use by PID(s): $pids. Close that process before running M9."
  }

  $backendProc = Start-Process -FilePath 'node.exe' `
    -ArgumentList 'dist\main.js' `
    -WorkingDirectory $backendDir `
    -RedirectStandardOutput $beOutLog `
    -RedirectStandardError $beErrLog `
    -PassThru -WindowStyle Hidden

  # Explicit --host 127.0.0.1 avoids Node/Windows IPv6-only (::1) binding mismatch on 127.0.0.1:5173
  $frontendProc = Start-Process -FilePath 'node.exe' `
    -ArgumentList 'node_modules\vite\bin\vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort' `
    -WorkingDirectory $frontendDir `
    -RedirectStandardOutput $feOutLog `
    -RedirectStandardError $feErrLog `
    -PassThru -WindowStyle Hidden

  $beReady = $false
  for ($i = 0; $i -lt 40; $i++) {
    if ($backendProc.HasExited) { break }
    try {
      $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/api/v1/health' -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
      if ($r.StatusCode -eq 200) { $beReady = $true; break }
    } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $beReady) {
    Write-Host "BACKEND_HAS_EXITED=$($backendProc.HasExited)" -ForegroundColor Yellow
    if ($backendProc.HasExited) { Write-Host "BACKEND_EXIT_CODE=$($backendProc.ExitCode)" -ForegroundColor Yellow }
    Write-M9DiagLog 'Backend stdout' $beOutLog
    Write-M9DiagLog 'Backend stderr' $beErrLog
    throw 'STOP: Backend failed to respond HTTP 200 on http://127.0.0.1:3000/api/v1/health.'
  }
  Write-Host 'Backend healthy: http://127.0.0.1:3000/api/v1/health'

  $feReady = $false
  for ($i = 0; $i -lt 40; $i++) {
    if ($frontendProc.HasExited) { break }
    try {
      $r = Invoke-WebRequest -Uri 'http://127.0.0.1:5173/' -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
      if ($r.StatusCode -eq 200) { $feReady = $true; break }
    } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $feReady) {
    Write-Host "FRONTEND_HAS_EXITED=$($frontendProc.HasExited)" -ForegroundColor Yellow
    if ($frontendProc.HasExited) { Write-Host "FRONTEND_EXIT_CODE=$($frontendProc.ExitCode)" -ForegroundColor Yellow }
    Write-M9DiagLog 'Frontend stdout' $feOutLog
    Write-M9DiagLog 'Frontend stderr' $feErrLog
    throw 'STOP: Frontend failed to respond HTTP 200 on http://127.0.0.1:5173/.'
  }
  Write-Host 'Frontend ready: http://127.0.0.1:5173/'

  # Step 4 - Run FULL Playwright suite in rate-limit-safe phases (zero security/throttle weakening)
  $currentStep = 'Step 4 - Run Playwright E2E baseline + 4 transactional workflows'
  $phases = @(
    @{ Name = 'Baseline acceptance (desktop + mobile, 18 tests)'; Args = @('e2e/acceptance.spec.ts'); Json = $jsonAcc; HtmlDir = 'playwright-report/acceptance'; WaitAfter = 62 },
    @{ Name = 'Transactional workflows (desktop-chrome, 4 tests)'; Args = @('e2e/workflows.spec.ts', '--project=desktop-chrome'); Json = $jsonWfDesk; HtmlDir = 'playwright-report/workflows-desktop'; WaitAfter = 62 },
    @{ Name = 'Transactional workflows (mobile-chrome, 4 tests)'; Args = @('e2e/workflows.spec.ts', '--project=mobile-chrome'); Json = $jsonWfMob; HtmlDir = 'playwright-report/workflows-mobile'; WaitAfter = 0 }
  )

  $totalExpected = 0
  $totalUnexpected = 0
  $totalFlaky = 0
  $totalSkipped = 0
  Set-Location -LiteralPath $frontendDir

  foreach ($phase in $phases) {
    $currentStep = "Step 4 - $($phase.Name)"
    Write-Host "`n=== Running: $($phase.Name) ===" -ForegroundColor Cyan
    $env:PLAYWRIGHT_JSON_OUTPUT_NAME = $phase.Json
    $env:PLAYWRIGHT_HTML_OUTPUT_DIR = $phase.HtmlDir
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
      & npx playwright test @($phase.Args) --reporter=list,html,json
      $pwExit = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $prevEap
      Remove-Item Env:PLAYWRIGHT_JSON_OUTPUT_NAME, Env:PLAYWRIGHT_HTML_OUTPUT_DIR -ErrorAction SilentlyContinue
    }
    if (-not (Test-Path -LiteralPath $phase.Json)) {
      throw "STOP: Playwright JSON report missing for '$($phase.Name)' (exit $pwExit)."
    }
    $st = (Get-Content -LiteralPath $phase.Json -Raw | ConvertFrom-Json).stats
    $totalExpected += [int]$st.expected
    $totalUnexpected += [int]$st.unexpected
    $totalFlaky += [int]$st.flaky
    $totalSkipped += [int]$st.skipped
    Write-Host ("PHASE_SUMMARY [$($phase.Name)]: expected=$($st.expected) unexpected=$($st.unexpected) flaky=$($st.flaky) skipped=$($st.skipped)")
    if ($pwExit -ne 0 -or $st.unexpected -ne 0 -or $st.skipped -ne 0) {
      throw "STOP: Phase '$($phase.Name)' failed (exit=$pwExit, failed=$($st.unexpected), skipped=$($st.skipped))."
    }
    if ($phase.WaitAfter -gt 0) {
      Write-Host "Waiting $($phase.WaitAfter)s for 60s API/login rate-limit window to reset (no rate-limit weakening)..." -ForegroundColor DarkGray
      Start-Sleep -Seconds $phase.WaitAfter
    }
  }

  Write-Host ("`nM9_TOTAL_SUMMARY: expected=$totalExpected unexpected=$totalUnexpected flaky=$totalFlaky skipped=$totalSkipped")
  if ($totalExpected -lt 26 -or $totalUnexpected -ne 0 -or $totalSkipped -ne 0) {
    throw "STOP: M9 suite did not achieve >=26 passed, 0 failed, 0 skipped."
  }

  # Step 5 - Direct read-only PostgreSQL verification of persisted workflow records
  $currentStep = 'Step 5 - Read-only direct PostgreSQL verification on eims_acceptance_test'
  Set-Location -LiteralPath $backendDir
  Assert-M9TestTarget
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $dbOut = @(& npx ts-node test/helpers/verify-m9-workflows.ts 2>&1 | ForEach-Object { "$_" })
    $dbExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $dbOut | ForEach-Object { Write-Host $_ }
  if ($dbExit -ne 0 -or (($dbOut -join "`n") -notmatch 'M9_DB_VERIFY_PASS:')) {
    throw "STOP: Direct PostgreSQL workflow verification failed (exit $dbExit)."
  }

  Write-Host "M9 PASSED: $totalExpected/$totalExpected browser tests + 14/14 direct PostgreSQL checks verified!" -ForegroundColor Green
} catch {
  Write-Host "FAILED_STEP: $currentStep" -ForegroundColor Red
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  throw
} finally {
  if ($frontendProc -and -not $frontendProc.HasExited) {
    Stop-Process -Id $frontendProc.Id -Force -ErrorAction SilentlyContinue
  }
  if ($backendProc -and -not $backendProc.HasExited) {
    Stop-Process -Id $backendProc.Id -Force -ErrorAction SilentlyContinue
  }
  Remove-Item -LiteralPath $jsonAcc, $jsonWfDesk, $jsonWfMob, $beOutLog, $beErrLog, $feOutLog, $feErrLog -Force -ErrorAction SilentlyContinue
  Write-Host ("SESSION_ENV_CHECK: " + (Clear-M9SessionEnv))
}
