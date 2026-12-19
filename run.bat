@echo off
chcp 65001 >nul
cd /d "%~dp0"
title EcoQuest Server (Non-Admin Portable Mode)

set "PYEXE=.venv\Scripts\python.exe"
if not exist "%PYEXE%" (
    if exist "C:\Program Files\Thonny\python.exe" (
        echo [EcoQuest] Creating .venv using Thonny Python (no Admin required)...
        "C:\Program Files\Thonny\python.exe" -m venv .venv
        ".venv\Scripts\python.exe" -m pip install -r requirements.txt
    ) else (
        echo [ERROR] Python venv not found. See README.md non-admin setup guide.
        pause
        exit /b 1
    )
)

echo [EcoQuest] Initializing SQLite DB and importing EGAT CSV datasets...
"%PYEXE%" scripts\init_db.py

echo.
echo ====================================================================
echo   EcoQuest is running! (No Admin rights required)
echo   Local PC   : http://localhost:8000
echo   Judge Demo : http://localhost:8000/demo-impact
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4 Address"') do (
    echo   Same Wi-Fi : http://%%a:8000
)
echo   (Press Ctrl+C to stop)
echo ====================================================================
echo.
"%PYEXE%" -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
