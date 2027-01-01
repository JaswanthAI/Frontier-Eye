@echo off
title Stop Frontier Eye Servers
echo ======================================================================
echo           FRONTIER EYE - STOPPING ALL SERVERS
echo ======================================================================

:: 1. Kill backend on port 8000
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000" ^| findstr "LISTENING"') do (
    echo [1/2] Terminating Backend FastAPI server (PID %%a)...
    taskkill /F /PID %%a >nul 2>&1
)

:: 2. Kill frontend on port 5173
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5173" ^| findstr "LISTENING"') do (
    echo [2/2] Terminating Frontend Vite server (PID %%a)...
    taskkill /F /PID %%a >nul 2>&1
)

echo.
echo [OK] All Frontier Eye servers have been stopped.
echo ======================================================================
timeout /t 3 >nul
