@echo off
rem Rebuild the CyberPrism Windows keyboard bridge (uses built-in .NET Framework csc).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1"
pause
