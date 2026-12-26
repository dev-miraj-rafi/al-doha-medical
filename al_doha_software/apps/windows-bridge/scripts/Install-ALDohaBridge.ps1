#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Installs AL Doha Windows Bridge as an always-on Windows Service + System Tray companion.
.DESCRIPTION
  1. Copies ALDoha.Bridge.Service.exe and ALDoha.Bridge.Tray.exe to C:\Program Files\AL Doha Bridge\
  2. Registers Windows Service "AL Doha Bridge" (Delayed Automatic start + automatic crash recovery)
  3. Registers ALDoha.Bridge.Tray.exe to launch on Windows startup
  4. Launches the Tray app (which opens the First-Run 3-Path Setup Wizard automatically if unconfigured)
#>
param(
  [string]$InstallDir = "C:\Program Files\AL Doha Bridge",
  [string]$SourceDir = ""
)

$ErrorActionPreference = "Stop"
$ServiceName = "AL Doha Bridge"

if ([string]::IsNullOrWhiteSpace($SourceDir)) {
  $repoBridgeRoot = Split-Path -Parent $PSScriptRoot
  $svcRelease = Join-Path $repoBridgeRoot "src\ALDoha.Bridge.Service\bin\Release\net8.0-windows\win-x64"
  $trayRelease = Join-Path $repoBridgeRoot "src\ALDoha.Bridge.Tray\bin\Release\net8.0-windows\win-x64"
  if (!(Test-Path (Join-Path $svcRelease "ALDoha.Bridge.Service.exe"))) {
    Write-Host "Building AL Doha Bridge (Release x64)..." -ForegroundColor Cyan
    dotnet build (Join-Path $repoBridgeRoot "ALDoha.Bridge.sln") -c Release
    if ($LASTEXITCODE -ne 0) { throw "dotnet build failed." }
  }
} else {
  $svcRelease = $SourceDir
  $trayRelease = $SourceDir
}

Write-Host "Stopping any existing AL Doha Bridge processes..." -ForegroundColor Yellow
Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
Get-Process -Name "ALDoha.Bridge.Tray","ALDoha.Bridge.Service" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 600

New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
Copy-Item -Path (Join-Path $svcRelease "*") -Destination $InstallDir -Recurse -Force
if ($trayRelease -ne $svcRelease -and (Test-Path $trayRelease)) {
  Copy-Item -Path (Join-Path $trayRelease "*") -Destination $InstallDir -Recurse -Force
}

$svcExe = Join-Path $InstallDir "ALDoha.Bridge.Service.exe"
$trayExe = Join-Path $InstallDir "ALDoha.Bridge.Tray.exe"

if (!(Test-Path $svcExe)) { throw "Missing $svcExe after copy." }

$existingSvc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($existingSvc) {
  sc.exe config $ServiceName binPath= "`"$svcExe`"" start= delayed-auto DisplayName= "AL Doha Medical Bridge Service" | Out-Null
} else {
  sc.exe create $ServiceName binPath= "`"$svcExe`"" start= delayed-auto DisplayName= "AL Doha Medical Bridge Service" | Out-Null
}

# Automatic recovery: restart after 5s, 15s, 60s on unexpected failure
sc.exe failure $ServiceName reset= 86400 actions= restart/5000/restart/15000/restart/60000 | Out-Null
sc.exe description $ServiceName "AL Doha Medical Center local SLK20R fingerprint & watched folder sync service." | Out-Null

Start-Service -Name $ServiceName

# Register Tray Companion on Windows Startup
$runKey = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run"
Set-ItemProperty -Path $runKey -Name "ALDohaBridgeTray" -Value "`"$trayExe`""

# Create Desktop shortcut so Admin can reopen Pairing & Folder Setup anytime
try {
  $wsh = New-Object -ComObject WScript.Shell
  $publicDesktop = [Environment]::GetFolderPath("CommonDesktopDirectory")
  $shortcut = $wsh.CreateShortcut((Join-Path $publicDesktop "AL Doha Bridge Setup.lnk"))
  $shortcut.TargetPath = $trayExe
  $shortcut.Arguments = "--setup"
  $shortcut.WorkingDirectory = $InstallDir
  $shortcut.Description = "Configure AL Doha Bridge Pairing Code and Watched Folders"
  $shortcut.Save()
} catch {
  # non-fatal if desktop shortcut creation is restricted
}

# Launch Tray now with --setup and explicit WorkingDirectory so Downloads/extract folder is never locked
if (Test-Path $trayExe) {
  Start-Process -FilePath $trayExe -WorkingDirectory $InstallDir -ArgumentList "--setup"
}

Write-Host ""
Write-Host "AL Doha Bridge installed and running in background!" -ForegroundColor Green
Write-Host "  Service : $ServiceName (Automatic Delayed + Crash Recovery)"
Write-Host "  Path    : $InstallDir"
Write-Host "  Tray    : Registered on Windows Startup (Quick Setup window opened)"
