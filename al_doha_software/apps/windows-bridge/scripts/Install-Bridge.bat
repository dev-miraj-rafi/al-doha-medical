@echo off
title AL Doha Windows Bridge Installer
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Requesting Administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d "%~dp0"
if exist "%~dp0bridge-bin\ALDoha.Bridge.Service.exe" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-ALDohaBridge.ps1" -SourceDir "%~dp0bridge-bin"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-ALDohaBridge.ps1"
)
echo.
pause
