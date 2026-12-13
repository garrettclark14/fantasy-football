@echo off
REM Starts the live site AND the clearly-labeled game-day simulator, then opens the simulated feed.
cd /d "%~dp0"
set SIMULATE=1
where node >nul 2>nul || (echo Node.js 20+ is required: https://nodejs.org/ & pause & exit /b 1)
if not exist node_modules (call npm install || (pause & exit /b 1))
start "" /min cmd /c "timeout /t 12 >nul & start http://localhost:8787/?feed=sim"
call npm start
pause
