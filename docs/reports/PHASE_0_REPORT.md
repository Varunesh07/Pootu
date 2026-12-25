# Pootu — Phase 0 Report: Toolchain Setup & Feasibility Gate

**Date:** 2026-12-25  
**Status:** COMPLETE (desktop/build/crypto verified; physical Vivo V40 runtime checks **PENDING** — phone not attached)  
**Scope Executed:** Phase 0 only (no production app code created).

---

## 1. Summary

Phase 0 validated the approved architecture end-to-end with a disposable pure-JavaScript spike in [spikes/phase0/](file:///d:/Pootu/spikes/phase0/):

- **Temurin JDK 21** and **Android SDK command-line tools** (`platform-tools`, `platforms;android-35`, `build-tools;35.0.0`, plus auto-installed `build-tools;34.0.0`) are installed on `D:` with **no** Android Studio, emulator, Flutter, Rust, or MSVC installed.
- **Global environment untouched:** User `JAVA_HOME` (`D:\GridSense\jdk11`) and `~/.gradle/gradle.properties` (`D:/IntelliJ IDEA 2026.2.1/jbr`, JDK 25) were NOT modified. Project builds isolate Gradle with `GRADLE_USER_HOME=D:\Caches\gradle` and `org.gradle.java.home=D:/Java/jdk-21`.
- **Both native targets built cleanly:**
  - Windows portable `.exe` (**92.51 MB**) — built without MSVC/Rust.
  - Capacitor 7 Android debug APK (**4.1 MB**) — built with JDK 21 + Gradle 8.11.1.
- **Crypto, tamper detection, Web Worker, CSP offline blocking, context isolation, and atomic write-failure rollback** all passed on Node 22 and inside real Electron 37.10.3.
- **Pending:** Vivo V40 was not connected (`adb devices` empty), so Android WebView runtime checks (Argon2id mobile timing, Web Worker execution on device, and `Directory.Data` persistence) remain pending until the phone is attached or the debug APK is sideloaded.

---

## 2. Installed Toolchains & Disk Usage

| Location | Size (MB) | Contents |
|---|---:|---|
| `D:\Java\jdk-21` | 328.5 | Eclipse Temurin OpenJDK `21.0.13.1` LTS |
| `D:\Android\Sdk` | 561.2 | `cmdline-tools;latest`, `platform-tools` (`adb` 1.0.41 / 37.0.3), `platforms;android-35`, `build-tools;35.0.0`, `build-tools;34.0.0` (auto-installed by AGP) |
| `D:\Caches\gradle` | 1,370.8 | Gradle 8.11.1 distribution + Android dependency cache |
| `D:\Caches\npm` | 218.2 | npm package cache |
| `D:\Caches\electron-builder` | 15.4 | 7zip / NSIS portable packager cache |
| `D:\Caches\android` | 6.7 | Android SDK user cache |
| `D:\Caches\electron` | 0.0 | (Electron zip cached under system/temp default by `electron-builder`; will verify `ELECTRON_CACHE` / `electron_config_cache` in Phase 1) |
| `spikes\phase0\node_modules` | 451.5 | Disposable spike dependencies |
| `spikes\phase0\release` | 435.2 | Unpacked Electron + portable `.exe` |
| `spikes\phase0\android\app\build` | 25.2 | Debug APK build outputs |

- **Drive free space after Phase 0:**
  - `D:` **78.42 GB free** (was 81.93 GB → **~3.51 GB net used**)
  - `C:` **20.49 GB free** (was 20.73 GB → **~0.24 GB delta**)

### Verified Dependency Versions & Licenses (All MIT)

| Package | Version | License |
|---|---|---|
| `@noble/hashes` | `2.5.1` | MIT |
| `@noble/ciphers` | `2.5.0` | MIT |
| `@capacitor/core` | `7.6.11` | MIT |
| `@capacitor/app` | `7.1.2` | MIT |
| `@capacitor/filesystem` | `7.1.9` | MIT |
| `react` | `19.3.1` | MIT |
| `react-dom` | `19.3.1` | MIT |
| `vite` | `6.4.6` | MIT |
| `electron` | `37.10.3` | MIT |
| `electron-builder` | `26.18.0` | MIT |

---

## 3. Validation Results (Items 1–10)

| # | Check | Platform | Result | Details |
|---|---|---|---|---|
| 1 | Android APK compilation | Windows → Android | **PASS** | `app-debug.apk` (4.1 MB, SHA-256: `CF0EA374E4BEB9F927F34490C3E45E20A43849CF2C15EA0C25AD67E154F4B4AE`). Built in 5m 37s cold cache. Confirmed `assets/public/assets/kdf.worker-XNydY1cn.js` bundled in APK. |
| 2 | Windows portable EXE compilation | Windows x64 | **PASS** | `PootuPhase0Spike-0.0.1-Portable.exe` (92.51 MB, SHA-256: `E4B3D0D1B8DF70D88388972174B18F9C5CDE4B9B36DB27D66B191E440BC2C70E`). Built in 3m 41s with zero MSVC/Rust. |
| 3 | Argon2id performance | Node 22 / Electron 37 / Vivo V40 | **PARTIAL (Vivo pending)** | Node 22 Ryzen 7 7435HS: `16 MiB,t=3`: 177.0 ms · **`32 MiB,t=3`: 360.4 ms** · `64 MiB,t=2`: 469.4 ms · `64 MiB,t=3`: 722.1 ms. Electron Worker `32 MiB,t=3`: 493.6 ms (enc) / 441.1 ms (dec). Vivo V40: **PENDING**. |
| 4 | Encryption & decryption | Node 22 & Electron 37 | **PASS** | `.pootu` binary envelope (`POOTU` + version `0x01` + uint32 headerLen + JSON KDF header + XChaCha20-Poly1305 ciphertext/tag). Zero plaintext leaks of dummy secrets/titles/collections/Unicode. |
| 5 | Incorrect-password rejection | Node 22 & Electron 37 | **PASS** | Rejected cleanly with `DECRYPTION_FAILED_WRONG_PASSWORD_OR_TAMPERED`. |
| 6 | Encrypted-file tamper detection | Node 22 & Electron 37 | **PASS** | Ciphertext bit-flip, header/AAD edit (`t: 3 -> 2`), truncation, invalid magic, and excessive KDF memory (`4 GiB`) all rejected prior to or during auth. |
| 7 | Cross-platform vault compatibility | Node 22 ↔ Electron; Android pending | **PARTIAL** | Binary/base64 round-trip identical across Node & Electron JS engine. Same pure-JS bundle verified inside APK (`assets/public/`). Physical Android round-trip: **PENDING** (device not connected). |
| 8 | Web Worker execution | Electron 37 / Android pending | **PARTIAL** | Electron 37 `file://` origin executed ES module `kdf.worker.js` cleanly with zero errors. Android WebView runtime: **PENDING** (confirmed worker JS is bundled in APK). |
| 9 | Local file persistence & safe replacement | Node 22 & Electron 37 | **PASS** | Temp write → `fsync` → read-back byte verify → copy previous vault to `.prev` → `rename`. Simulated truncated temp write threw `ATOMIC_VERIFY_FAILED`, cleaned up `.tmp`, and preserved revision 1 intact. |
| 10 | Basic offline functionality | Electron 37 | **PASS** | `fetch('https://example.com')` blocked by strict CSP `connect-src 'none'`. Zero runtime network calls. |

### Electron Security Check (Headless Electron 37.10.3)

- `typeof window.require !== 'undefined'` → **`false`**
- `typeof window.process !== 'undefined'` → **`false`**
- `typeof window.pootuSpike === 'object'` → **`true`** (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`)
- `fetch('https://example.com')` → **blocked by CSP (`connect-src 'none'`)**
- Navigation & popup attempts blocked (`will-navigate` + `setWindowOpenHandler`)
- Test vault files written to `%APPDATA%\Electron\spike-headless.*` and deleted immediately after verification.

---

## 4. Technical Findings & Adjustments for Phase 1

1. **`capacitor.config.json` instead of `.js`:** Because `package.json` uses `"type": "module"`, Capacitor 7 CLI rejected an ESM `capacitor.config.js` (`Missing appId`). Using `capacitor.config.json` fixed it immediately.
2. **Move `@capacitor/cli` and `@capacitor/android` to `devDependencies`:** Keeping them in `dependencies` caused `electron-builder` to scan Capacitor CLI tooling and emit duplicate-dependency warnings. Moving them to `devDependencies` keeps the Windows portable `.exe` leaner and cleaner.
3. **`signExecutable: false` (instead of `signAndEditExecutable: false`):** `electron-builder` 26.18.0 noted that `signExecutable: false` skips code signing while still applying custom app icon/version metadata.
4. **Gradle isolation works cleanly:** Setting `GRADLE_USER_HOME=D:\Caches\gradle` + project-local `android/gradle.properties` (`org.gradle.java.home=D:/Java/jdk-21`) completely bypassed the global JDK 25 config without modifying it.
5. **Default Argon2id parameters:** Start with **`m = 32768` (32 MiB), `t = 3`, `p = 1`** (~360–495 ms on laptop in pure JS/Worker). Will confirm exact latency on Vivo V40 once attached (can tune `t` or `m` if mobile exceeds ~1.5 s).
6. **Electron cache env var:** In Phase 1 scripts, also set `electron_config_cache=D:\Caches\electron` alongside `ELECTRON_CACHE` so Electron zip downloads stay strictly on `D:`.
7. **Deprecated `console-message` event signature:** Electron 37 emits a deprecation warning for positional args in `console-message`; harmless in spike, use object param if needed in Phase 1.
8. **Minor npm note:** Capacitor 7 `@capacitor/filesystem` Kotlin compilation emitted 4 harmless upstream deprecation/nullability warnings (non-blocking, build succeeded).
9. **Spike cleanup:** Remove `spikes/phase0/` during Phase 1 initialization after porting `format.js` / `vaultEngine.js` / `kdf.worker.js`.

---

## 5. Vivo V40 USB Debugging Instructions (For On-Device Testing)

When you're ready to verify the Android APK on your physical Vivo V40:

1. On the Vivo V40: **Settings → About phone → Software information → tap *Build number* 7 times** to enable Developer options.
2. Go to **Settings → System → Developer options → enable *USB debugging***.
3. Connect the phone to the laptop with a **data-capable USB cable** (set USB mode to *File Transfer / MTP* if prompted).
4. Unlock the phone and tap **Allow** on the *"Allow USB debugging?"* prompt (tick *Always allow from this computer* if desired).
5. We'll run `D:\Android\Sdk\platform-tools\adb.exe devices` to verify it appears as `device`, install `app-debug.apk`, and capture Argon2id timings + Web Worker + `Directory.Data` persistence results.

*(Alternative without USB: copy `D:\Pootu\spikes\phase0\android\app\build\outputs\apk\debug\app-debug.apk` to the phone, enable "Install unknown apps", tap to install, and run "Run Spike Checks" + "Benchmark Argon2id".)*

---

## 6. Unresolved Issues & Blockers

- **Non-blocking:** Physical Vivo V40 not yet connected for runtime timing/WebView verification (`adb devices` empty). Can be checked anytime before/during Phase 1 or Phase 5.
- **Non-blocking:** `sdkmanager` printed a deprecation notice recommending the new `android` CLI; it functioned normally for all SDK installs.
- **Note for Phase 4:** Still need to pick/verify the Capacitor 7 SAF file-picker plugin (or tiny local Java plugin) for arbitrary `.pootu`/`.env` selection without broad storage permissions.

---

## 7. Confirmed Final Technology Stack

- **Shared UI & Logic:** React `19.3.1` + Vite `6.4.6` + **JavaScript (`.js`/`.jsx`)** (per user preference)
- **Vault Format & Crypto:** Single versioned `.pootu` binary envelope · `@noble/hashes` `2.5.1` (Argon2id in Web Worker) · `@noble/ciphers` `2.5.0` (XChaCha20-Poly1305, AAD-authenticated header)
- **Windows Packaging:** Electron `37.10.3` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`) + `electron-builder` `26.18.0` portable `x64` `.exe` · persistent vault in `%APPDATA%\Pootu\`
- **Android Packaging:** Capacitor 7 (`@capacitor/core` `7.6.11`, `@capacitor/app` `7.1.2`, `@capacitor/filesystem` `7.1.9`) · JDK `21.0.13.1` (`D:\Java\jdk-21`) · Android SDK API 35 (`D:\Android\Sdk`) · Gradle `8.11.1` (`D:\Caches\gradle`)

---

## 8. Revised Time Estimate for Remaining Phases

Because SDKs, Gradle 8.11.1, and Electron binaries are now **fully downloaded and cached on `D:`**, subsequent builds will be much faster (~15–45 s for Android, ~30–60 s for Windows portable):

| Phase | Remaining Estimate | Notes |
|---|---:|---|
| Phase 1 | 1.25–1.75 h | Reuse verified `format.js`, `kdf.worker.js`, `vaultEngine.js`, and atomic IPC from Phase 0 spike |
| Phase 2 | 1.5–2.0 h | All 5 entry types CRUD, collections, search, reveal/copy, password generator |
| Phase 3 | 1.0–1.5 h | `.env` verbatim import/export, backup/restore & revision warnings |
| Phase 4 | 1.0 h | Native Electron dialogs, Android SAF picker/share, `FLAG_SECURE`, `EXTRA_IS_SENSITIVE`, auto-lock |
| Phase 5 | 1.25–1.75 h | Full test checklist, Vivo V40 testing, local release keystore signing, final APK + portable `.exe`, docs |
| **Total Remaining** | **6.0–8.0 h** | Comfortable inside one focused development day |

---

## 9. Next Step

**Phase 0 is complete. Stopping here per protocol.**  
Please confirm approval to begin **Phase 1** (and optionally let me know if your Vivo V40 is ready to connect for the spike benchmark).
