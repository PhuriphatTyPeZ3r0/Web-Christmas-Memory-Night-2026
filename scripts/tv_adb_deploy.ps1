<#
.SYNOPSIS
  Wireless ADB runner for TCL 40S5K_N (Android TV, 1 GB RAM, Mali-G31).
.EXAMPLE
  .\tv_adb_deploy.ps1 -TvIp 192.168.1.50:5555 -ServerUrl "http://192.168.1.10:8080/tv-stage/?room=XMAS26" -Mode all
#>
param(
  [Parameter(Mandatory = $true)][string]$TvIp,
  [string]$ServerUrl = "http://localhost:8080/tv-stage/?room=XMAS26",
  [string]$ApkPath = "",
  [ValidateSet('connect', 'install', 'launch', 'profile', 'logcat', 'all')]
  [string]$Mode = 'all',
  [string]$KioskPackage = "th.xmas.memory.tvkiosk"
)

$ErrorActionPreference = 'Stop'
$adb = (Get-Command adb -ErrorAction SilentlyContinue)
if (-not $adb) { throw "adb not found in PATH. Install Android platform-tools first." }

function Invoke-Adb {
  param([string[]]$AdbArgs)
  & adb -s $TvIp @AdbArgs
}

function Connect-Tv {
  Write-Host "[connect] $TvIp" -ForegroundColor Cyan
  & adb connect $TvIp | Write-Host
  $state = (& adb -s $TvIp get-state 2>&1) -join ''
  if ($state -notmatch 'device') {
    throw "TV not authorised/reachable (state: $state). Enable Developer options > Wireless debugging and accept the RSA prompt on the TV."
  }
  Write-Host "[connect] device ready" -ForegroundColor Green
}

function Install-Kiosk {
  if (-not $ApkPath) { Write-Host "[install] skipped (no -ApkPath)" -ForegroundColor Yellow; return }
  if (-not (Test-Path $ApkPath)) { throw "APK not found: $ApkPath" }
  Write-Host "[install] $ApkPath" -ForegroundColor Cyan
  Invoke-Adb @('install', '-r', $ApkPath) | Write-Host
}

function Start-Stage {
  $pkgInstalled = (Invoke-Adb @('shell', 'pm', 'list', 'packages', $KioskPackage)) -join ''
  if ($pkgInstalled -match $KioskPackage) {
    Write-Host "[launch] Kiosk app" -ForegroundColor Cyan
    Invoke-Adb @('shell', 'am', 'start', '-n', "$KioskPackage/.MainActivity", '--es', 'url', $ServerUrl) | Write-Host
  } else {
    Write-Host "[launch] Kiosk not installed; opening URL in system browser: $ServerUrl" -ForegroundColor Yellow
    Invoke-Adb @('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', "`"$ServerUrl`"") | Write-Host
  }
}

function Get-Profile {
  Write-Host "[profile] meminfo (TV total + top processes)" -ForegroundColor Cyan
  $mem = Invoke-Adb @('shell', 'dumpsys', 'meminfo')
  $memPattern = 'Total RAM|Free RAM|Used RAM|Lost RAM|chrom|webview|' + [regex]::Escape($KioskPackage)
  $mem | Select-String -Pattern $memPattern | Select-Object -First 20 | ForEach-Object { $_.Line } | Write-Host
  Write-Host "[profile] gfxinfo frame timing" -ForegroundColor Cyan
  $gfxTarget = if ($KioskPackage) { $KioskPackage } else { 'com.android.chrome' }
  Invoke-Adb @('shell', 'dumpsys', 'gfxinfo', $gfxTarget) | Select-String -Pattern 'Total frames|Janky|50th|90th|95th|99th' | ForEach-Object { $_.Line } | Write-Host
  Write-Host "[profile] LMK check: any 'lowmemorykiller' kills in last log buffer" -ForegroundColor Cyan
  $kills = Invoke-Adb @('logcat', '-d', '-s', 'lowmemorykiller:*', 'lmkd:*') | Select-Object -Last 10
  if ($kills) { $kills | Write-Host -ForegroundColor Red } else { Write-Host "no LMK kills recorded" -ForegroundColor Green }
}

function Watch-Log {
  Write-Host "[logcat] Ctrl+C to stop" -ForegroundColor Cyan
  Invoke-Adb @('logcat', '-v', 'time', 'chromium:I', 'cr_*:I', 'lowmemorykiller:*', 'lmkd:*', 'AndroidRuntime:E', '*:S')
}

switch ($Mode) {
  'connect' { Connect-Tv }
  'install' { Connect-Tv; Install-Kiosk }
  'launch'  { Connect-Tv; Start-Stage }
  'profile' { Connect-Tv; Get-Profile }
  'logcat'  { Connect-Tv; Watch-Log }
  'all'     { Connect-Tv; Install-Kiosk; Start-Stage; Start-Sleep -Seconds 20; Get-Profile }
}
