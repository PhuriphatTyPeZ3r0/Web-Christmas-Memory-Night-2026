<#
.SYNOPSIS
  Fast local NTFS runner for Web-Christmas-Memory-Night-2026 stored on Google Drive (H:\My Drive).
.DESCRIPTION
  Syncs source files from this Google Drive folder to %LOCALAPPDATA%\dev-node-modules\Web-Christmas-Memory-Night-2026,
  installs npm dependencies once on fast local NTFS, and starts the Next.js dev server at http://localhost:3000.
#>
param(
  [ValidateSet('dev', 'build', 'start', 'test', 'typecheck', 'sync-only')]
  [string]$Mode = 'dev',
  [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeDir = Join-Path $env:LOCALAPPDATA 'dev-node-modules\Web-Christmas-Memory-Night-2026'

New-Item -ItemType Directory -Path $RuntimeDir -Force | Out-Null

# Fast mirror of source files only (excludes node_modules and .next)
robocopy $SourceDir $RuntimeDir /MIR /XD node_modules .next .git /XF *.tsbuildinfo /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -gt 7) {
  throw "Robocopy failed with exit code $LASTEXITCODE"
}

Set-Location $RuntimeDir

if (-not (Test-Path (Join-Path $RuntimeDir 'node_modules\next'))) {
  Write-Host '[1/2] Installing dependencies on local NTFS...' -ForegroundColor Yellow
  npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

switch ($Mode) {
  'sync-only' {
    Write-Host "Synced source to $RuntimeDir" -ForegroundColor Green
  }
  'test' {
    npm test
    exit $LASTEXITCODE
  }
  'typecheck' {
    npm run typecheck
    exit $LASTEXITCODE
  }
  'build' {
    npm run build
    exit $LASTEXITCODE
  }
  'start' {
    Write-Host "Starting production server on http://localhost:$Port ..." -ForegroundColor Green
    npx next start --port $Port
    exit $LASTEXITCODE
  }
  default {
    Write-Host "Starting dev server on http://localhost:$Port ..." -ForegroundColor Green
    npx next dev --port $Port
    exit $LASTEXITCODE
  }
}
