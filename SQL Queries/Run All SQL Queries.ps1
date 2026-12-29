$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$apiPort = 3001
$clientPort = 5173

function Test-LocalPort([int]$Port) {
  $client = [System.Net.Sockets.TcpClient]::new()
  try {
    $connect = $client.ConnectAsync('127.0.0.1', $Port)
    return $connect.Wait(400) -and $client.Connected
  } catch {
    return $false
  } finally {
    $client.Dispose()
  }
}

function Start-ProjectCommand([string]$Command) {
  Start-Process -FilePath $env:ComSpec -ArgumentList @('/d', '/c', $Command) -WorkingDirectory $projectRoot -WindowStyle Hidden | Out-Null
}

if (-not (Test-LocalPort $apiPort)) {
  Write-Host 'Starting the database API...'
  Start-ProjectCommand 'npm run dev:server'
}
if (-not (Test-LocalPort $clientPort)) {
  Write-Host 'Starting the dashboard...'
  Start-ProjectCommand 'npm run dev:client'
}

$deadline = (Get-Date).AddSeconds(45)
while ((-not (Test-LocalPort $apiPort) -or -not (Test-LocalPort $clientPort)) -and (Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 1
}
if (-not (Test-LocalPort $apiPort)) { throw 'The API did not start on port 3001. Check the project setup and MySQL connection.' }
if (-not (Test-LocalPort $clientPort)) { throw 'The dashboard did not start on port 5173.' }

Write-Host 'Running all SQL files from the project queries folder...'
$report = Invoke-RestMethod -Uri 'http://127.0.0.1:3001/api/test-suite/run' -Method Post -ContentType 'application/json' -Body '{}'
Write-Host ("Completed: {0} passed, {1} failed, {2} total." -f $report.passed, $report.failed, $report.total)
Start-Process 'http://127.0.0.1:5173/?page=Database%20Tests'
