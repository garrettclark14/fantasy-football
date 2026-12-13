@echo off
REM RedZone - Windows launcher. Double-click to run the site on this PC (run SETUP-REDZONE.cmd first).
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20+ is required: https://nodejs.org/ & pause & exit /b 1)
if not exist node_modules (echo Installing dependencies, first run only... & call npm install || (pause & exit /b 1))
if /I "%1"=="demo" (
  echo Starting with the SIMULATED game day as well. Open http://localhost:8787/?feed=sim
  set SIMULATE=1
)
start "" /min cmd /c "timeout /t 12 >nul & start http://localhost:8787/"
call npm start
pause
