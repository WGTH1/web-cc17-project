@echo off
chcp 65001 >nul
cd /d "%~dp0"
title EcoQuest Hybrid Launcher (FastAPI :8000 + Next.js :3000)

set "PATH=D:\tools\node;%PATH%"
echo [EcoQuest] Starting FastAPI Backend on http://localhost:8000 ...
start "EcoQuest FastAPI Backend" cmd /k "cd /d %~dp0 && .venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000"

timeout /t 2 /nobreak >nul
echo [EcoQuest] Starting Next.js Frontend on http://localhost:3000 ...
start "EcoQuest Next.js Frontend" cmd /k "cd /d %~dp0\web && set PATH=D:\tools\node;%PATH% && npm run dev"

echo.
echo ====================================================================
echo   EcoQuest Hybrid is launching! (No Admin rights required)
echo   Next.js UI  : http://localhost:3000
echo   Judge Demo  : http://localhost:3000/demo-impact
echo   FastAPI API : http://localhost:8000/docs
echo ====================================================================
