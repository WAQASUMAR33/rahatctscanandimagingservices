@echo off
title Install Rahat CT Auto-Bridge Background Service
cd /d "%~dp0"
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "VBS_PATH=%~dp0run-hidden.vbs"
set "LINK_PATH=%STARTUP%\RahatCT-AutoBridge.lnk"

echo Installing Rahat CT Auto-Bridge as a silent background startup task...
powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('%LINK_PATH%'); $s.TargetPath = 'wscript.exe'; $s.Arguments = '\"%VBS_PATH%\"'; $s.WorkingDirectory = '%~dp0'; $s.Save()"

echo Starting silent background bridge now...
start "" wscript.exe "%VBS_PATH%"

echo.
echo SUCCESS! Rahat CT Auto-Bridge is now running silently in the background
echo and will auto-start every time Windows boots (no CMD window to accidentally freeze).
echo View live logs anytime in: %~dp0bridge.log
echo Or monitor live upload bars at: https://rahatctscanandimagingservices.vercel.app/technician/dicom-studies
echo.
pause
