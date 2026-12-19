@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if not exist "web\node_modules\tesseract.js" (
  pushd web
  call npm ci || exit /b 1
  popd
)
if exist ".venv\Scripts\python.exe" (
  start "EcoQuest API" ".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
) else (
  start "EcoQuest API" uv run --with-requirements requirements.txt --no-project python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
)
cd web
echo EcoQuest http://127.0.0.1:3000
call npm run dev
