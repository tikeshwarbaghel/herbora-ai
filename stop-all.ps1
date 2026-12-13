# HERBORA AI - stop all servers (ports 8000, 3001, 5173) and close their windows
# Works even when a port is stuck in a CLOSED / ESTABLISHED state.

$ports = 8000, 3001, 5173
$pids = New-Object System.Collections.Generic.HashSet[int]

# 1) any process that owns one of the ports (any state except TimeWait)
foreach ($port in $ports) {
  Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue |
    Where-Object { $_.State -ne "TimeWait" -and $_.OwningProcess -gt 4 } |
    ForEach-Object { [void]$pids.Add([int]$_.OwningProcess) }
}

# 2) project processes by command line (uvicorn ML service, vite / pnpm dev from this project)
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
  $_.CommandLine -and (
    ($_.Name -match "python" -and $_.CommandLine -match "uvicorn") -or
    ($_.Name -match "node" -and $_.CommandLine -match "Herbora_ai|herbora-ai|api-server") -or
    ($_.Name -match "powershell" -and $_.CommandLine -match "EncodedCommand" -and $_.MainWindowTitle -like "Herbora*")
  )
} | ForEach-Object { [void]$pids.Add([int]$_.ProcessId) }

# also close the windows start-all opened
Get-Process powershell -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowTitle -like "Herbora*" } |
  ForEach-Object { [void]$pids.Add($_.Id) }

$pids.Remove($PID) | Out-Null

if ($pids.Count -eq 0) { Write-Host "Nothing to stop." }
foreach ($id in $pids) {
  $name = (Get-Process -Id $id -ErrorAction SilentlyContinue).ProcessName
  Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
  Write-Host "Stopped $name (PID $id)"
}
Start-Sleep -Seconds 1
foreach ($port in $ports) {
  $left = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue | Where-Object { $_.State -eq "Listen" }
  if ($left) { Write-Host "Port $port is STILL in use (PID $($left.OwningProcess))" -ForegroundColor Red }
  else { Write-Host "Port $port is free" -ForegroundColor Green }
}
