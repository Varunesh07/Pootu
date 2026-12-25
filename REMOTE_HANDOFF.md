# REMOTE_HANDOFF.md — Pootu v1.0 (Windows-Only) Cloud Agent Handoff

This document contains everything a fresh **Antigravity Remote Agent** needs to execute **Phases 1–4** of Pootu v1.0 overnight without access to the prior local conversation.

Read alongside [AGENTS.md](./AGENTS.md), [POOTU_PROJECT_PLAN.md](./POOTU_PROJECT_PLAN.md), [PHASE_WISE_IMPLEMENTATION_PLAN.md](./PHASE_WISE_IMPLEMENTATION_PLAN.md), and [docs/reports/PHASE_0_REPORT.md](./docs/reports/PHASE_0_REPORT.md).

---

## 1. Current Implementation Status

- **Phase 0:** **COMPLETE** (verified locally on Windows 11 laptop, 2026-12-25).
- **Production app (`src/`, `electron/`, root `package.json`):** **NOT YET INITIALIZED.**
- **Scope pivot:** v1.0 is now **Windows-only desktop (Electron portable `.exe`)**. Android support is deferred to a future release (do **not** integrate Capacitor in v1.0; keep `src/platform/` decoupled so Android drops in later).
- **Your assignment:** Execute **Phases 1, 2, 3, and 4** cleanly on branch `main`, then commit and push to `origin/main`. **STOP after Phase 4.** Phase 5 (Windows runtime testing & portable `.exe` build) will run locally on the user's Windows laptop.

---

## 2. Phase 0 Findings & Verified Test Results

Validated in [spikes/phase0/](./spikes/phase0/) (pure JavaScript, dummy credentials only):

- **Node 22 crypto/tamper/atomic-save script (`spikes/phase0/tests/spike-verify.mjs`):** ALL PASS
  - Round-trip `.pootu` encrypt/decrypt + zero plaintext leaks (checked dummy password, API key, collection name, title, Unicode `பூட்டு`).
  - Incorrect password rejected (`DECRYPTION_FAILED_WRONG_PASSWORD_OR_TAMPERED`).
  - Single-bit ciphertext tampering rejected.
  - Header/AAD tampering (`t: 3 -> 2`) rejected.
  - Truncated file & invalid magic bytes rejected.
  - Excessive KDF memory param (`4 GiB`) rejected *before* allocating Argon2id memory.
  - Cross-platform binary/base64 round trip passed.
  - Atomic write (`tmp → fsync → read-back byte verify → copy .prev → rename`), simulated truncated-write rollback (`ATOMIC_VERIFY_FAILED`, `.tmp` removed, rev 1 preserved), and `.prev` recovery passed.
- **Real headless Electron `37.10.3` runtime check (`spikes/phase0/electron/verify-headless.cjs`):** PASS
  - `window.require` = `false`, `window.process` = `false`, `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, minimal `window.pootuSpike` bridge = `true`.
  - `fetch('https://example.com')` **blocked** by CSP `connect-src 'none'`.
  - ES module Web Worker (`kdf.worker.js`) ran Argon2id cleanly from `file://` origin (`493.6 ms` enc, `441.1 ms` dec at `32 MiB, t=3, p=1`).
  - Atomic save to `%APPDATA%\Electron\` + reload match passed.
- **Build smoke tests (local Windows laptop):**
  - Windows portable `.exe`: `PootuPhase0Spike-0.0.1-Portable.exe` (**92.51 MB**) built with **zero MSVC/Rust**.
  - Android debug APK (preserved historical spike): `app-debug.apk` (**4.1 MB**) built with Temurin JDK 21 + Gradle 8.11.1 + API 35. *(No physical Vivo V40 device was attached; deferred with Android.)*
- **Argon2id Benchmark (Node 22, Ryzen 7 7435HS, 15.8 GB RAM):**
  - `m=16384` (16 MiB), `t=3`, `p=1` → `177.0 ms`
  - **`m=32768` (32 MiB), `t=3`, `p=1` → `360.4 ms`** *(selected default)*
  - `m=65536` (64 MiB), `t=2`, `p=1` → `469.4 ms`
  - `m=65536` (64 MiB), `t=3`, `p=1` → `722.1 ms`

---

## 3. Existing Files & Reusable Phase 0 Spike Components

| Path | Purpose | Reuse in Phase 1? |
|---|---|---|
| `spikes/phase0/src/vault/format.js` | Binary `.pootu` header encode/decode, AAD prefix, KDF bounds validation, base64 helpers | **Yes — copy/adapt to `src/vault/format.js`** |
| `spikes/phase0/src/vault/kdf.worker.js` | ES module Web Worker running `@noble/hashes/argon2.js` | **Yes — copy/adapt to `src/vault/kdf.worker.js`** |
| `spikes/phase0/src/vault/vaultEngine.js` | Argon2id + XChaCha20-Poly1305 encrypt/decrypt with worker + sync fallback | **Yes — evolve into full `src/vault/vaultEngine.js` with mutex & key lifecycle** |
| `spikes/phase0/electron/main.cjs` | Hardened Electron window, CSP/navigation blocking, atomic `userData` save | **Yes — evolve into `electron/main.cjs` with dialogs & clipboard IPC** |
| `spikes/phase0/electron/preload.cjs` | Minimal `contextBridge` IPC surface | **Yes — evolve into `electron/preload.cjs`** |
| `spikes/phase0/tests/spike-verify.mjs` | Crypto/tamper/atomic-save test cases | Port scenarios into Vitest tests under `tests/` |
| `spikes/phase0/android/` & `capacitor.config.json` | Historical Android Capacitor 7 spike | **Keep untouched — do NOT copy into root v1.0** |

*Validated package versions (all MIT):* `@noble/hashes@^2.5.1`, `@noble/ciphers@^2.5.0`, `react@^19.3.1`, `react-dom@^19.3.1`, `vite@^6.4.6`, `electron@^37.10.3`, `electron-builder@^26.18.0`.

---

## 4. Validated File Format & Crypto Parameters

- **Extension:** `.pootu`
- **Binary layout:**
  - Bytes `0..4`: ASCII magic `POOTU` (`0x50 0x4f 0x4f 0x54 0x55`)
  - Byte `5`: format version `0x01`
  - Bytes `6..9`: header JSON length, uint32 little-endian
  - Bytes `10..(10 + headerLen - 1)`: UTF-8 JSON header:
    ```json
    {
      "kdf": "argon2id",
      "m": 32768,
      "t": 3,
      "p": 1,
      "saltB64": "<16 random bytes>",
      "cipher": "xchacha20-poly1305",
      "nonceB64": "<24 random bytes>"
    }
    ```
  - Remaining bytes: `XChaCha20-Poly1305` ciphertext + 16-byte authentication tag
- **AAD:** exact bytes `0..(10 + headerLen)` (authenticates magic, version, header length, and all KDF/cipher metadata).
- **Decrypted payload JSON:**
  ```json
  {
    "formatVersion": 1,
    "vaultId": "<crypto.randomUUID()>",
    "revision": 1,
    "createdAt": "<ISO-8601>",
    "updatedAt": "<ISO-8601>",
    "collections": [{ "id": "...", "name": "...", "createdAt": "...", "updatedAt": "..." }],
    "entries": [{ "id": "...", "collectionId": null, "type": "login|apiKey|environment|database|secureNote", "title": "...", "fields": {}, "notes": "...", "createdAt": "...", "updatedAt": "..." }]
  }
  ```
- **Bounds enforced before Argon2id runs:** `m ∈ [8192, 262144]` KiB, `t ∈ [1, 10]`, `p ∈ [1, 4]`, `saltLen === 16`, `nonceLen === 24`, max header `4096 B`, max vault `16 MiB`.

---

## 5. Known Technical Decisions, Bugs & Workarounds

1. **`signExecutable: false` (Electron Builder 26):** Use `win.signExecutable: false` instead of `signAndEditExecutable: false` so icons/metadata still apply when skipping code signing.
2. **Never store vault next to `process.execPath`:** Windows `portable` `.exe` extracts into a temp directory each run. Always use `app.getPath('userData')` (`%APPDATA%\Pootu\`).
3. **Vite worker bundling:** Set `base: './'` and `worker: { format: 'es' }` in `vite.config.js` so `kdf.worker.js` resolves properly under Electron's `file://` origin.
4. **CSP must allow `worker-src 'self' blob:`** while keeping `connect-src 'none'` to block outbound network requests.
5. **No `console-message` positional args in Electron 37:** Deprecation warning if used; avoid or use event object param.
6. **ESM + Noble v2:** Always use `.js` subpath imports (`@noble/hashes/argon2.js`, `@noble/ciphers/chacha.js`, `@noble/ciphers/utils.js`).
7. **Dialog auto-lock race:** Suppress inactivity auto-lock via a counter (`try/finally`) while native Open/Save dialogs are open so the user is never locked out mid-import/export.
8. **No Capacitor in root `package.json`:** Keeps `electron-builder` clean and avoids scanning Android CLI packages.
9. **Master-password change UI & auto clipboard clearing:** Explicitly deferred per user decision. Retain manual "Clear clipboard" button.
10. **`.gitignore`:** Root `.gitignore` excludes `node_modules/`, `dist/`, `release/`, `*.exe`, `*.apk`, `*.pootu` (except `!tests/fixtures/*.pootu`), real `.env*`, keystores, and Android generated caches.

---

## 6. Local Environment Details (User's Windows Laptop — for Phase 5 Scripts)

- OS: Windows 11 Home Single Language (Build 26300), Ryzen 7 7435HS, 15.8 GB RAM
- Node `v22.19.0`, npm `10.9.3`, Git `2.51.0.windows.1`
- Disk space: `C:` ~20.49 GB free (keep clean), **`D:` ~78.42 GB free**
- D:-drive caches (for `scripts/build-win.ps1`):
  - `npm_config_cache = D:\Caches\npm`
  - `ELECTRON_CACHE = D:\Caches\electron`
  - `electron_config_cache = D:\Caches\electron`
  - `ELECTRON_BUILDER_CACHE = D:\Caches\electron-builder`
- Preserved Android tools (do not modify/uninstall): `D:\Java\jdk-21`, `D:\Android\Sdk`, `D:\Caches\gradle`

---

## 7. Installing & Testing in a Fresh Linux Cloud Environment

In the root directory (once Phase 1 creates `package.json`):

```bash
# Skip downloading ~110 MB Electron binary if not running Electron GUI in cloud
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install --no-audit --no-fund

# Run Vitest unit & integration tests (Node environment — no GUI needed)
npm test

# Verify Vite production bundle & worker bundling
npm run build
```

*To re-run the historical Phase 0 Node spike without touching it:*

```bash
cd spikes/phase0
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --no-audit --no-fund
node tests/spike-verify.mjs
```

### Local Windows vs Linux Cloud Differences

| Aspect | Linux Cloud (Remote Agent) | Local Windows Laptop (Phase 5) |
|---|---|---|
| Node / Vite / Vitest / Noble crypto | Identical (runs natively) | Identical |
| Path separators & line endings | POSIX `/` and `\n` — use `path.join` everywhere; test `.env` CRLF (`\r\n`) preservation explicitly | Windows `\` and `\r\n` |
| Electron GUI / native dialogs | Usually headless/unavailable — skip GUI launch, keep IPC code cleanly reviewed | Verify live GUI, Open/Save dialogs, DevTools isolation |
| Windows portable `.exe` build | **Do not attempt** Wine cross-build unless explicitly trivial; leave for Phase 5 | Run `scripts/build-win.ps1` (`electron-builder --win portable --x64`) |
| Windows `%APPDATA%\Pootu\` & SmartScreen | Mocked in unit tests | Verify real persistence & standalone launch from external folder |

---

## 8. Scope Split: Remote (Phases 1–4) vs Local (Phase 5)

### Can & Should Be Completed Remotely (Phases 1–4)
- Initialize root Vite + React + JS + Vitest + Electron project (`package.json`, `vite.config.js`, `vitest.config.js`, `index.html`).
- Full `src/core/`, `src/vault/`, `src/platform/`, `src/features/`, `src/components/`, `src/app/`.
- Complete `electron/main.cjs` and `electron/preload.cjs` (contextIsolation, sandbox, minimal IPC, dialogs, atomic `userData` save, manual clipboard clear).
- All Vitest unit & integration tests covering `F01`–`F11`, tampering, rollback, `.env` CRLF/LF/Unicode fidelity, restore warnings/cancel, password generator, search, auto-lock.
- `scripts/build-win.ps1` encapsulating `D:\Caches\*` and `electron-builder` portable `x64` config.
- `README.md` & `THIRD_PARTY_NOTICES.md` drafts.
- `PROJECT_PROGRESS.md` and `docs/reports/PHASE_1_REPORT.md` through `PHASE_4_REPORT.md`.

### Must Be Verified Locally on Windows (Phase 5)
- `npm ci` + `npm test` + `npm run build` on Windows Node 22.
- Building `Pootu-<version>-Portable.exe` via `scripts/build-win.ps1` + recording SHA-256 hash.
- Launching portable `.exe` from a folder outside the repo & verifying persistence across restarts in `%APPDATA%\Pootu\`.
- Native Windows Open/Save dialogs for `.pootu` backups and `.env` import/export.
- Live Electron DevTools verification (`window.require`/`window.process` undefined, CSP blocks network).
- Real Windows clipboard write & manual clear.
- End-to-end manual checklist with dummy secrets, tamper test, offline check, and SmartScreen note.

---

## 9. Exact Acceptance Criteria for Phases 1–4

- **Phase 1:** `F01` works; restart always starts locked; zero secret content rendered/stored while locked; `.pootu` format matches Section 4 with AAD + bounds checks + Web Worker + sync fallback; atomic `tmp → fsync → verify → .prev → rename` + serialized mutex; light/dark theme persists only non-secret prefs; Electron IPC isolated; `npm test` + `npm run build` pass.
- **Phase 2:** `F02`, `F03`, `F05`, `F06`, `F07`, `F08`, `F09` complete; `F04` editor/CRUD working; collections delete confirms with **Move to Uncategorized** default; search matches title/provider/collection only while unlocked; password generator uses `crypto.getRandomValues` + rejection sampling; fields masked by default & reset on switch; dirty-editor cancel prompt; `npm test` + `npm run build` pass.
- **Phase 3:** `F04` verbatim `.env` import/export (CRLF/LF, comments, quotes, multiline, Unicode) with mandatory plaintext Git-commit warning; `F11` encrypted `.pootu` export + explicit-replacement restore rejecting wrong password/tampered/invalid/oversized files, displaying `vaultId` + `revision` + `updatedAt` comparison, warning on different vault or older revision, offering backup-current-first, leaving active vault untouched on cancel; `SettingsView` built; `npm test` + `npm run build` pass.
- **Phase 4:** `F10` inactivity auto-lock (default 5 min, configurable, dialog-suppression counter) + manual lock (`Ctrl+L`) + lock on restart; manual "Clear clipboard" button; Electron `main.cjs`/`preload.cjs` IPC validated & hardened; keyboard shortcuts (`Ctrl+F`, `Ctrl+L`, `Esc`, `Enter`); desktop UI polished; `scripts/build-win.ps1` + `electron-builder` config ready (`signExecutable: false`); `README.md` + `THIRD_PARTY_NOTICES.md` drafted; `npm test` + `npm run build` pass.

---

## 10. Handing Back to the Local Agent (End of Phase 4)

Before stopping after Phase 4:
1. Ensure `npm test` and `npm run build` both pass with zero errors.
2. Confirm `git status` is clean and no secrets, real `.pootu` vaults, `.env` files, `node_modules/`, or `dist/` are committed.
3. Update `PROJECT_PROGRESS.md` marking Phases 1–4 **COMPLETE** and Phase 5 **READY FOR LOCAL WINDOWS VALIDATION**.
4. Write `docs/reports/PHASE_4_REPORT.md` including:
   - Complete summary of files created/changed across Phases 1–4.
   - Exact test counts and build output.
   - Every item requiring local Windows verification in Phase 5.
   - Any known bugs, warnings, or follow-up notes for the local agent.
5. Push all commits to `origin/main` and **STOP**.
