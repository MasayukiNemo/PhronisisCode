@echo off
setlocal
cd /d "%~dp0"
title VZfit Cycling

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install Node.js 22.12 or newer.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo First-time setup: npm install
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:5173/' -TimeoutSec 1; if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500) { exit 0 } } catch { }; exit 1"
if not errorlevel 1 (
  echo VZfit is already running. Opening the browser...
  start "" "http://localhost:5173/"
  timeout /t 1 /nobreak >nul
  exit /b 0
)

echo Starting VZfit... The browser will open automatically.
echo Press Ctrl+C or close this window to stop.
start "" /b powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "$u='http://localhost:5173/'; for($i=0;$i -lt 120;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri $u -TimeoutSec 1; if($r.StatusCode -ge 200 -and $r.StatusCode -lt 500){ break } } catch { }; Start-Sleep -Milliseconds 500 }; Start-Process $u"

call npm run dev
if errorlevel 1 (
  echo.
  echo Could not start the server. Check whether port 5173 is in use.
)
pause
