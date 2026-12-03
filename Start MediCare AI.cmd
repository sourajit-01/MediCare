@echo off
setlocal
title MediCare AI local demo
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 22 or newer is required. Install it from https://nodejs.org/ and run this launcher again.
  pause
  exit /b 1
)
node -e "process.exit(Math.max(0, Math.sign(22 - parseInt(process.versions.node))))"
if errorlevel 1 (
  echo Please update Node.js to version 22 or newer.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  echo Installing dependencies. The first launch may take a minute.
  call npm.cmd ci
  if errorlevel 1 goto failure
)
if not exist "dist\index.html" (
  echo Building MediCare AI.
  call npm.cmd run build
  if errorlevel 1 goto failure
)
node scripts\open-demo.js
if errorlevel 1 goto failure
exit /b 0
:failure
echo.
echo MediCare AI could not start. See the error above.
pause
exit /b 1
