# Starts both the PyVRP FastAPI backend (port 8000) and Vite React frontend (port 5173)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting dotroute backend (PyVRP + FastAPI) on http://127.0.0.1:8000 ..." -ForegroundColor Yellow
$backendCmd = "Set-Location '$root\backend'; & '$root\backend\.venv\Scripts\python.exe' -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd

Start-Sleep -Seconds 2

Write-Host "Starting dotroute frontend (Vite + React) on http://localhost:5173 ..." -ForegroundColor Green
$frontendCmd = "Set-Location '$root\frontend'; npm.cmd run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $frontendCmd

Write-Host ""
Write-Host "dotroute is launching:" -ForegroundColor Cyan
Write-Host "  Frontend -> http://localhost:5173"
Write-Host "  API Docs -> http://127.0.0.1:8000/docs"
