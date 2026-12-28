# FocusDock one-line installer for Windows (PowerShell)
# Usage:
#   irm https://raw.githubusercontent.com/sumpanha/FocusDock/main/scripts/install.ps1 | iex

$ErrorActionPreference = "Stop"
$Repo = "sumpanha/FocusDock"

Write-Host "==> Fetching latest FocusDock release..." -ForegroundColor Cyan

try {
    $Release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "FocusDock-Installer" }
} catch {
    Write-Host "! No published GitHub Release found yet." -ForegroundColor Yellow
    Write-Host "  Push a version tag (e.g. v0.1.0) or build locally with: npm install && npm run tauri build"
    exit 1
}

$Asset = $Release.assets | Where-Object { $_.name -match "\.(exe|msi)$" } | Select-Object -First 1
if (-not $Asset) {
    Write-Error "No Windows installer (.exe or .msi) found in the latest release."
    exit 1
}

$TempFile = Join-Path $env:TEMP $Asset.name
Write-Host "==> Downloading $($Asset.name)..." -ForegroundColor Cyan
Invoke-WebRequest -Uri $Asset.browser_download_url -OutFile $TempFile

Write-Host "==> Launching installer..." -ForegroundColor Green
Start-Process -FilePath $TempFile -Wait
Remove-Item -Force $TempFile -ErrorAction SilentlyContinue
Write-Host "FocusDock installation complete!" -ForegroundColor Green
