# AGENTS.md — Pootu (பூட்டு) Repository Guide

Read this file together with [REMOTE_HANDOFF.md](./REMOTE_HANDOFF.md), [POOTU_PROJECT_PLAN.md](./POOTU_PROJECT_PLAN.md), and [PHASE_WISE_IMPLEMENTATION_PLAN.md](./PHASE_WISE_IMPLEMENTATION_PLAN.md) before making changes.

## 1. Project Overview & Objective

**Pootu (பூட்டு)** is a lightweight, **personal, offline-first** password and developer secrets vault.

- **v1.0 target:** **Windows desktop application only** (packaged as a portable `x64` `.exe`).
- **Android support:** Deferred to a future release. Existing Phase 0 Android spike under `spikes/phase0/` is preserved for reference only.
- **No backend, cloud infrastructure, database server, user accounts, telemetry, or AI.**
- **Core features `F01`–`F11` must all be preserved:**
  - `F01` Create and unlock vault (master password, irreversible-loss warning)
  - `F02` Website credentials (`login`: url, username, password, notes)
  - `F03` API keys (`apiKey`: provider, key, notes)
  - `F04` Environment files (`environment`: grouped by project collection + `environmentName`, verbatim `.env` text import/export preserving comments, order, quotes, multiline values, Unicode; warn that exported `.env` files are plaintext and risk accidental Git commits)
  - `F05` Database credentials (`database`: engine, host, port, database, username, password, connectionUri — all optional except title)
  - `F06` Secure notes (`secureNote`: arbitrary text incl. recovery codes/SSH key text; no SSH integration)
  - `F07` Project collections (create/rename/delete with explicit confirmation defaulting to **Move entries to Uncategorized** vs delete entries)
  - `F08` Search (titles, API key providers, project/collection names; **in memory only while unlocked**; do not index secret values)
  - `F09` CSPRNG password generator (`crypto.getRandomValues` with rejection sampling, length + character groups, >= 1 char per enabled group)
  - `F10` Manual lock, configurable inactivity auto-lock, and lock on restart
  - `F11` Portable encrypted `.pootu` backup export and explicit-replacement restore (reject wrong password/invalid/tampered files; show `vaultId` + `revision` + `updatedAt` comparison; warn on different vault or older revision; offer pre-replacement backup; cancel leaves active vault untouched)

## 2. Approved Technology Stack (v1.0)

- **UI & shared logic:** React `19.x` + **JavaScript (`.js`/`.jsx`)** + Vite `6.x`
- **Testing:** Vitest
- **Desktop shell:** Electron `37.x` + `electron-builder` `26.x` (`portable x64`)
- **Crypto:** `@noble/hashes` `2.x` (Argon2id in ES module Web Worker) + `@noble/ciphers` `2.x` (XChaCha20-Poly1305)
- **Storage:** Single versioned encrypted `.pootu` binary file (no SQLite, no backend)
- **Do NOT install Capacitor** into the production root `package.json` for v1.0.
- **Prefer JavaScript (`.js`/`.jsx`)** with concise JSDoc comments where helpful — do **not** introduce TypeScript.

## 3. Architecture & Coding Conventions

Keep clean separation so a future Android adapter can plug in without rewriting core logic:

```text
src/
  core/        # Pure JS models, validation, errors, CSPRNG password generator (NO React/Electron)
  vault/       # .pootu binary format, Argon2id Web Worker, VaultEngine, serialized persistence (NO React/Electron)
  platform/    # Platform adapter interface + electronAdapter.js + webFallbackAdapter.js
  features/    # Feature modules: unlock, entries, collections, environment, generator, backup, settings
  components/  # Reusable UI components (MaskedField, CopyButton, ConfirmDialog, EmptyState)
  app/         # App.jsx, SessionContext.jsx, VaultWorkspace.jsx, autoLock.js, theme.css
electron/      # main.cjs, preload.cjs (CommonJS; strict contextIsolation, nodeIntegration: false, sandbox: true)
tests/         # Vitest unit & integration tests (+ synthetic dummy fixtures only)
scripts/       # build-win.ps1 (Windows-only packaging script)
spikes/phase0/ # Historical Phase 0 spike — DO NOT import from or modify unless explicitly asked
```

- **ESM in root** (`"type": "module"`), CommonJS (`.cjs`) for Electron main/preload files.
- Use **subpath imports** for Noble libraries (`@noble/hashes/argon2.js`, `@noble/ciphers/chacha.js`, `@noble/ciphers/utils.js`).
- Keep functions small, cohesive, and dependency-minimal. Avoid unnecessary state libraries (React Context + hooks are sufficient).
- Never persist decrypted vault data, master passwords, or secret values to `localStorage`, logs, console output, or temp plaintext files.

## 4. UI / UX Requirements

- Clean light and dark themes (CSS variables; no elaborate animations or dashboards).
- First launch: Create Vault with master password confirmation and clear warning that forgotten passwords cannot be recovered.
- Returning launch: Always start **locked**; zero secret content rendered in DOM while locked.
- Entry views: **masked by default**; reveal toggle resets when switching entries; copy button gives transient feedback without echoing secret value.
- Environment editor: monospace multiline `<textarea>`, raw text preserved verbatim, mandatory plaintext warning before `.env` export.
- Desktop ergonomics: sidebar + detail pane, keyboard shortcuts (`Ctrl+F` search, `Ctrl+L` lock, `Esc` close/cancel, `Enter` submit Unlock/Create).
- Manual **"Clear clipboard"** button in unlocked header/settings.

## 5. Encryption, Electron Security & Data Persistence Requirements

- **Vault envelope (`.pootu` v1):**
  - `[0..4]` Magic ASCII `POOTU` (`50 4F 4F 54 55`)
  - `[5]` Version `0x01`
  - `[6..9]` Header JSON length (uint32 little-endian)
  - `[10..]` UTF-8 Header JSON `{ kdf: "argon2id", m, t, p, saltB64, cipher: "xchacha20-poly1305", nonceB64 }`
  - Body: `XChaCha20-Poly1305` ciphertext + 16-byte tag, using **entire header prefix as AAD**.
- **Validated KDF bounds on decode (before allocating Argon2id memory):** `m ∈ [8192, 262144]` KiB, `t ∈ [1, 10]`, `p ∈ [1, 4]`, `saltLen === 16`, `nonceLen === 24`, max vault file size `16 MiB`.
- **Default Argon2id params:** `m = 32768` (32 MiB), `t = 3`, `p = 1` (benchmarked in Phase 0: `360 ms` Node / `441–494 ms` Electron Worker).
- Fresh CSPRNG 16-byte salt and 24-byte nonce on every save/write. Never reuse nonces.
- Run Argon2id in `kdf.worker.js` in browser/Electron; direct sync fallback only when `Worker` is undefined (Node/Vitest).
- Clear key `Uint8Array` buffers (`fill(0)`) and drop React secret state on `lock()`.
- **Safe atomic writes:** write `vault.tmp` → `fsync` → read-back byte-equality verify → copy existing `vault.pootu` to `vault.prev.pootu` → `rename(vault.tmp, vault.pootu)`. Serialize writes via a promise mutex. Never overwrite the only valid copy before replacement is written and verified.
- **Windows storage path:** `app.getPath('userData')` (e.g., `%APPDATA%\Pootu\`), **never** beside `process.execPath` (portable `.exe` unpacks to temp dir!).
- **Electron renderer isolation:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, minimal `contextBridge` API (`preload.cjs`), validate all IPC inputs in `main.cjs`, block popups & navigation, strict CSP (`connect-src 'none'`).

## 6. Testing Requirements

- Run `npm test` (Vitest) and `npm run build` (Vite) after every phase.
- Use **dummy/synthetic credentials only** (never real secrets).
- Test both happy paths and failure paths (wrong password, header/body tampering, truncation, bad magic, KDF bounds, simulated write failure rollback, concurrent write serialization, `.env` verbatim fidelity, restore warnings/cancel).
- Clearly label any Electron/Windows-native runtime checks that cannot run in a Linux cloud sandbox as **PENDING for Phase 5 (Local Windows)**.

## 7. Phase Execution & Git Commit Conventions

- Execute **Phases 1, 2, 3, and 4 sequentially** (in the remote session). **Do NOT execute Phase 5** (reserved for local Windows validation & final `.exe` packaging).
- After **each** phase:
  1. Run `npm test` and `npm run build` and fix issues.
  2. Verify every acceptance criterion for that phase.
  3. Update `PROJECT_PROGRESS.md`.
  4. Write `docs/reports/PHASE_<NUMBER>_REPORT.md` (actual test results, files changed, blockers, pending Windows checks).
  5. Make a clean commit: `feat(phase-N): <concise summary>` (plus `docs(phase-N): ...` if split).
- Push commits to `origin/main` when done with Phase 4 so the user can pull locally for Phase 5.
- Never force-push or rewrite history.

## 8. Restrictions & Deferred Functionality

- **Deferred:** Android app & Capacitor integration, Android background lock, master-password change UI, automatic clipboard clearing.
- **Strictly forbidden:** custom cryptographic algorithms, backend servers, cloud sync, database servers, user accounts, telemetry, AI integration, committing real `.env`/`.pootu`/keystores/`node_modules`/`dist`/`release`, modifying `spikes/phase0/` unless requested.
