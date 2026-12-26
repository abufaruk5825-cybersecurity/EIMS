<#
.SYNOPSIS
  Creates a verified custom-format PostgreSQL backup + SHA-256 manifest.
.DESCRIPTION
  Does not read .env, does not hardcode or log credentials, and does not modify
  the source database. Uses hidden password input and clears PGPASSWORD in finally.
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$DatabaseName,
  [string]$DbHost = 'localhost',
  [int]$DbPort = 5432,
  [string]$DbUser = 'eims_app',
  [string]$OutputDir = 'C:\Users\seyna\EIMS\backups',
  [string]$PgBinDir = 'C:\Program Files\PostgreSQL\18\bin'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$pgDump = Join-Path $PgBinDir 'pg_dump.exe'
$pgRestore = Join-Path $PgBinDir 'pg_restore.exe'
if (-not (Test-Path -LiteralPath $pgDump)) { throw "STOP: pg_dump.exe not found at $pgDump" }
if (-not (Test-Path -LiteralPath $pgRestore)) { throw "STOP: pg_restore.exe not found at $pgRestore" }

if (-not (Test-Path -LiteralPath $OutputDir)) {
  New-Item -ItemType Directory -Path $OutputDir | Out-Null
}

$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$dumpFile = Join-Path $OutputDir ("${DatabaseName}_${stamp}.dump")
$manifestFile = "${dumpFile}.sha256"

$secPw = Read-Host -Prompt "Enter PostgreSQL password for $DbUser (hidden input)" -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPw)
$plainPw = $null
try {
  $plainPw = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  if ([string]::IsNullOrEmpty($plainPw)) { throw 'STOP: Password cannot be empty.' }
  $env:PGPASSWORD = $plainPw

  & $pgDump -h $DbHost -p $DbPort -U $DbUser -d $DatabaseName -Fc -Z 6 --no-owner -f $dumpFile
  if ($LASTEXITCODE -ne 0) { throw "STOP: pg_dump failed with exit code $LASTEXITCODE" }

  $listLines = @(& $pgRestore --list $dumpFile)
  if ($LASTEXITCODE -ne 0 -or $listLines.Count -eq 0) {
    throw "STOP: pg_restore --list verification failed (exit $LASTEXITCODE)"
  }

  $hash = (Get-FileHash -LiteralPath $dumpFile -Algorithm SHA256).Hash
  $sizeBytes = (Get-Item -LiteralPath $dumpFile).Length
  "$hash  $([System.IO.Path]::GetFileName($dumpFile))" | Set-Content -LiteralPath $manifestFile -Encoding ASCII

  Write-Host "BACKUP_OK: $dumpFile" -ForegroundColor Green
  Write-Host "SIZE_BYTES: $sizeBytes"
  Write-Host "TOC_ENTRIES: $($listLines.Count)"
  Write-Host "SHA256: $hash"
  Write-Host "MANIFEST: $manifestFile"
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  if ($bstr -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
  Remove-Variable plainPw, bstr, secPw -ErrorAction SilentlyContinue
  Write-Host "PGPASSWORD_CLEARED=$(-not (Test-Path Env:PGPASSWORD))"
}
