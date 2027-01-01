@echo off
title FRONTIER EYE V3 - AI Border Surveillance Platform
echo ======================================================================
echo           FRONTIER EYE V3 - AI BORDER SURVEILLANCE PLATFORM
echo ======================================================================
echo Starting Frontier Eye V3 Platform...
echo.

set "WORKSPACE=%~dp0"
set "FRONTEND=%WORKSPACE%frontend"

:: Determine Python executable
set "PYTHON_EXE=python"
if exist "%WORKSPACE%.venv\Scripts\python.exe" (
    set "PYTHON_EXE=%WORKSPACE%.venv\Scripts\python.exe"
) else if exist "%WORKSPACE%..\FRONTIER V2\.venv\Scripts\python.exe" (
    set "PYTHON_EXE=%WORKSPACE%..\FRONTIER V2\.venv\Scripts\python.exe"
)

:: 1. Launch Frontend
if exist "%FRONTEND%\package.json" (
    echo [1/2] Launching Frontend Command Center on http://localhost:5173 ...
    start "Frontier Eye V3 Frontend" /D "%FRONTEND%" cmd /k npm run dev
) else (
    echo [INFO] Frontend folder not found at %FRONTEND%, skipping frontend launch.
)

:: 2. Launch Backend
echo [2/2] Starting Backend FastAPI Server on http://127.0.0.1:8000 ...
cd /d "%WORKSPACE%"
:backend_loop
"%PYTHON_EXE%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
echo Backend exited; restarting in 3 seconds. Press Ctrl+C to stop.
timeout /t 3 /nobreak >nul
goto backend_loop
