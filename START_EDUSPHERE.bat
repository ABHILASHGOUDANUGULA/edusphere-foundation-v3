@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing project dependencies...
  npm install
)
echo Starting EDUSPHERE...
npm run dev
pause
