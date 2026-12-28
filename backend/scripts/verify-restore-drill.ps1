<#
.SYNOPSIS
  Verifies a PostgreSQL custom-format backup by restoring into a disposable *_test database
  and comparing public-schema table identities and per-table row counts against a source database.
.DESCRIPTION
  Safety guarantees:
  - Refuses to restore into eims_dev, eims_prod, postgres, or any non-*_test database.
  - Only allows loopback hosts for the disposable restore target.
  - Does not drop or create databases automatically.
  - Never prints passwords or full connection strings.
  - Runs all table-listing and row-count queries inside BEGIN TRANSACTION READ ONLY.
  - Requires -SourceDb for full verification, or explicit -AllowRestoreOnly for a partial check
    that is clearly reported as NOT fully verified.
  - Note: When comparing against a live, actively written source database, run against a
    quiet maintenance window or read replica to avoid concurrent-write row-count drift.
  - If forcibly terminated (e.g., Task Manager kill), manually run:
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$DumpFile,
  [Parameter(Mandatory = $true)]
  [string]$TargetTestDb,
  [string]$SourceDb = '',
  [string]$SourceHost = '',
  [int]$SourcePort = 0,
  [string]$SourceUser = '',
  [switch]$AllowRestoreOnly,
  [string]$ExpectedSha256 = '',
  [string]$DbHost = 'localhost',
  [int]$DbPort = 5432,
  [string]$DbUser = 'eims_app',
  [string]$PgBinDir = 'C:\Program Files\PostgreSQL\18\bin'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Clear-SensitiveBstr {
  param([IntPtr]$Ptr)
  if ($Ptr -ne [IntPtr]::Zero) {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($Ptr)
  }
}

function Read-HiddenPassword {
  param([string]$PromptText)
  $sec = Read-Host -Prompt $PromptText -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  $plain = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  if ([string]::IsNullOrEmpty($plain)) {
    Clear-SensitiveBstr -Ptr $bstr
    throw 'STOP: Password cannot be empty.'
  }
  return @{ Bstr = $bstr; Plain = $plain }
}

function Get-PublicTableRowCounts {
  param(
    [string]$PsqlPath,
    [string]$HostName,
    [int]$Port,
    [string]$UserName,
    [string]$DatabaseName
  )

  $listSql = @"
BEGIN TRANSACTION READ ONLY;
SELECT schemaname || '.' || tablename || chr(9) || format('%I.%I', schemaname, tablename)
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY schemaname, tablename;
ROLLBACK;
"@

  $rawList = @($listSql | & $PsqlPath -h $HostName -p $Port -U $UserName -d $DatabaseName -X -q -v ON_ERROR_STOP=1 -A -t)
  if ($LASTEXITCODE -ne 0) {
    throw "STOP: Failed to list public tables in database '$DatabaseName' (exit $LASTEXITCODE)."
  }

  $tables = @()
  foreach ($line in $rawList) {
    $trimmed = "$line".Trim()
    if (-not $trimmed) { continue }
    $parts = $trimmed -split "`t", 2
    if ($parts.Count -ne 2 -or -not $parts[0] -or -not $parts[1]) {
      throw "STOP: Unexpected table metadata format returned from '$DatabaseName'."
    }
    $tables += [PSCustomObject]@{
      Label = $parts[0]
      Ident = $parts[1]
    }
  }

  $counts = [ordered]@{}
  if ($tables.Count -eq 0) {
    return $counts
  }

  $sqlLines = @('BEGIN TRANSACTION READ ONLY;')
  foreach ($tbl in $tables) {
    $escapedLabel = $tbl.Label.Replace("'", "''")
    $sqlLines += "SELECT '$escapedLabel' || chr(9) || count(*)::text FROM $($tbl.Ident);"
  }
  $sqlLines += 'ROLLBACK;'
  $countSql = $sqlLines -join "`n"

  $rawCounts = @($countSql | & $PsqlPath -h $HostName -p $Port -U $UserName -d $DatabaseName -X -q -v ON_ERROR_STOP=1 -A -t)
  if ($LASTEXITCODE -ne 0) {
    throw "STOP: Failed to query per-table row counts in database '$DatabaseName' (exit $LASTEXITCODE)."
  }

  foreach ($line in $rawCounts) {
    $trimmed = "$line".Trim()
    if (-not $trimmed) { continue }
    $parts = $trimmed -split "`t", 2
    if ($parts.Count -ne 2) {
      throw "STOP: Unexpected row-count format returned from '$DatabaseName'."
    }
    [int64]$rowVal = 0
    if (-not [int64]::TryParse($parts[1], [ref]$rowVal)) {
      throw "STOP: Non-numeric row count returned for table '$($parts[0])' in '$DatabaseName'."
    }
    $counts[$parts[0]] = $rowVal
  }

  if ($counts.Count -ne $tables.Count) {
    throw "STOP: Expected $($tables.Count) row-count results from '$DatabaseName', got $($counts.Count)."
  }

  return $counts
}

function Compare-PublicTableRowCounts {
  param(
    [System.Collections.IDictionary]$SourceCounts,
    [System.Collections.IDictionary]$RestoredCounts
  )

  $missing = @()
  $extra = @()
  $mismatched = @()
  [int64]$sourceTotalRows = 0
  [int64]$restoredTotalRows = 0

  foreach ($key in $SourceCounts.Keys) {
    [int64]$sVal = $SourceCounts[$key]
    $sourceTotalRows += $sVal
    if (-not $RestoredCounts.Contains($key)) {
      $missing += $key
    } else {
      [int64]$rVal = $RestoredCounts[$key]
      if ($sVal -ne $rVal) {
        $mismatched += [PSCustomObject]@{
          Table = $key
          SourceRows = $sVal
          RestoredRows = $rVal
        }
      }
    }
  }

  foreach ($key in $RestoredCounts.Keys) {
    $restoredTotalRows += [int64]$RestoredCounts[$key]
    if (-not $SourceCounts.Contains($key)) {
      $extra += $key
    }
  }

  return [PSCustomObject]@{
    SourceTableCount = $SourceCounts.Count
    RestoredTableCount = $RestoredCounts.Count
    SourceTotalRows = $sourceTotalRows
    RestoredTotalRows = $restoredTotalRows
    MissingTables = @($missing)
    ExtraTables = @($extra)
    MismatchedTables = @($mismatched)
  }
}

$targetPw = $null
$sourcePw = $null
$exitCode = 0

try {
  if ($DbHost -notin @('localhost', '127.0.0.1', '::1')) {
    throw "STOP: Restore drill only permits loopback target hosts (got '$DbHost')."
  }

  $forbidden = @('eims_dev', 'eims_prod', 'eims', 'postgres', 'template0', 'template1', 'dev', 'prod', 'development', 'production')
  $targetLower = $TargetTestDb.ToLowerInvariant()
  if ($targetLower -in $forbidden -or -not $targetLower.EndsWith('_test') -or $targetLower -eq '_test') {
    throw "STOP: TargetTestDb '$TargetTestDb' must be a disposable local database ending in '_test'."
  }

  $hasSource = -not [string]::IsNullOrWhiteSpace($SourceDb)
  if (-not $hasSource -and -not $AllowRestoreOnly) {
    throw 'STOP: Full restore verification requires -SourceDb to compare table identities and row counts. Pass -AllowRestoreOnly only for an explicit partial restore-only check.'
  }

  $effectiveSourceHost = if ([string]::IsNullOrWhiteSpace($SourceHost)) { $DbHost } else { $SourceHost }
  $effectiveSourcePort = if ($SourcePort -le 0) { $DbPort } else { $SourcePort }
  $effectiveSourceUser = if ([string]::IsNullOrWhiteSpace($SourceUser)) { $DbUser } else { $SourceUser }

  if ($hasSource -and $effectiveSourceHost -eq $DbHost -and $effectiveSourcePort -eq $DbPort -and $SourceDb -eq $TargetTestDb) {
    throw "STOP: SourceDb and TargetTestDb must be different databases (both resolved to '$TargetTestDb')."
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

  $targetPw = Read-HiddenPassword -PromptText "Enter PostgreSQL password for target user '$DbUser' on '$DbHost' (hidden input)"
  $sameCredentials = $hasSource -and ($effectiveSourceHost -eq $DbHost) -and ($effectiveSourcePort -eq $DbPort) -and ($effectiveSourceUser -eq $DbUser)
  if ($hasSource -and -not $sameCredentials) {
    $sourcePw = Read-HiddenPassword -PromptText "Enter PostgreSQL password for source user '$effectiveSourceUser' on '$effectiveSourceHost' (hidden input)"
  }

  # 1. Verify target database identity and confirm empty public schema before restoring.
  $env:PGPASSWORD = $targetPw.Plain
  $dbId = (& $psql -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb -X -v ON_ERROR_STOP=1 -A -t -c 'SELECT current_database();' | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $dbId -ne $TargetTestDb) {
    throw "STOP: Could not verify disposable target database '$TargetTestDb' (got '$dbId')."
  }

  $existingTables = [int]((& $psql -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb -X -v ON_ERROR_STOP=1 -A -t -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public';" | Out-String).Trim())
  if ($LASTEXITCODE -ne 0 -or $existingTables -ne 0) {
    throw "STOP: Disposable restore target '$TargetTestDb' must have 0 public tables (found $existingTables)."
  }

  # 2. Restore backup into the empty disposable *_test database.
  & $pgRestore -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb --no-owner --single-transaction --exit-on-error $DumpFile
  if ($LASTEXITCODE -ne 0) {
    throw "STOP: pg_restore failed with exit code $LASTEXITCODE."
  }

  # 3. Collect per-table row counts from the restored database (read-only transaction).
  $restoredCounts = Get-PublicTableRowCounts -PsqlPath $psql -HostName $DbHost -Port $DbPort -UserName $DbUser -DatabaseName $TargetTestDb
  if ($restoredCounts.Count -eq 0) {
    throw "STOP: Restored database '$TargetTestDb' contains 0 public tables."
  }

  if (-not $hasSource) {
    [int64]$partialRows = 0
    foreach ($k in $restoredCounts.Keys) { $partialRows += [int64]$restoredCounts[$k] }
    Write-Host "RESTORE_DRILL_PARTIAL: db=$TargetTestDb tables=$($restoredCounts.Count) total_rows=$partialRows sha256=$actualHash" -ForegroundColor Yellow
    Write-Host 'WARNING: Source database comparison was skipped (-AllowRestoreOnly). This is NOT a complete restore verification.' -ForegroundColor Yellow
    $exitCode = 0
  } else {
    # 4. Collect per-table row counts from the source database (read-only transaction).
    if (-not $sameCredentials) {
      $env:PGPASSWORD = $sourcePw.Plain
    }
    $sourceDbId = (& $psql -h $effectiveSourceHost -p $effectiveSourcePort -U $effectiveSourceUser -d $SourceDb -X -v ON_ERROR_STOP=1 -A -t -c 'SELECT current_database();' | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $sourceDbId -ne $SourceDb) {
      throw "STOP: Could not verify source database '$SourceDb' (got '$sourceDbId')."
    }

    $sourceCounts = Get-PublicTableRowCounts -PsqlPath $psql -HostName $effectiveSourceHost -Port $effectiveSourcePort -UserName $effectiveSourceUser -DatabaseName $SourceDb

    # 5. Compare table identities and exact row counts.
    $diff = Compare-PublicTableRowCounts -SourceCounts $sourceCounts -RestoredCounts $restoredCounts
    Write-Host "COMPARE_SUMMARY: source_tables=$($diff.SourceTableCount) restored_tables=$($diff.RestoredTableCount) source_total_rows=$($diff.SourceTotalRows) restored_total_rows=$($diff.RestoredTotalRows) missing=$($diff.MissingTables.Count) extra=$($diff.ExtraTables.Count) mismatched=$($diff.MismatchedTables.Count)"

    if ($diff.MissingTables.Count -gt 0) {
      Write-Host "MISSING_TABLES ($($diff.MissingTables.Count)):" -ForegroundColor Red
      foreach ($t in $diff.MissingTables) { Write-Host "  - $t" -ForegroundColor Red }
    }
    if ($diff.ExtraTables.Count -gt 0) {
      Write-Host "UNEXPECTED_TABLES ($($diff.ExtraTables.Count)):" -ForegroundColor Red
      foreach ($t in $diff.ExtraTables) { Write-Host "  - $t" -ForegroundColor Red }
    }
    if ($diff.MismatchedTables.Count -gt 0) {
      Write-Host "MISMATCHED_ROW_COUNTS ($($diff.MismatchedTables.Count)):" -ForegroundColor Red
      foreach ($m in $diff.MismatchedTables) {
        Write-Host "  - $($m.Table): source=$($m.SourceRows) restored=$($m.RestoredRows)" -ForegroundColor Red
      }
    }

    if ($diff.MissingTables.Count -gt 0 -or $diff.ExtraTables.Count -gt 0 -or $diff.MismatchedTables.Count -gt 0) {
      throw 'STOP: Restore verification FAILED due to table identity or row-count discrepancies.'
    }

    Write-Host "RESTORE_DRILL_VERIFIED: source=$SourceDb restored=$TargetTestDb tables=$($diff.RestoredTableCount) total_rows=$($diff.RestoredTotalRows) sha256=$actualHash" -ForegroundColor Green
    $exitCode = 0
  }
} catch {
  Write-Host $_.Exception.Message -ForegroundColor Red
  $exitCode = 1
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  if ($null -ne $targetPw) { Clear-SensitiveBstr -Ptr $targetPw.Bstr }
  if ($null -ne $sourcePw) { Clear-SensitiveBstr -Ptr $sourcePw.Bstr }
  Remove-Variable targetPw, sourcePw -ErrorAction SilentlyContinue
  Write-Host "PGPASSWORD_CLEARED=$(-not (Test-Path Env:PGPASSWORD))"
}

exit $exitCode
