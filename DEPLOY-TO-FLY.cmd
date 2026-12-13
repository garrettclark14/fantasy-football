@echo off
REM RedZone - puts the site online on Fly.io (about $4/month). Safe to run again to push updates.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20+ is required: https://nodejs.org/ & pause & exit /b 1)
if not exist node_modules (call npm install || (pause & exit /b 1))
call npm run deploy:fly
pause
