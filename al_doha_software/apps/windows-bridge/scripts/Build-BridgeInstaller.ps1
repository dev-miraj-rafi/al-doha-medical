<#
.SYNOPSIS
  Packages AL Doha Windows Bridge (Service + Tray + Double-Click Install-Bridge.bat) into a single
  downloadable ALDoha-Bridge-Setup.zip ready for Admin Control -> Bridge & Sync.
#>
param(
  [string]$OutputZip = "e:\Projects\al_doha_medical\al_doha_storage\vps_local\bridge_installer\ALDoha-Bridge-Setup.zip"
)

$ErrorActionPreference = "Stop"
$bridgeRoot = Split-Path -Parent $PSScriptRoot
$stageDir = Join-Path $env:TEMP ("aldoha_bridge_pkg_" + [Guid]::NewGuid().ToString("N"))
$binDir = Join-Path $stageDir "bridge-bin"

try {
  Write-Host "Building AL Doha Bridge Release (win-x64)..." -ForegroundColor Cyan
  dotnet build (Join-Path $bridgeRoot "ALDoha.Bridge.sln") -c Release
  if ($LASTEXITCODE -ne 0) { throw "dotnet build failed." }

  New-Item -ItemType Directory -Path $binDir -Force | Out-Null

  $svcOut = Join-Path $bridgeRoot "src\ALDoha.Bridge.Service\bin\Release\net8.0-windows\win-x64"
  $trayOut = Join-Path $bridgeRoot "src\ALDoha.Bridge.Tray\bin\Release\net8.0-windows\win-x64"

  Copy-Item (Join-Path $svcOut "*") $binDir -Recurse -Force
  Copy-Item (Join-Path $trayOut "*") $binDir -Recurse -Force

  Copy-Item (Join-Path $PSScriptRoot "Install-Bridge.bat") $stageDir -Force
  Copy-Item (Join-Path $PSScriptRoot "Uninstall-Bridge.bat") $stageDir -Force
  Copy-Item (Join-Path $PSScriptRoot "Install-ALDohaBridge.ps1") $stageDir -Force
  Copy-Item (Join-Path $PSScriptRoot "Uninstall-ALDohaBridge.ps1") $stageDir -Force

  @"
AL DOHA WINDOWS BRIDGE - QUICK INSTALL (4 STEPS)
================================================
1. Extract this entire ZIP folder on the clinic Windows 11 PC.
2. Double-click "Install-Bridge.bat" and click "Yes" on the Windows Administrator prompt.
3. The Quick Setup window opens automatically:
   - Paste the Pairing Code from Admin Control -> Bridge & Sync
   - Browse & select Photo Folder, X-Ray Folder, and Backup Root Folder
   - Click "Save & Start"
4. Done! AL Doha Bridge now runs automatically in the background after every reboot.

Note: Requires .NET 8 Desktop Runtime (x64) on the clinic PC if not already installed.
"@ | Set-Content (Join-Path $stageDir "README-SETUP.txt") -Encoding UTF8

  $outParent = Split-Path -Parent $OutputZip
  New-Item -ItemType Directory -Path $outParent -Force | Out-Null
  if (Test-Path $OutputZip) { Remove-Item $OutputZip -Force }

  Compress-Archive -Path (Join-Path $stageDir "*") -DestinationPath $OutputZip -CompressionLevel Optimal
  $sizeMb = [Math]::Round((Get-Item $OutputZip).Length / 1MB, 2)
  Write-Host "Packaged successfully: $OutputZip ($sizeMb MB)" -ForegroundColor Green
}
finally {
  if (Test-Path $stageDir) { Remove-Item $stageDir -Recurse -Force -ErrorAction SilentlyContinue }
}
