@echo off
REM Double-click to start the Waste module on Windows (needs Node.js 22.13 or newer).
cd /d "%~dp0"
start "" cmd /c "timeout /t 2 >nul & start http://localhost:4007"
node server.js
pause
