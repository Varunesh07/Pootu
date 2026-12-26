# Pootu v2.0 Android Build Script (Local Windows — Phase A5)
# Uses D:-drive JDK, Android SDK, and Gradle/npm caches to keep C: clean.
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -BuildType debug
#   powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -BuildType release

param(
  [ValidateSet('debug', 'release')]
  [string]$BuildType = 'debug'
)

$ErrorActionPreference = 'Stop'

# Isolated D:-drive toolchain paths (do NOT hardcode these inside Gradle files)
$env:JAVA_HOME = 'D:\Java\jdk-21'
$env:ANDROID_HOME = 'D:\Android\Sdk'
$env:ANDROID_SDK_ROOT = 'D:\Android\Sdk'
$env:GRADLE_USER_HOME = 'D:\Caches\gradle'
$env:npm_config_cache = 'D:\Caches\npm'
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

if (-not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
  throw "Temurin JDK 21 not found at $env:JAVA_HOME"
}
if (-not (Test-Path "$env:ANDROID_HOME\platforms\android-35")) {
  throw "Android SDK API 35 not found at $env:ANDROID_HOME"
}

Write-Host '==> Running Vite production build...' -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '==> Syncing web bundle into Capacitor Android project...' -ForegroundColor Cyan
npx cap sync android
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$task = if ($BuildType -eq 'release') { 'assembleRelease' } else { 'assembleDebug' }

if ($BuildType -eq 'release') {
  $propsPath = 'android\signing.properties'
  if (-not (Test-Path $propsPath) -and -not $env:POOTU_KEYSTORE_PATH) {
    Write-Warning 'No android/signing.properties or POOTU_KEYSTORE_PATH found — release APK will be UNSIGNED.'
  }
}

Write-Host "==> Running Gradle $task..." -ForegroundColor Cyan
Push-Location android
try {
  .\gradlew.bat $task --no-daemon "-Dorg.gradle.java.home=$env:JAVA_HOME"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}

$apkDir = "android\app\build\outputs\apk\$BuildType"
$apk = Get-ChildItem -Path $apkDir -Filter '*.apk' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($apk) {
  $hash = (Get-FileHash -Path $apk.FullName -Algorithm SHA256).Hash
  $sizeMB = [Math]::Round($apk.Length / 1MB, 2)
  Write-Host ''
  Write-Host "Build succeeded: $($apk.FullName) ($sizeMB MB)" -ForegroundColor Green
  Write-Host "SHA-256: $hash" -ForegroundColor Green
} else {
  throw "APK output not found under $apkDir"
}
