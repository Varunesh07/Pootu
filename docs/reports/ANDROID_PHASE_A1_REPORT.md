# Pootu v2.0 — Android Phase A1 Report

**Date:** 2026-12-25  
**Branch:** `development/android-v2`  
**Status:** **COMPLETE** (Capacitor 7 scaffold, native Files/Clipboard plugins, hardened manifest, and first debug APK compiled)

---

## 1. Completed Scope (`A1-T01` – `A1-T07`)

- **`A1-T01` Dependencies & Electron Isolation:** Installed `@capacitor/core`, `@capacitor/app`, `@capacitor/filesystem` in `dependencies` and `@capacitor/cli`, `@capacitor/android` in `devDependencies`. Added `"!android/**/*"`, `"!capacitor.config.json"`, and `"!node_modules/@capacitor/**/*"` to `package.json` `build.files`. Existing Windows dependencies and `electron/*` files remain completely untouched.
- **`A1-T02` Capacitor Config & Android Project:** Added root `capacitor.config.json` (`appId: "com.pootu.vault"`, `appName: "Pootu"`, `webDir: "dist"`, `allowMixedContent: false`, `webContentsDebuggingEnabled: false`). Generated `android/` with `npx cap add android`. Updated `variables.gradle` (`minSdkVersion = 24`, `compileSdkVersion = 35`, `targetSdkVersion = 35`) and `android/app/build.gradle` (`versionCode 2`, `versionName "2.0.0"`, optional external `signing.properties` / `POOTU_KEYSTORE_*` env-var signing config, Java 21 compatibility).
- **`A1-T03` Hardened Manifest & Data Extraction Rules:**
  - `android:allowBackup="false"`, `android:fullBackupContent="false"`, `android:dataExtractionRules="@xml/data_extraction_rules"` (excluding `root`, `file`, `database`, `sharedpref`, `external` from both `cloud-backup` and `device-transfer`).
  - `android:usesCleartextTraffic="false"`, `android:windowSoftInputMode="adjustResize"`.
  - Removed `android.permission.INTERNET` with `tools:node="remove"`.
  - Restricted `res/xml/file_paths.xml` strictly to `<cache-path name="pootu_exports" path="exports/" />`.
- **`A1-T04` `MainActivity.java`:** Registered `PootuFilesPlugin` and `PootuClipboardPlugin` before `super.onCreate()`, enabled `WindowManager.LayoutParams.FLAG_SECURE`, and added startup cleanup of `cacheDir/exports/`.
- **`A1-T05` `PootuFilesPlugin.java`:** Minimal offline SAF plugin (`ACTION_OPEN_DOCUMENT` with streaming hard cap up to 16 MiB, `ACTION_CREATE_DOCUMENT` writing exact decoded bytes, `ACTION_SEND` share sheet via scoped `FileProvider`, `cleanupExports()`, filename sanitization, and `Arrays.fill(..., (byte) 0)` buffer wiping).
- **`A1-T06` `PootuClipboardPlugin.java`:** Marks copied values with `ClipDescription.EXTRA_IS_SENSITIVE` (API 33+) / `"android.content.extra.IS_SENSITIVE"` (API 24–32) and clears via `clearPrimaryClip()` (API 28+) / empty clip (API 24–27).
- **`A1-T07` `src/platform/capacitorAdapter.js` & `src/platform/index.js`:** Injectable Android adapter reusing `writeAtomicVerified()` from `src/vault/persistence.js` and base64 helpers from `src/vault/format.js`, handling empty `.env` files, safe `.prev` copy replacement, non-secret preferences only, and routing native Android runtime via `isCapacitorNativeAndroid()`.

---

## 2. Verification Results

- **Vitest (`npm test`):** **12/12 files, 36/36 tests passed** in 3.40s.
- **Vite Build (`npm run build`):** **PASS** in 2.18s (`dist/assets/kdf.worker-CoGKvzkd.js` bundled).
- **Capacitor Sync (`npx cap sync android`):** **PASS** (`@capacitor/app@7.1.2`, `@capacitor/filesystem@7.1.9`).
- **Gradle Debug Build (`./gradlew assembleDebug --no-daemon`):** **PASS** in 3m 42s (`145 actionable tasks`, `android/app/build/outputs/apk/debug/app-debug.apk`, `4.2 MB`). Zero errors or warnings in Pootu Java code. *(Only 4 harmless upstream deprecation/nullability warnings from `@capacitor/filesystem` Kotlin.)*
  - *Remote environment note:* `repo.maven.apache.org` returned HTTP 429 on this shared cloud IP; compilation used a temporary scratch `--init-script` (outside Git) routing Maven Central through Google's official GCS mirror (`maven-central.storage-download.googleapis.com`). Tracked Gradle files remain standard `google()` + `mavenCentral()`.
- **Merged Manifest Permission Audit:** Confirmed only `com.pootu.vault.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` is present. `INTERNET`, storage, camera, location, and contacts permissions are all absent.
- **Zero hardcoded `D:\` paths** in tracked Android/JS files.

---

## 3. Pending Local / Device Checks (Phase A5)

- Confirm WebView loads local Capacitor assets cleanly on physical **Vivo V40** with `android.permission.INTERNET` removed.
- Verify `FLAG_SECURE`, `EXTRA_IS_SENSITIVE`, SAF pickers, and `FileProvider` share sheet on FuntouchOS.
