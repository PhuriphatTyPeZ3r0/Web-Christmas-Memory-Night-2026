<#
.SYNOPSIS
  Allow the TV (and other devices on the same LAN) to reach the local backend (8080) and Next.js dev server (3000).
  Run as Administrator. Creates two inbound firewall rules restricted to the local subnet.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\allow-tv-firewall.ps1
#>
$ErrorActionPreference = 'Stop'

$id = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($id)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'This script must run as Administrator (right-click PowerShell > Run as administrator).'
}

$rules = @(
  @{ Name = 'Christmas Memory Night - Backend 8080 (LAN)'; Port = 8080 },
  @{ Name = 'Christmas Memory Night - Web Dev 3000 (LAN)'; Port = 3000 }
)

foreach ($r in $rules) {
  $existing = Get-NetFirewallRule -DisplayName $r.Name -ErrorAction SilentlyContinue
  if ($existing) {
    Write-Host "[skip] rule exists: $($r.Name)" -ForegroundColor Yellow
    continue
  }
  New-NetFirewallRule -DisplayName $r.Name `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort $r.Port `
    -RemoteAddress LocalSubnet -Profile Any | Out-Null
  Write-Host "[added] rule: $($r.Name) (TCP $($r.Port), LocalSubnet)" -ForegroundColor Green
}
