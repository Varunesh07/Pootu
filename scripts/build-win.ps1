# Pootu v1.0 Windows Portable Build Script
# Uses D:-drive caches to keep C: clean on the local Windows laptop.
# Run from repo root: pwsh -File scripts/build-win.ps1

$ErrorActionPreference = 'Stop'

# Ensure cache directories exist on D:
$cacheDirs = @(
  'D:\Caches\npm',
  'D:\Caches\electron',
  'D:\Caches\electron-builder'
)
foreach ($dir in $cacheDirs) {
  if (-not (Test-Path $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
}

$env:npm_config_cache = 'D:\Caches\npm'
$env:ELECTRON_CACHE = 'D:\Caches\electron'
$env:electron_config_cache = 'D:\Caches\electron'
$env:ELECTRON_BUILDER_CACHE = 'D:\Caches\electron-builder'

Write-Host '==> Building Vite production bundle...' -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '==> Packaging Windows portable x64 executable...' -ForegroundColor Cyan
npx electron-builder --win portable --x64
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$exe = Get-ChildItem -Path 'release' -Filter 'Pootu-*-Portable.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($exe) {
  $hash = (Get-FileHash -Path $exe.FullName -Algorithm SHA256).Hash
  $sizeMB = [Math]::Round($exe.Length / 1MB, 2)
  Write-Host ''
  Write-Host "Build succeeded: $($exe.FullName) ($sizeMB MB)" -ForegroundColor Green
  Write-Host "SHA-256: $hash" -ForegroundColor Green
  Write-Host 'Note: Unsigned portable EXE — Windows SmartScreen may show a warning on first launch.' -ForegroundColor Yellow
} else {
  throw 'Portable EXE was not found under release/.'
}
