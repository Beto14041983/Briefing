@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta o Node.js. Instale em https://nodejs.org e abra este arquivo de novo.
  pause
  exit /b
)
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep 2; Start-Process http://localhost:3000"
node server.js
pause
