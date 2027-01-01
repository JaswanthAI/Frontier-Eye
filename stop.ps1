# Frontier Eye Server Stopper
Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host "          FRONTIER EYE - STOPPING ALL SERVERS" -ForegroundColor Red
Write-Host "======================================================================" -ForegroundColor Cyan

$ports = @(8000, 5173)
$stopped = 0

foreach ($port in $ports) {
    $connections = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue
    if ($connections) {
        $pids = $connections | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($p in $pids) {
            if ($p -gt 0) {
                Write-Host "Terminating process on port $port (PID: $p)..." -ForegroundColor Yellow
                Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
                $stopped++
            }
        }
    }
}

if ($stopped -gt 0) {
    Write-Host "[OK] All Frontier Eye servers (ports 8000 & 5173) stopped." -ForegroundColor Green
} else {
    Write-Host "[INFO] No servers were running on ports 8000 or 5173." -ForegroundColor DarkYellow
}
