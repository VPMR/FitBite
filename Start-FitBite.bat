@echo off
title FitBite
rem Double-click to start FitBite with its AI agent, then open it in your browser.
rem Your API key is read from the .env file in this folder (for example: GEMINI_API_KEY=your-key).
cd /d "%~dp0"

set "NODE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE%" set "NODE=node"
if "%NODE%"=="node" (
  where node >nul 2>&1 || (
    echo Node.js was not found. Install it from https://nodejs.org and try again.
    pause
    exit /b 1
  )
)

rem Add a FitBite shortcut to the Desktop, or point it here again if the FitBite folder has moved.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); $l=Join-Path $d 'FitBite.lnk'; $w=New-Object -ComObject WScript.Shell; $had=Test-Path $l; $s=$w.CreateShortcut($l); if((-not $had) -or ($s.TargetPath -ne '%~f0')){ $s.TargetPath='%~f0'; $s.WorkingDirectory='%~dp0'; $s.Description='Start FitBite'; $s.IconLocation='%SystemRoot%\System32\shell32.dll,43'; $s.Save(); if($had){ Write-Host 'Updated the FitBite shortcut on your Desktop.' } else { Write-Host 'Added a FitBite shortcut to your Desktop.' } }"

rem Refresh the offline file list so phones and browsers pick up any changed files.
"%NODE%" tools\build-sw.mjs

rem The server opens FitBite in your browser once it is ready.
set "FITBITE_OPEN=1"

echo Starting FitBite at http://127.0.0.1:8787 ... Keep this window open while you use the app. Close it to stop FitBite.
echo.
"%NODE%" --env-file-if-exists=.env server/server.mjs
echo.
echo FitBite has stopped.
pause
