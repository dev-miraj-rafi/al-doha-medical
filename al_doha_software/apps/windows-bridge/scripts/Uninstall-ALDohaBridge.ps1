#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Cleanly uninstalls the AL Doha Windows Bridge Service and Tray startup entry.
#>
param(
  [string]$InstallDir = "C:\Program Files\AL Doha Bridge",
  [switch]$RemoveData
)

$ErrorActionPreference = "Stop"
$ServiceName = "AL Doha Bridge"

Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
Get-Process -Name "ALDoha.Bridge.Tray","ALDoha.Bridge.Service" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

if (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue) {
  sc.exe delete $ServiceName | Out-Null
}

Remove-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run" -Name "ALDohaBridgeTray" -ErrorAction SilentlyContinue
$shortcutPath = Join-Path ([Environment]::GetFolderPath("CommonDesktopDirectory")) "AL Doha Bridge Setup.lnk"
if (Test-Path $shortcutPath) { Remove-Item $shortcutPath -Force -ErrorAction SilentlyContinue }

if (Test-Path $InstallDir) {
  Remove-Item -Path $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
}

if ($RemoveData -and (Test-Path "C:\ProgramData\ALDoha\Bridge")) {
  Remove-Item -Path "C:\ProgramData\ALDoha\Bridge" -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "AL Doha Bridge uninstalled cleanly." -ForegroundColor Green
