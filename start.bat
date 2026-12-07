@echo off
cd /d "%~dp0"

echo Stopping any previous AetherADB server on port 3456...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3456 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"

if not exist "dist\index.html" (
  echo Building AetherADB Studio UI...
  call npm run build
)

echo Starting AetherADB Studio at http://127.0.0.1:3456 ...
start /b "" cmd /c "timeout /t 2 /nobreak >nul & start "" http://127.0.0.1:3456"
node server/index.js
