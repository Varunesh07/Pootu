# Pootu — Phase 5 Report: Local Audit, Windows Validation & Portable EXE Release

**Date:** 2026-12-25  
**Status:** COMPLETE — **v1.0.0 Portable EXE built, audited, and runtime-validated** (manual interactive OS-dialog & SmartScreen spot checks noted below)  
**Starting Commit (from Remote Agent):** `a32510c`  
**Environment:** Windows 11 Home Single Language (Build 26300), Ryzen 7 7435HS (8C/16T), 15.8 GB RAM, Node.js `v22.19.0`, npm `10.9.3`

---

## 1. Repository Synchronization & Branch Deviation Note

- Local `git status` was clean before synchronization; `git fetch origin` confirmed `origin/main` matched `a32510c` across 5 commits:
  - `9c54aef` `chore(phase-0): checkpoint Phase 0 spike, Windows v1.0 plan, and remote handoff`
  - `35dc570` `feat(phase-1): initialize app foundation, vault engine, auth UI, and atomic persistence`
  - `e46cfa1` `feat(phase-2): implement 5 entry types, collections, search, and CSPRNG generator`
  - `b71b0c2` `feat(phase-3): implement verbatim .env I/O, encrypted backup/restore, and SettingsView`
  - `a32510c` `feat(phase-4): add auto-lock, clipboard clear, shortcuts, hardened IPC, and Windows packaging`
- **Deviation noted:** The remote agent pushed Phases 1–4 directly to `main` rather than a separate development branch (note: `AGENTS.md` and `REMOTE_HANDOFF.md` explicitly instructed pushing to `origin/main`). History was **not** rewritten.
- Verified `ELECTRON_SKIP_BINARY_DOWNLOAD` is **unset** locally; `npm ci` downloaded and linked the real Electron `37.10.3` binary (`node_modules/electron/dist/electron.exe` present).

---

## 2. Bugs & Polish Issues Discovered During Local Audit and Fixed

Every defect below was discovered by inspecting the actual production source code and rendered screenshots, fixed cleanly, and verified with tests:

| # | File(s) | Severity | Issue Discovered | Fix Applied |
|---|---|---|---|---|
| 1 | `electron/main.cjs` | **Medium (Security/UX)** | `sanitizePrefs(null)` evaluated `Number(null)` → `0`, which matched `ALLOWED_LOCK_VALUES.has(0)` (`Never`), causing **new users to default to auto-lock = `Never`** instead of `5 minutes`! Caught while visually inspecting `05_settings_dark.png`. | Explicitly guard `undefined`, `null`, `''`, and booleans before parsing `Number(rawLock)`. Also applied same hardening to `src/core/validation.js` + added regression assertions in `tests/validation.test.js`. Verified `defaultAutoLockValue === "5"` in live Electron. |
| 2 | `src/vault/vaultEngine.js` | **Medium (Security/Reliability)** | `workerDeriver.terminate()` killed the Web Worker without rejecting pending promises (could hang UI if `lock()` happened mid-derivation). Additionally, an in-flight `save()` / `unlock()` / `create()` / `commitRestore()` finishing after `lock()` could re-populate `_payload` / `_activeBytes`. | Added `pending` map rejected on `terminate()` and monotonic `_sessionEpoch` guards across `create`, `unlock`, `save`, `commitRestore`, and `lock`. Added regression test in `tests/vaultEngine.test.js`. |
| 3 | `src/app/SessionContext.jsx` | **Medium (Security)** | React state setters after async `createVault` / `unlockVault` / `saveVault` / `commitBackupRestore` had no epoch check against concurrent `lockVault()`. | Added `sessionEpochRef` incremented on `lockVault()` so stale async completions never resurrect unlocked React state. |
| 4 | `electron/main.cjs` | **Low–Medium (Hardening)** | `assertTrustedSender` skipped origin check when `event.senderFrame?.url` was empty string; `fs.writeSync` did not loop on partial writes; `files:open` did not verify `stat.isFile()`. | Enforced `!url.startsWith('file://')`, added complete write loop before `fsyncSync`, added `stat.isFile()` check, and read initial theme synchronously to avoid white flash in dark mode. |
| 5 | `src/features/environment/envFileService.js` | **Low–Medium (Fidelity)** | `new TextDecoder('utf-8', { fatal: true })` strips a leading UTF-8 BOM by default (`ignoreBOM: false`). | Switched to `{ fatal: true, ignoreBOM: true }` so BOM-prefixed `.env` files round-trip byte-for-byte. Added regression test in `tests/envPreservation.test.js`. |
| 6 | `src/features/backup/RestoreConfirmDialog.jsx` | **Low (Hygiene)** | Backup password and validated state reset when `open` became `true`, not when closing (`open === false`). | Reset `password`, `showPassword`, `validated`, `error` whenever `open` changes (clears immediately on close). |
| 7 | `src/app/VaultWorkspace.jsx`, `src/features/entries/EntryEditor.jsx` | **Low–Medium (UX)** | Switching category/collection/entry/Settings while `EntryEditor` had unsaved edits silently discarded them. Empty filtered list lacked a quick reset button. | Added `editorDirtyRef` + `ConfirmDialog` guard on navigation away from dirty editor, plus **"Clear filters"** button when search/filter yields 0 results. |
| 8 | `src/app/theme.css`, `src/components/BrandMark.jsx`, `build/icon.ico` | **Polish** | `.input-group-password .input` used `padding-right: 40px` (tight against Show/Hide); `ப` text glyph looked boxy inside 26×26 teal mark; `vault.pootu` path broke mid-word; Windows `.exe` lacked custom icon. | Changed `padding-right` to `60px`; created inline SVG padlock `<BrandMark />` matching newly generated multi-res `build/icon.ico` (`16/32/48/64/256 px`); switched path wrapping to `overflow-wrap: anywhere; word-break: normal`. |

---

## 3. Automated Test, Build & Dependency Audit Results

- **Electron CJS syntax:** `node --check electron/main.cjs` & `node --check electron/preload.cjs` — **PASS**
- **Vitest (`npm test`):** **12 test files passed, 36 tests passed (0 failed)** in `2.14s`
  - Includes 2 new regression tests: `lock()` during in-flight `save()` (`tests/vaultEngine.test.js`) and UTF-8 BOM verbatim preservation (`tests/envPreservation.test.js`), plus `null`/`''`/`0` assertions on `sanitizePreferences` (`tests/validation.test.js`).
- **Vite production build (`npm run build`):** **PASS** in `1.23s`
  - `dist/index.html` `0.78 kB`
  - `dist/assets/kdf.worker-CoGKvzkd.js` `18.42 kB` (ES module Argon2id worker)
  - `dist/assets/index-cpgX0oMV.css` `14.04 kB`
  - `dist/assets/index--vut8prW.js` `346.23 kB`
- **Production runtime audit (`npm audit --omit=dev`):** **`found 0 vulnerabilities`** (`react`, `react-dom`, `@noble/hashes`, `@noble/ciphers` all clean).
- **Full dependency audit (`npm audit`, dev/build deps included):** **13 vulnerabilities** (8 moderate, 3 high, 2 critical) — **none** in runtime npm deps:
  - `electron@37.10.3` (high, direct devDep; fix requires breaking major jump to `electron@45.8.2` — **not** auto-forced). Mitigated in v1.0 by offline-only CSP (`connect-src 'none'`), `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, blocked popups/navigation/webviews, and zero untrusted remote content. Recommended as a scheduled maintenance bump in a future release.
  - `extract-zip` (transitive via `electron`), `tar` / `minimatch` / `semver` / `@electron/universal` / `app-builder-lib` / `dmg-builder` / `electron-builder-squirrel-windows` (build-time packaging only via `electron-builder@26.18.0`).
  - `vitest@3.2.7` / `tinypool` / `@vitest/mocker` (critical, test runner only — never packaged).

---

## 4. Native Electron 37 Runtime Validation Results

Executed inside the **real Electron `37.10.3` runtime** loading `electron/main.cjs` with an isolated temporary `userData` directory and synthetic credentials only (cleaned up afterward):

| Check | Result | Measured Details |
|---|---|---|
| Renderer isolation (`window.require`, `window.process`, `window.pootuAPI`) | **PASS** | `hasRequire: false`, `hasProcess: false`, `hasAPI: true` |
| CSP blocks outbound network (`fetch('https://example.com')`) | **PASS** | `cspBlocked: true` (`connect-src 'none'`) |
| First-launch Create Vault (real Argon2id ES module Web Worker) | **PASS** | Completed in **`412 ms`** (`32 MiB, t=3, p=1`) |
| Default inactivity auto-lock after fresh launch | **PASS** | `defaultAutoLockValue: "5"` (after fix #1) |
| Collection creation (`Personal App`) | **PASS** | Created & displayed with counts |
| All 5 entry types CRUD (`login`, `apiKey`, `environment`, `database`, `secureNote`) | **PASS** | Saved, listed, counted (incl. CRLF + Unicode `பூட்டு` `.env`) |
| Secrets masked by default & reveal resets on entry switch | **PASS** | `loginMaskedByDefault: true`, `revealResetsOnSwitch: true` |
| Real Windows clipboard copy & manual **Clear clipboard** | **PASS** | `matchedCopied: true`, `clearedEmpty: true` |
| In-memory search excludes secrets, matches provider | **PASS** | `secretHiddenInSearch: true`, `providerFoundInSearch: true` |
| Window resize to minimum `820×560` | **PASS** | `overflowAt820: false` |
| Manual Lock removes all secrets/titles/collections from DOM | **PASS** | `zeroSecretsWhileLocked: true` |
| Incorrect master password rejected | **PASS** | `wrongPasswordRejected: true` |
| Unlock with valid master password (Web Worker) | **PASS** | Completed in **`250 ms`** |
| Disk persistence (`vault.pootu`, `vault.prev.pootu`, `preferences.json`) | **PASS** | `2,269 B` encrypted, `.prev` exists, zero plaintext leaks, prefs contain only non-secret keys |
| Lock on reload/restart | **PASS** | `lockOnRestart: true` |
| Tamper rejection (last byte flipped) preserves `vault.prev.pootu` | **PASS** | `tamperRejected: true`, `prevIntactAfterTamper: true` |

### Not Automated / Recommended Manual User Spot Checks

To avoid misreporting unexecuted checks as passed, the following interactive OS-level actions were **not** driven by UI automation and are recommended for a quick manual pass before storing real secrets:

1. Clicking through the native **Windows Open/Save dialog** popups for `.pootu` backup export/restore and `.env` import/export (including confirming the plaintext `.env` warning dialog visually).
2. Launching with Wi-Fi / Ethernet physically disconnected (CSP `connect-src 'none'` is already verified).
3. Verifying Windows Defender SmartScreen *"Unknown publisher"* flow on first launch of the unsigned portable `.exe`.

---

## 5. Screenshots Captured (Synthetic Data Only)

Saved under `docs/reports/screenshots/`:

- `01_create_vault_light.png` — First launch Create Vault (light theme, padlock mark, irreversible-loss warning)
- `02_workspace_light.png` — Main desktop 3-pane workspace (light theme, all 5 entry types, masked password)
- `03_env_revealed_dark.png` — Revealed verbatim `.env` with Unicode `பூட்டு` (dark theme)
- `04_generator_dark.png` — CSPRNG Password Generator modal (dark theme)
- `05_settings_dark.png` — Settings view (default `5 minutes` auto-lock, vault identity/revision, backup & restore)
- `06_resize_820x560_dark.png` — Compact layout at minimum window size `820×560` (zero horizontal overflow)
- `07_unlock_screen_dark.png` — Locked state with zero secret content rendered & clean path wrapping

---

## 6. Packaged Windows Portable Executable Validation

Built via `powershell -ExecutionPolicy Bypass -File scripts/build-win.ps1` using `D:\Caches\{npm,electron,electron-builder}`:

- **Artifact:** `D:\Pootu\release\Pootu-1.0.0-Portable.exe` *(excluded from Git by `.gitignore`)*
- **Exact size:** `92,819,720` bytes (**`88.52 MB`**)
- **SHA-256:** `A345BECAEB8A610EE6BA37DFB2F880C97CA1C91FD7B50AF1170E8DEB340FD9D7`
- **PE metadata:**
  - `ProductName`: `Pootu`
  - `FileVersion` / `ProductVersion`: `1.0.0`
  - `FileDescription`: `Pootu (பூட்டு) — Personal offline-first password and developer secrets vault for Windows`
  - Custom icon: `build/icon.ico` (16/32/48/64/256 px teal padlock)
- **`app.asar` audit:** 152 files total; top entries `['node_modules', 'build', 'dist', 'electron', 'package.json']`; **zero** `tests/`, `docs/`, `spikes/`, `scripts/`, `@capacitor`, `.env`, `.pootu`, or keystore files bundled.
- **Standalone launch test outside repository:**
  - Copied `.exe` to `%TEMP%\pootu-portable-smoke2\Pootu-1.0.0-Portable.exe` and launched.
  - Self-extracted cleanly in ~8 s to `%TEMP%\3NydLpKJjIerd66UM9xDA8W9AoU\Pootu.exe`.
  - Window appeared (`MainWindowTitle='Pootu'`, `Responding=True`, 4 Electron processes).
  - **Zero** extra files created beside the portable `.exe`.
  - Electron created its persistent profile directory at `C:\Users\S VARUNESH\AppData\Roaming\Pootu\` (`%APPDATA%\Pootu\`). No vault file created yet so your first real launch starts cleanly on the Create Vault screen.
- **SmartScreen note:** Unsigned (`win.signExecutable: false`). Windows SmartScreen may show an *"Unknown publisher"* warning until signed with a paid code-signing certificate.
