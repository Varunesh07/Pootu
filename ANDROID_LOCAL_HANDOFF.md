# Pootu v2.0 — Android Local Handoff (Phase A5 Guide)

This document covers everything needed to run **Phase A5** on your local Windows laptop with your physical **Vivo V40**.

---

## 1. Prerequisites (Already Installed on Local Windows)

- `D:\Java\jdk-21` (Eclipse Temurin OpenJDK 21)
- `D:\Android\Sdk` (`platforms;android-35`, `build-tools;35.0.0`, `platform-tools\adb.exe`)
- `D:\Caches\gradle` and `D:\Caches\npm`
- Physical **Vivo V40** with **USB debugging** enabled and a data-capable USB cable

---

## 2. Pull & Verify Automated Checks

```powershell
git fetch origin
git checkout development/android-v2
git pull origin development/android-v2

npm ci
npm test
npm run build
```

Expected: **17/17 Vitest test files (53/53 tests) passing**, Vite build outputting `dist/assets/kdf.worker-*.js`.

---

## 3. Build Debug APK (First Verification)

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -BuildType debug
```

Output: `android\app\build\outputs\apk\debug\app-debug.apk` (prints exact size & SHA-256).

---

## 4. Install on Vivo V40 via ADB

```powershell
D:\Android\Sdk\platform-tools\adb.exe devices
D:\Android\Sdk\platform-tools\adb.exe install -r android\app\build\outputs\apk\debug\app-debug.apk

# Inspect installed permissions (verify zero INTERNET / broad storage / camera / location)
D:\Android\Sdk\platform-tools\adb.exe shell dumpsys package com.pootu.vault | findstr "permission"

# Watch live logs if debugging any issue (never log real secrets)
D:\Android\Sdk\platform-tools\adb.exe logcat -s Capacitor Console Chromium
```

Execute every item in [ANDROID_PHYSICAL_DEVICE_TEST_CHECKLIST.md](./ANDROID_PHYSICAL_DEVICE_TEST_CHECKLIST.md).

---

## 5. Local Release Keystore & Signed Release APK

**CRITICAL:** Never store your release keystore (`.jks`) or `signing.properties` inside Git! Keep them outside the repository (e.g., `D:\Keys\`).

```powershell
New-Item -ItemType Directory -Path D:\Keys -Force | Out-Null
D:\Java\jdk-21\bin\keytool.exe -genkeypair -v `
  -keystore D:\Keys\pootu-release.jks `
  -alias pootu-release `
  -keyalg RSA -keysize 4096 -validity 36500
```

Create `android\signing.properties` (gitignored automatically by `.gitignore`):

```properties
storeFile=D:/Keys/pootu-release.jks
storePassword=YOUR_KEYSTORE_PASSWORD
keyAlias=pootu-release
keyPassword=YOUR_KEY_PASSWORD
```

Build the signed release APK:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -BuildType release
```

Verify the signature and record size + SHA-256:

```powershell
D:\Android\Sdk\build-tools\35.0.0\apksigner.bat verify --print-certs android\app\build\outputs\apk\release\app-release.apk
Get-FileHash android\app\build\outputs\apk\release\app-release.apk -Algorithm SHA256
```

*(Back up `D:\Keys\pootu-release.jks` securely — without it you cannot install future updates over the same app signature.)*

---

## 6. Windows v1.0 Regression Check

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-win.ps1
```

Confirm:
- `release\Pootu-1.0.0-Portable.exe` builds cleanly.
- `app.asar` contains zero `@capacitor/*`, `android/`, or `capacitor.config.json` files.
- Opening an Android-exported `.pootu` backup on Windows v1.0 works identically (and vice versa).

---

## 7. Estimated Remaining Phase A5 Work

- Debug build + ADB install + permission audit: **15–20 min**
- Full Vivo V40 checklist (biometrics, SAF, `FLAG_SECURE`, background lock, Argon2id benchmark, bidirectional `.pootu` test): **45–60 min**
- Windows regression check + local release keystore signing + final release APK + report: **30–40 min**
- **Total Phase A5 estimate:** **1.5–2.0 hours**

Do **not** merge `development/android-v2` into `main` or publish a release until you have signed off on the Phase A5 physical-device results.
