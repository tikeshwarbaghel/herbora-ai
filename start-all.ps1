# HERBORA AI - start all 3 servers (ML service :8000, API server :3001, Frontend :5173)
# Put this file in the project root (the folder that contains ml-service and artifacts).
# Run:  double-click start-all.bat   (or in PowerShell:  .\start-all.ps1)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$mlDir  = Join-Path $root "ml-service"
$apiDir = Join-Path $root "artifacts\api-server"
$webDir = Join-Path $root "artifacts\herbora-ai"

# --- sanity checks ---------------------------------------------------------
$missing = @()
foreach ($d in @($mlDir, $apiDir, $webDir)) { if (-not (Test-Path $d)) { $missing += $d } }
if ($missing.Count -gt 0) {
  Write-Host "These folders were not found:" -ForegroundColor Red
  $missing | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
  Write-Host "Place start-all.ps1 inside the project root folder (it must contain ml-service and artifacts)."
  Read-Host "Press Enter to close"; exit 1
}

# virtual environment: prefer venv2, fall back to venv
$venv = $null
foreach ($name in "venv2", "venv") {
  if (Test-Path (Join-Path $mlDir "$name\Scripts\python.exe")) { $venv = $name; break }
}
if (-not $venv) {
  Write-Host "No Python virtual environment (venv2 or venv) found in $mlDir" -ForegroundColor Red
  Read-Host "Press Enter to close"; exit 1
}

# .env is optional: look in the project root, then in the api-server folder
$envFile = $null
foreach ($p in (Join-Path $root ".env"), (Join-Path $apiDir ".env")) { if (Test-Path $p) { $envFile = $p; break } }

function Start-Window($title, $cmd) {
  $full = "`$Host.UI.RawUI.WindowTitle = '$title'`n" + $cmd
  $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($full))
  Start-Process powershell -ArgumentList '-NoExit', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $enc
}

function Port-InUse($port) {
  return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

# --- 1) ML service ---------------------------------------------------------
if (Port-InUse 8000) {
  Write-Host "Port 8000 is already in use - ML service skipped (run stop-all first if you want a restart)." -ForegroundColor Yellow
} else {
  $ml = @"
Set-Location '$mlDir'
& '$mlDir\$venv\Scripts\python.exe' -m uvicorn main:app --port 8000
"@
  Write-Host "Starting ML service on port 8000 (model load takes 30-60 seconds the first time)..."
  Start-Window "Herbora ML service :8000" $ml
}

# --- 2) API server ---------------------------------------------------------
if (Port-InUse 3001) {
  Write-Host "Port 3001 is already in use - API server skipped." -ForegroundColor Yellow
} else {
  $loadEnv = ""
  if ($envFile) {
    $loadEnv = @"
Get-Content '$envFile' | ForEach-Object {
  if (`$_ -match '^\s*([^#=\s]+)\s*=\s*(.*)`$') { Set-Item "env:`$(`$Matches[1])" `$Matches[2].Trim().Trim('"') }
}
"@
  } else {
    Write-Host ".env file not found - API server will start without it (login keys may be missing)." -ForegroundColor Yellow
  }
  $api = @"
Set-Location '$apiDir'
$loadEnv
`$env:PORT = "3001"
pnpm dev
"@
  Write-Host "Starting API server on port 3001..."
  Start-Sleep -Seconds 2
  Start-Window "Herbora API server :3001" $api
}

# --- 3) Frontend -----------------------------------------------------------
if (Port-InUse 5173) {
  Write-Host "Port 5173 is already in use - Frontend skipped." -ForegroundColor Yellow
} else {
  $loadEnv2 = ""
  if ($envFile) {
    $loadEnv2 = @"
Get-Content '$envFile' | ForEach-Object {
  if (`$_ -match '^\s*(VITE_[^#=\s]+)\s*=\s*(.*)`$') { Set-Item "env:`$(`$Matches[1])" `$Matches[2].Trim().Trim('"') }
}
"@
  }
  $web = @"
Set-Location '$webDir'
$loadEnv2
`$env:PORT = "5173"
`$env:BASE_PATH = "/"
pnpm dev
"@
  Write-Host "Starting Frontend on port 5173..."
  Start-Sleep -Seconds 2
  Start-Window "Herbora Frontend :5173" $web
}

# --- wait for ML service, then open the browser ----------------------------
Write-Host ""
Write-Host "Waiting for the ML service to be ready..."
$ready = $false
for ($i = 0; $i -lt 90; $i++) {
  try {
    $r = Invoke-WebRequest -Uri "http://localhost:8000/health" -UseBasicParsing -TimeoutSec 2
    if ($r.StatusCode -eq 200) { $ready = $true; break }
  } catch { }
  Start-Sleep -Seconds 2
}
if ($ready) {
  Write-Host "ML service is ready." -ForegroundColor Green
} else {
  Write-Host "ML service did not answer in time. Check the 'Herbora ML service' window for errors." -ForegroundColor Red
}
Start-Sleep -Seconds 3
Start-Process "http://localhost:5173"
Write-Host "Opened http://localhost:5173 in your browser."
Write-Host "To stop everything run stop-all.bat"
