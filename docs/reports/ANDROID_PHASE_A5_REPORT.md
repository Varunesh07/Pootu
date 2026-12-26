# Pootu v2.0 — Android Phase A5 Report (Local Windows + Vivo V40)

**Date:** 2026-12-26  
**Repository:** `Varunesh07/Pootu`  
**Branch:** `development/android-v2` (from remote checkpoint `8f07523`, Windows v1.0 baseline `dc117f7`)  
**Physical Test Device:** Vivo V40 (`V2348`, Android `16` / API `36`, build `PD2363F_EX_A_16.2.17.0.W30`, Class 3 `BIOMETRIC_STRONG` fingerprint sensor `ID(0)` strength `15`)  
**Status:** **COMPLETE — Signed `Pootu-2.0.0.apk` verified and installed on Vivo V40**

---

## 1. Automated Build, Test & Lint Verification

All commands ran locally using `D:\Java\jdk-21`, `D:\Android\Sdk`, `D:\Caches\gradle`, and `D:\Caches\npm` (global `JAVA_HOME` and `~/.gradle/gradle.properties` untouched):

| Check | Result |
|---|---|
| `npm ci` | **PASS** — 465 packages installed cleanly in `17 s` (Electron binary included) |
| `npm test` (Vitest `3.2.7`) | **PASS** — **17/17 test files, 53/53 tests passed** in `3.49 s` |
| `npm run build` (Vite `6.4.6`) | **PASS** — `3.40 s` (`dist/assets/kdf.worker-CoGKvzkd.js` bundled) |
| `gradlew testDebugUnitTest` | **PASS** — **2/2 JUnit tests passed** (`PootuFilesPluginTest`, `ExampleUnitTest`) |
| `gradlew lintDebug` | **PASS** — **0 errors, 18 warnings** |
| `gradlew assembleDebug` | **PASS** — `app-debug.apk` (`4,420,028 B` / `4.22 MB`, SHA-256 `E5E2507BFEE8EAEDF2A098A50EDF2EC49ADFEE2D7D9DC06386B5AB68452A3A87`) |
| `gradlew assembleRelease` (signed) | **PASS** — `Pootu-2.0.0.apk` (`3,429,120 B` / `3.27 MB`, SHA-256 `CE2337C58575A5DCDECA3FC0EA0BFC7AA50120E98508DC936EB46C6F614C4236`) |

---

## 2. Independent Code Audit Notes

Reviewed `PootuBiometricPlugin.java`, `PootuFilesPlugin.java`, `PootuClipboardPlugin.java`, `MainActivity.java`, `AndroidManifest.xml`, `data_extraction_rules.xml`, `file_paths.xml`, `capacitor.config.json`, `variables.gradle`, `android/app/build.gradle`, `scripts/build-android.ps1`, `src/platform/capacitorAdapter.js`, `src/platform/biometricService.js`, `src/app/androidLifecycle.js`, `src/vault/vaultEngine.js` (`withSessionPassword`, `matchesSessionPassword`), and `src/app/SessionContext.jsx`.

- **`withSessionPassword` audit:** Strictly requires `isUnlocked() && this._passwordBytes`; copies bytes, decodes transiently, zeroes copy in `finally`. Never persisted to JS storage, `localStorage`, `SharedPreferences`, or `.pootu`.
- **`PootuBiometricPlugin` audit:** Enforces `BIOMETRIC_STRONG` (Class 3 fingerprint only; Vivo V40 face sensor strength `4095` excluded), non-exportable `AndroidKeyStore` AES-256-GCM key with `setUserAuthenticationRequired(true)`, `setInvalidatedByBiometricEnrollment(true)`, and `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG)` (API 30+). Encrypts/decrypts strictly inside `BiometricPrompt.CryptoObject`; zeroes byte buffers in `finally`.
- **Minor non-blocking improvement noted:** `saveBlob()` in `PootuBiometricPlugin.java` uses `SharedPreferences.apply()` (async); changing to `.commit()` in a future update guarantees immediate durability before resolving.
- **No critical security, encryption, or data-integrity defects found.**

---

## 3. Physical-Device Verification on Vivo V40 (Android 16 / API 36)

### Device Protection & Permissions (`dumpsys` on both Debug & Signed Release APKs)
- **Permissions:** ONLY `com.pootu.vault.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`, `android.permission.USE_FINGERPRINT`, `android.permission.USE_BIOMETRIC`.
- **`INTERNET` permission:** **ABSENT** (offline `https://localhost/` asset serving confirmed working).
- **External storage / camera / location / contacts:** **ABSENT**.
- **Release package flags:** `[ HAS_CODE ALLOW_CLEAR_USER_DATA ]` — **`DEBUGGABLE` absent**, **`ALLOW_BACKUP` absent**.
- **Window flags:** `SECURE` (**`FLAG_SECURE`**), `adjust=resize`, **`EDGE_TO_EDGE_ENFORCED`** verified active.

### On-Device Measurements & Runtime Evidence
| Metric / Check | Result | Measured Evidence |
|---|---|---|
| Release APK cold startup (`am start -W`) | **PASS** | `TotalTime: 670 ms` (`WaitTime: 673 ms`), **0** startup errors in `logcat` |
| Argon2id Web Worker — Create Vault (`32 MiB, t=3, p=1`) | **PASS** | **`~344 ms`** (`11:36:29.915` worker load → `11:36:30.259` `vault.tmp` write) |
| Argon2id Web Worker — Unlock (`32 MiB, t=3, p=1`) | **PASS** | **`~369 ms`** (`11:39:22.466` worker load → `11:39:22.835` post-unlock stat) |
| Fingerprint enrollment + unlock (`BiometricPrompt` + Keystore) | **PASS** | Enrolled & verified on physical Vivo V40 sensor; `shared_prefs/pootu_bio_store.xml` held **only** `iv_b64` + `ct_b64` (zero plaintext password) |
| Re-enrollment rotation after different-vault restore | **PASS** | `pootu_bio_store.xml` rotated to brand-new IV (`uuInt7At0ZdBDY1c`) and ciphertext |
| App-private atomic storage | **PASS** | `files/pootu/vault.pootu` (`2,577 B`, `r3`, `rw-------`) + `vault.prev.pootu` (`2,337 B`, `r2`, `rw-------`) |
| Background auto-lock | **PASS** | `App paused` triggered immediate lock & `PootuFiles.cleanupExports()` |
| SAF picker lock suppression | **PASS** | `pickOpenFile` paused app ~84 s without locking out session |
| Manual device checks (user-confirmed) | **PASS** | `FLAG_SECURE` screenshot block, Recent Apps blank preview, edge-to-edge/keyboard/themes, Airplane Mode offline use, clipboard masking & manual clear, fingerprint cancel fallback |

### Real-World Finding During Testing
- **Android 16 MediaStore & `adb push`:** Files pushed via `adb push` into `/sdcard/Download/PootuTest/` did not appear in the SAF document picker until indexed with Android 16's modern `adb shell content call --uri content://media/ --method scan_file --arg <path>`. Normal user downloads/exports are indexed automatically.

### Unexecuted Optional Sub-Checks (Honest Disclosure)
- **Adding a brand-new fingerprint in Android Settings** to trigger live `KeyPermanentlyInvalidatedException` (skipped to avoid altering the user's enrolled fingerprints; covered by unit tests in `tests/biometricService.test.js`).
- **5-failed-touch biometric lockout** (not deliberately triggered on device; covered by mocked state-machine unit tests).
- **Device reboot → first fingerprint unlock** (standard Android requirement requires device PIN/pattern once after reboot before `BIOMETRIC_STRONG` unlocks).

---

## 4. Bidirectional Windows v1.0 ↔ Android v2.0 Compatibility

| Direction | Result | Evidence |
|---|---|---|
| **Windows → Android** | **PASS** | Generated synthetic `win-v1-interop.pootu` (`2,337 B`, `r2`, 5 entry types + `WinInteropProj` collection + `124 B` `.env` with UTF-8 BOM + CRLF + LF + Unicode `பூட்டு`). Restored on Vivo V40 via SAF picker using `Interop-Win-2026!`. |
| **Android → Windows** | **PASS** | User added new login entry **`Hell`** on Vivo V40 and exported `android-roundtrip.pootu` (`2,577 B`, `r3`). Pulled via ADB and decrypted on Windows: **same `vaultId` (`0214f4e4-5de4-4a67-8e2c-01d3b7f37754`)**, **`6` entries**, **`ENV_EXACT_BYTES_EQUAL: true (124 B)`** (BOM `EF BB BF`, CRLF, LF, Unicode `பூட்டு` all intact), **zero** biometric/Keystore data inside `.pootu`. |

---

## 5. Windows v1.0 Regression Check

- **Original Windows v1.0 artifact preserved untouched:** `D:\Pootu\release\Pootu-1.0.0-Portable.exe` (`92,819,720 B` / `88.52 MB`, SHA-256 `A345BECAEB8A610EE6BA37DFB2F880C97CA1C91FD7B50AF1170E8DEB340FD9D7`).
- **Isolated regression build (`release-regression-a5/`, deleted after verification):** `92,840,139 B` (`88.54 MB`, `+20 KB`); `app.asar` (165 files) contained **zero** `@capacitor`, `android`, or `signing.properties` files. *(One benign `electron-builder` walk log noted `duplicate dependency references: @capacitor/core@7.6.11`.)*
- **Electron `37.10.3` live E2E regression suite:** **PASS** (`window.require`/`window.process` absent, CSP blocks `fetch`, create `508 ms` / unlock `512 ms`, all 5 entry types, masking & reveal reset, clipboard copy & clear, search excludes secrets, `defaultAutoLockValue: "5"`, `overflowAt820: false`, lock-on-restart, tamper rejection preserving `.prev`). Zero desktop UI regressions confirmed in screenshots.

---

## 6. Signed Release APK Verification (`Pootu-2.0.0.apk`)

- **Path:** `D:\Pootu\release\Pootu-2.0.0.apk` *(gitignored)*
- **Exact size:** `3,429,120` bytes (**`3.27 MB`**)
- **SHA-256:** `CE2337C58575A5DCDECA3FC0EA0BFC7AA50120E98508DC936EB46C6F614C4236`
- **Application ID / Version:** `com.pootu.vault` · `versionName="2.0.0"` · `versionCode=2`
- **Supported Android versions:** `minSdkVersion=24` (Android 7.0+) · `targetSdkVersion=35` (Android 15, verified on Android 16 / API 36)
- **Signature (`apksigner verify --verbose --print-certs`):** **PASS (`Verifies`)** — APK Signature Scheme v2 `true`, **RSA 4096-bit**, DN `CN=Varunesh, OU=None, O=None, L=Salem, ST=TN, C=IN`, cert SHA-256 `5ad28808889debfd9bef16e061685cca808e226563b985450af9d51e4a29fbbc`.
- **Keystore hygiene:** `D:\Keys\pootu-release.jks` stored **outside Git**; `android/signing.properties` gitignored and never logged/committed.
- **APK contents check:** `kdf.worker-CoGKvzkd.js` bundled; **zero** `.pootu`, `.env`, `.jks`, `.keystore`, `signing.properties`, or `tests/` files inside.
- **Installed on Vivo V40:** Debug APK uninstalled (with user approval); signed `Pootu-2.0.0.apk` installed (`Success`) and cold-launched cleanly (`670 ms`, `SECURE` + `adjust=resize`, zero `logcat` errors).
