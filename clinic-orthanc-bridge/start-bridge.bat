@echo off
title Rahat City Scan Center - Direct DICOM to Hostinger Auto-Bridge
cd /d "%~dp0"
echo Starting Rahat City Scan Center Direct DICOM Auto-Bridge...
echo NOTE: Do NOT click inside this window (if the title starts with "Select", press ESC or ENTER to resume).
echo.
node bridge.mjs
pause
