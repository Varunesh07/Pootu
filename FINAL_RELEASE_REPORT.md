# Pootu (பூட்டு) v1.0.0 — Final Release Report

**Release Date:** 2026-12-25  
**Target Platform:** Windows 10/11 (`x64`, standalone portable `.exe`)  
**Status:** Ready for personal review & manual spot checks *(no GitHub release/tag published yet per instructions)*

---

## 1. Deliverable Summary

| Item | Value |
|---|---|
| Executable | `D:\Pootu\release\Pootu-1.0.0-Portable.exe` *(not committed to Git)* |
| File Size | **88.52 MB** (`92,819,720` bytes) |
| SHA-256 | `A345BECAEB8A610EE6BA37DFB2F880C97CA1C91FD7B50AF1170E8DEB340FD9D7` |
| Signing Status | Unsigned (`win.signExecutable: false`) — Windows SmartScreen warning expected on first run |
| Vault Storage Path | `%APPDATA%\Pootu\vault.pootu` (+ `vault.prev.pootu`, non-secret `preferences.json`) |
| Crypto Format | `.pootu` v1 · Argon2id (`32 MiB, t=3, p=1`, ES module Web Worker) + XChaCha20-Poly1305 (AAD header) |
| Runtime Dependencies | `react@19.3.1`, `react-dom@19.3.1`, `@noble/hashes@2.5.1`, `@noble/ciphers@2.5.0` (all MIT) |
| Runtime Audit | **`npm audit --omit=dev`: 0 vulnerabilities** |

---

## 2. Final Feature Inventory (`F01`–`F11`)

| ID | Feature | Status |
|---|---|---|
| `F01` | Create & unlock vault (strength guidance, irreversible-loss warning, lock on restart) | **Implemented & verified** |
| `F02` | Website credentials (`login`: URL, username, password, notes) | **Implemented & verified** |
| `F03` | API keys (`apiKey`: provider, key, notes) | **Implemented & verified** |
| `F04` | Environment files (`environment`: verbatim `.env` text, CRLF/LF/BOM/Unicode, plaintext Git warning on export) | **Implemented & verified** *(manual OS dialog click recommended)* |
| `F05` | Database credentials (`database`: engine, host, port, db, user, password, URI — all optional except title) | **Implemented & verified** |
| `F06` | Secure notes (`secureNote`: recovery codes, SSH key text, arbitrary secrets) | **Implemented & verified** |
| `F07` | Project collections (create/rename/delete defaulting to Move to Uncategorized) | **Implemented & verified** |
| `F08` | In-memory search (title, API key provider, collection name only; unlocked only) | **Implemented & verified** |
| `F09` | CSPRNG password generator (`crypto.getRandomValues`, rejection sampling, length 8–128) | **Implemented & verified** |
| `F10` | Manual lock (`Ctrl+L`), inactivity auto-lock (default **5 min**, dialog-suppressed), lock on restart | **Implemented & verified** |
| `F11` | Portable encrypted `.pootu` backup & explicit-replacement restore with identity/revision warnings | **Implemented & verified** *(manual OS dialog click recommended)* |

*Deferred post-v1.0:* Android app & Capacitor integration, Android background lock, master-password change UI, automatic clipboard clearing (manual **Clear clipboard** button retained).

---

## 3. Verification & Quality Summary

- **Unit & Integration Tests:** **12 test files / 36 tests passed (0 failed)** in `2.14s` (Vitest `3.2.7`).
- **Native Electron `37.10.3` E2E Harness:** **All automated checks passed** — sandbox/contextIsolation/CSP isolation, Web Worker Argon2id (`412 ms` create / `250 ms` unlock), all 5 entry types, default masking & reveal reset, real Windows clipboard copy & clear, search excluding secrets, `820×560` resize with zero overflow, lock-on-restart, wrong-password rejection, tamper rejection preserving `vault.prev.pootu`, zero plaintext leaks in saved `.pootu` bytes, and default `5 minutes` auto-lock.
- **Packaged Executable Audit:** `app.asar` contains only `node_modules`, `build/icon.ico`, `dist`, `electron`, and `package.json` (zero tests, docs, spikes, scripts, or Capacitor). Standalone launch from `%TEMP%` succeeded, extracted to `%TEMP%`, wrote zero files beside the `.exe`, and used `%APPDATA%\Pootu\`.
- **Bugs Found & Fixed in Phase 5 Audit:** 8 issues resolved — notably the default auto-lock `Number(null) === 0` (`Never`) bug, `workerDeriver.terminate()` pending-promise hang, async `lock()` race re-population guards, `fs.writeSync` full-write loop, empty-origin IPC check, `.env` UTF-8 BOM preservation, dirty-editor navigation guard, and custom SVG/ICO padlock icon + CSS polish.
- **Full details & screenshots:** See [PHASE_5_REPORT.md](./docs/reports/PHASE_5_REPORT.md) and `docs/reports/screenshots/`.

---

## 4. Known Limitations & Maintenance Notes

1. **Unsigned Windows executable:** Windows SmartScreen will display an *"Unknown publisher"* warning unless signed with a code-signing certificate.
2. **Not independently security-audited:** Personal-use tool. Keep independent encrypted backups of important credentials and avoid using on malware-compromised machines.
3. **Electron major upgrade advisory:** `npm audit` (full, devDeps included) flags `electron@37.10.3` (high, major bump suggested to `45.x`), `electron-builder` transitive deps (`tar`, `minimatch`, etc.), and `vitest@3.2.7`/`tinypool` (critical, test runner only). Runtime `npm audit --omit=dev` has **0 vulnerabilities**. Offline-only CSP (`connect-src 'none'`) and strict sandboxing mitigate Electron renderer exposure for v1.0; schedule an Electron upgrade during post-v1.0 maintenance.
4. **Manual OS dialog checks:** Native Windows Open/Save dialogs (`.pootu` and `.env`), physical network-off launch, and SmartScreen confirmation should be spot-checked manually once before storing real secrets.
5. **No password change UI yet:** To change your master password in v1.0, create a new vault.

---

## 5. Backup, Recovery & Rebuild

- **Backup:** Settings → **Export encrypted backup (.pootu)** → store outside the primary laptop.
- **Recovery:** Retain `%APPDATA%\Pootu\vault.prev.pootu` (auto-rotated on every save) or restore any exported `.pootu` backup via Settings → **Restore from backup (.pootu)**.
- **Rebuild locally:**
  ```powershell
  npm ci
  npm test
  powershell -ExecutionPolicy Bypass -File scripts/build-win.ps1
  ```

---

## 6. Future Android Extension Path

All pure crypto, binary envelope encoding, validation, search, password generation, and entry/collection services live under `src/core/`, `src/vault/`, and `src/features/` with zero Electron or Node imports. Adding Android later only requires:
1. Adding a Capacitor 7 adapter under `src/platform/` implementing the same `storage`, `files`, `clipboard`, and `preferences` contract (reusing preserved SDKs on `D:\Java\jdk-21` and `D:\Android\Sdk` plus `spikes/phase0/` findings).
2. Adding Android `FLAG_SECURE`, `EXTRA_IS_SENSITIVE`, and SAF file-picker suppression around `appStateChange`.
3. Building & signing with a local release keystore stored strictly outside Git.
