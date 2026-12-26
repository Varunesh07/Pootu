# Pootu (பூட்டு) v2.0.0 — Android Final Release Report

**Release Date:** 2026-12-26  
**Branch:** `development/android-v2` *(not merged to `main`; no GitHub release/tag created)*  
**Target Device Tested:** Vivo V40 (`V2348`, Android `16` / API `36`, FuntouchOS)  
**Windows v1.0 Baseline Preserved:** `dc117f7` (`D:\Pootu\release\Pootu-1.0.0-Portable.exe`, SHA-256 `A345BECAEB8A610EE6BA37DFB2F880C97CA1C91FD7B50AF1170E8DEB340FD9D7`)

---

## 1. Signed Release Artifact

| Field | Value |
|---|---|
| APK Path | `D:\Pootu\release\Pootu-2.0.0.apk` *(gitignored)* |
| File Size | **`3.27 MB`** (`3,429,120` bytes) |
| SHA-256 | `CE2337C58575A5DCDECA3FC0EA0BFC7AA50120E98508DC936EB46C6F614C4236` |
| Application ID | `com.pootu.vault` |
| Version Name / Code | `2.0.0` / `2` |
| Supported Android | `minSdkVersion = 24` (Android 7.0+) · `targetSdkVersion = 35` (tested on Android 16 / API 36) |
| Signing | APK Signature Scheme **v2 verified** · **RSA 4096-bit** · cert SHA-256 `5ad28808889debfd9bef16e061685cca808e226563b985450af9d51e4a29fbbc` |
| Permissions | `USE_BIOMETRIC`, `USE_FINGERPRINT`, `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` *(zero `INTERNET`, zero storage/camera/location)* |
| Flags | Non-debuggable · `allowBackup="false"` · `FLAG_SECURE` · `adjustResize` |

---

## 2. Final Feature Inventory (`F01`–`F11`, `A01`–`A10`)

- **All Windows v1.0 core features preserved:** vault create/unlock/lock (`F01`), `login` (`F02`), `apiKey` (`F03`), verbatim `.env` with BOM/CRLF/LF/Unicode & plaintext warning (`F04`), `database` (`F05`), `secureNote` (`F06`), collections with safe move-vs-delete (`F07`), unlocked-only search (`F08`), CSPRNG password generator (`F09`), manual/inactivity/restart/background auto-lock (`F10`), portable encrypted `.pootu` backup & explicit-replacement restore (`F11`).
- **All Android v2.0 features verified:** mandatory master password setup (`A01`), native `BIOMETRIC_STRONG` fingerprint (`A02`), `AndroidKeyStore` AES-256-GCM + `CryptoObject` (`A03`), enrollment guidance (`A04`), enable/disable toggle (`A05`), safe master-password fallback (`A06`), SAF open/save + scoped `FileProvider` share (`A07`), `FLAG_SECURE` + `EXTRA_IS_SENSITIVE` (`A08`), background lock with dialog suppression & 6-level back button (`A09`), mobile responsive UI with light/dark themes (`A10`).

---

## 3. Summary of Verification Results

- **Automated:** **53/53 Vitest tests** (17 files) · **2/2 Gradle JUnit tests** · **`lintDebug`: 0 errors** (18 warnings) · Vite build PASS.
- **Physical Vivo V40:** Real fingerprint enroll/unlock/re-enroll rotation verified; `shared_prefs/pootu_bio_store.xml` confirmed zero plaintext password; cold launch **`670 ms`**; Argon2id Worker **`~344 ms`** create / **`~369 ms`** unlock; `FLAG_SECURE`, Recent Apps blank, edge-to-edge, Airplane Mode, clipboard masking/clear, background lock, and SAF lock suppression all verified.
- **Bidirectional Interop:** Windows v1.0 (`r2`, 5 entries) → Android v2.0 (`r3`, 6 entries) → Windows verified byte-for-byte (same `vaultId`, exact `124 B` `.env` incl. BOM/CRLF/LF/Unicode `பூட்டு`, zero biometric data in `.pootu`).
- **Windows Regression:** Electron E2E suite passed 100%; isolated portable EXE (`88.54 MB`) had zero Capacitor/Android files in `app.asar`; original `Pootu-1.0.0-Portable.exe` preserved untouched.
- **Details:** See [ANDROID_PHASE_A5_REPORT.md](./docs/reports/ANDROID_PHASE_A5_REPORT.md).

---

## 4. Keystore Backup & Future Update Instructions

- Your release keystore lives at **`D:\Keys\pootu-release.jks`** (outside Git).
- **Back up `D:\Keys\pootu-release.jks` + its password securely** (e.g., encrypted USB drive + Windows Pootu).
- Future Android updates (e.g. `2.1.0`) must be signed with **this exact same keystore** and a higher `versionCode` so Android updates in place without wiping your vault.
- To rebuild locally:
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -BuildType release
  ```

## 5. Installation & Manual Sync Notes

- Install on any Android 7.0+ device via `adb install D:\Pootu\release\Pootu-2.0.0.apk` or copy the `.apk` and allow *Install unknown apps*.
- **No automatic sync / merge:** Keep one latest authoritative `.pootu` copy at a time; transfer via USB, Quick Share, or (with a strong master password) encrypted messaging. Never share plaintext `.env` exports over messaging apps.

## 6. Remaining Limitations & Unexecuted Optional Checks

- **Deferred:** Master-password change UI, automatic background clipboard clearing, vault merge/sync, autofill, SSH agent integration.
- **Optional checks not performed on physical device:** adding a new fingerprint in Android Settings to live-test `KeyPermanentlyInvalidatedException` (covered by Vitest unit tests) and triggering 5-failed-touch biometric lockout (covered by unit tests).
- **Minor follow-up:** Switching `PootuBiometricPlugin.saveBlob()` from `.apply()` to `.commit()` for immediate synchronous persistence.
- **Personal-use disclaimer:** Not independently security-audited; keep independent encrypted backups.
