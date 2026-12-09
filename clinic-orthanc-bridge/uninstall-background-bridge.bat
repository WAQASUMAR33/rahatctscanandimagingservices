@echo off
title Uninstall Rahat CT Auto-Bridge Background Service
set "LINK_PATH=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\RahatCT-AutoBridge.lnk"

if exist "%LINK_PATH%" del /f /q "%LINK_PATH%"
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*bridge.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"

echo Rahat CT Auto-Bridge background service stopped and removed from Windows Startup.
pause
