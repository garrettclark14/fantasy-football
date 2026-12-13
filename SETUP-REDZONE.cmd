@echo off
REM RedZone - Windows setup. Double-click, paste your ESPN league link, done.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20+ is required: https://nodejs.org/ & pause & exit /b 1)
if not exist node_modules (echo Installing dependencies, first run only... & call npm install || (pause & exit /b 1))
set /p LEAGUE="Paste your ESPN fantasy football league link: "
call npm run setup -- "%LEAGUE%" || (pause & exit /b 1)
echo.
echo Setup done. Double-click START-REDZONE.cmd to run it on this PC, or DEPLOY-TO-FLY.cmd to put it online.
pause
