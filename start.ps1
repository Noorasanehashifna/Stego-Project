<#
.SYNOPSIS
Starts both the FastAPI backend (uvicorn) and Vite frontend dev server.
Press Ctrl+C to stop both servers cleanly.
#>

$ErrorActionPreference = "Stop"

$RootDir = $PSScriptRoot
$FrontendDir = Join-Path $RootDir "frontend"

if (-not (Test-Path (Join-Path $RootDir "backend\main.py"))) {
    Write-Error "Could not find backend\main.py in $RootDir"
}
if (-not (Test-Path (Join-Path $FrontendDir "package.json"))) {
    Write-Error "Could not find frontend\package.json in $FrontendDir"
}

Write-Host "Starting StegoLab FastAPI backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
$backendProc = Start-Process -FilePath "python" `
    -ArgumentList "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8000" `
    -WorkingDirectory $RootDir `
    -PassThru `
    -NoNewWindow

Write-Host "Starting StegoLab Vite frontend on http://127.0.0.1:5173 ..." -ForegroundColor Green
$frontendProc = Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "npm run dev" `
    -WorkingDirectory $FrontendDir `
    -PassThru `
    -NoNewWindow

Write-Host ""
Write-Host "StegoLab is running:" -ForegroundColor White
Write-Host "  Frontend: http://127.0.0.1:5173/" -ForegroundColor Green
Write-Host "  Backend:  http://127.0.0.1:8000/docs" -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop both servers." -ForegroundColor Yellow

try {
    while (-not $backendProc.HasExited -and -not $frontendProc.HasExited) {
        Start-Sleep -Milliseconds 500
    }
}
finally {
    Write-Host "`nStopping StegoLab servers..." -ForegroundColor Yellow
    foreach ($proc in @($backendProc, $frontendProc)) {
        if ($null -ne $proc -and -not $proc.HasExited) {
            try {
                & taskkill /PID $proc.Id /T /F | Out-Null
            }
            catch {
                Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
            }
        }
    }
    Write-Host "Servers stopped." -ForegroundColor Gray
}
