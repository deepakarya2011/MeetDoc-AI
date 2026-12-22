# MeetDoc AI — Local Windows AI Worker Launcher
# Binds strictly to 127.0.0.1 so only Cloudflare Tunnel can reach it.
param(
    [switch]$CheckGpu,
    [int]$Port = 8000
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

# 1. Verify .env exists
if (-not (Test-Path ".env")) {
    Write-Error "Missing ai-worker\.env file. Copy .env.example to .env and configure WORKER_API_KEY first."
    exit 1
}

# 2. Load .env values into process environment for validation
Get-Content ".env" | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]+?)\s*=\s*(.*)\s*$') {
        $k = $matches[1].Trim()
        $v = $matches[2].Trim()
        if (-not [Environment]::GetEnvironmentVariable($k, "Process")) {
            [Environment]::SetEnvironmentVariable($k, $v, "Process")
        }
    }
}

# 3. Require WORKER_API_KEY when ENVIRONMENT=production
$envMode = [Environment]::GetEnvironmentVariable("ENVIRONMENT", "Process")
$workerKey = [Environment]::GetEnvironmentVariable("WORKER_API_KEY", "Process")
if ($envMode -eq "production" -and [string]::IsNullOrWhiteSpace($workerKey)) {
    Write-Error "ENVIRONMENT=production requires a strong WORKER_API_KEY in ai-worker\.env."
    exit 1
}

# 4. Activate local .venv if present
if (Test-Path ".venv\Scripts\Activate.ps1") {
    Write-Host "[AI Worker] Activating .venv..." -ForegroundColor Cyan
    & ".\.venv\Scripts\Activate.ps1"
}

if ($CheckGpu) {
    python scripts\check_gpu.py
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "[AI Worker] Starting FastAPI + Faster-Whisper on http://127.0.0.1:$Port" -ForegroundColor Green
Write-Host "[AI Worker] Mode: $envMode | Model: $env:WHISPER_MODEL | Device: $env:ASR_DEVICE" -ForegroundColor DarkGray
uvicorn app.main:app --host 127.0.0.1 --port $Port
