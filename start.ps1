# Frontier Eye V3 Server Launcher
Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host "          FRONTIER EYE V3 - AI BORDER SURVEILLANCE PLATFORM" -ForegroundColor Green
Write-Host "======================================================================" -ForegroundColor Cyan

$WorkspaceRoot = $PSScriptRoot
$FrontendPath = Join-Path $WorkspaceRoot "frontend"

# Resolve Python environment
$PythonExe = "python"
if (Test-Path "$WorkspaceRoot\.venv\Scripts\python.exe") {
    $PythonExe = "$WorkspaceRoot\.venv\Scripts\python.exe"
} elseif (Test-Path "$WorkspaceRoot\..\FRONTIER V2\.venv\Scripts\python.exe") {
    $PythonExe = "$WorkspaceRoot\..\FRONTIER V2\.venv\Scripts\python.exe"
}

# 1. Launch Frontend
if (Test-Path $FrontendPath) {
    Write-Host "Launching Frontend Command Center (http://localhost:5173)..." -ForegroundColor Yellow
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$FrontendPath'; npm run dev"
} else {
    Write-Host "[INFO] Frontend folder not found at $FrontendPath" -ForegroundColor Yellow
}

# 2. Launch Backend
Write-Host "Starting Backend FastAPI Server (http://127.0.0.1:8000)..." -ForegroundColor Green
Set-Location $WorkspaceRoot
while ($true) {
    & $PythonExe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
    Write-Host "Backend exited; restarting in 3 seconds. Press Ctrl+C to stop." -ForegroundColor Yellow
    Start-Sleep -Seconds 3
}
