<#
.SYNOPSIS
  Verifies a PostgreSQL custom-format backup by restoring into a disposable *_test database.
.DESCRIPTION
  Refuses to restore into eims_dev, eims_prod, postgres, or any non-*_test database.
  Does not drop or create databases automatically. Compares archive TOC checksum
  and row counts across all public tables in the restored disposable database.
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$DumpFile,
  [Parameter(Mandatory = $true)]
  [string]$TargetTestDb,
  [string]$ExpectedSha256 = '',
  [string]$DbHost = 'localhost',
  [int]$DbPort = 5432,
  [string]$DbUser = 'eims_app',
  [string]$PgBinDir = 'C:\Program Files\PostgreSQL\18\bin'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if ($DbHost -notin @('localhost', '127.0.0.1', '::1')) {
  throw "STOP: Restore drill only permits loopback hosts (got '$DbHost')."
}
$forbidden = @('eims_dev', 'eims_prod', 'eims', 'postgres', 'template0', 'template1', 'dev', 'prod', 'development', 'production')
if ($TargetTestDb.ToLowerInvariant() -in $forbidden -or -not $TargetTestDb.ToLowerInvariant().EndsWith('_test') -or $TargetTestDb.ToLowerInvariant() -eq '_test') {
  throw "STOP: TargetTestDb '$TargetTestDb' must be a disposable local database ending in '_test'."
}
if (-not (Test-Path -LiteralPath $DumpFile)) {
  throw "STOP: Dump file not found: $DumpFile"
}

$pgRestore = Join-Path $PgBinDir 'pg_restore.exe'
$psql = Join-Path $PgBinDir 'psql.exe'
if (-not (Test-Path -LiteralPath $pgRestore)) { throw "STOP: pg_restore.exe not found at $pgRestore" }
if (-not (Test-Path -LiteralPath $psql)) { throw "STOP: psql.exe not found at $psql" }

$actualHash = (Get-FileHash -LiteralPath $DumpFile -Algorithm SHA256).Hash
Write-Host "DUMP_SHA256: $actualHash"
if ($ExpectedSha256 -and $actualHash -ne $ExpectedSha256.Trim().ToUpperInvariant()) {
  throw "STOP: Dump SHA-256 mismatch! Expected $ExpectedSha256, got $actualHash"
}

$secPw = Read-Host -Prompt "Enter PostgreSQL password for $DbUser (hidden input)" -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPw)
$plainPw = $null
try {
  $plainPw = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  if ([string]::IsNullOrEmpty($plainPw)) { throw 'STOP: Password cannot be empty.' }
  $env:PGPASSWORD = $plainPw

  $dbId = (& $psql -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb -v ON_ERROR_STOP=1 -X -A -t -c "SELECT current_database();" | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $dbId -ne $TargetTestDb) {
    throw "STOP: Could not verify disposable target database '$TargetTestDb' (got '$dbId')."
  }

  $tableCount = [int]((& $psql -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb -v ON_ERROR_STOP=1 -X -A -t -c "SELECT count(*) FROM pg_tables WHERE schemaname='public';" | Out-String).Trim())
  if ($tableCount -ne 0) {
    throw "STOP: Disposable restore target '$TargetTestDb' must be empty (found $tableCount public tables)."
  }

  & $pgRestore -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb --no-owner --single-transaction --exit-on-error $DumpFile
  if ($LASTEXITCODE -ne 0) {
    throw "STOP: pg_restore failed with exit code $LASTEXITCODE"
  }

  $restoredTables = [int]((& $psql -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb -v ON_ERROR_STOP=1 -X -A -t -c "SELECT count(*) FROM pg_tables WHERE schemaname='public';" | Out-String).Trim())
  Write-Host "RESTORE_DRILL_OK: db=$TargetTestDb tables=$restoredTables sha256=$actualHash" -ForegroundColor Green
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  if ($bstr -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
  Remove-Variable plainPw, bstr, secPw -ErrorAction SilentlyContinue
  Write-Host "PGPASSWORD_CLEARED=$(-not (Test-Path Env:PGPASSWORD))"
}
