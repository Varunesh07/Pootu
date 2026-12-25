# Pootu — Project Progress

**Current Status:** Phases 1–4 COMPLETE — Phase 5 **READY FOR LOCAL WINDOWS VALIDATION**  
**Last Updated:** 2026-12-25

## Scope Decision (Updated 2026-12-25)

- **Pootu v1.0 = Windows-only desktop application** (portable `x64` `.exe`).
- **Android support deferred** to a future release. Do **not** integrate Capacitor into production v1.0, but keep `src/platform/` cleanly decoupled from `src/core/` and `src/vault/` so Android can be added later without rewriting core logic or UI.
- Phase 0 Android spike (`spikes/phase0/`) and local `D:` SDKs (`D:\Java\jdk-21`, `D:\Android\Sdk`, `D:\Caches\*`) are **preserved** untouched.
- **Phases 1–4** completed by Antigravity Remote Agent on `main` (34/34 Vitest tests passing, Vite production build green, zero Capacitor packages).
- **Phase 5** is ready to run **locally on the Windows laptop**.

## Phase Tracker

| Phase | Title | Execution | Status | Report |
|---|---|---|---|---|
| 0 | Toolchain Setup & Feasibility Gate | Local (Windows) | **COMPLETE** *(Android spike runtime deferred with Android)* | [PHASE_0_REPORT.md](./docs/reports/PHASE_0_REPORT.md) |
| 1 | App Foundation, Vault Engine, Auth, Encrypted Persistence & UI Shell | Remote Agent | **COMPLETE** | [PHASE_1_REPORT.md](./docs/reports/PHASE_1_REPORT.md) |
| 2 | Credential Management (5 Types), Collections, Search & Password Gen | Remote Agent | **COMPLETE** | [PHASE_2_REPORT.md](./docs/reports/PHASE_2_REPORT.md) |
| 3 | `.env` Management (Verbatim I/O), Encrypted Backup & Restore | Remote Agent | **COMPLETE** | [PHASE_3_REPORT.md](./docs/reports/PHASE_3_REPORT.md) |
| 4 | Windows Integration, Auto-Lock, Clipboard Management & UI Polish | Remote Agent | **COMPLETE** | [PHASE_4_REPORT.md](./docs/reports/PHASE_4_REPORT.md) |
| 5 | Local Windows Runtime Validation, E2E Testing & Portable EXE Release | Local (Windows) | **READY FOR LOCAL WINDOWS VALIDATION** | — |

## Approved v1.0 Stack

- **Shared UI & Logic:** React 19 + **JavaScript (`.js`/`.jsx`)** + Vite 6 + Vitest
- **Desktop Packaging:** Electron 37 + `electron-builder` 26 (`portable x64 .exe`)
- **Vault Format & Crypto:** Single versioned encrypted `.pootu` file · `@noble/hashes` `^2.0.1` (Argon2id in Web Worker) · `@noble/ciphers` `^2.1.1` (XChaCha20-Poly1305 with AAD-authenticated header)
- **Persistent Vault Location (Windows):** `%APPDATA%\Pootu\` (`app.getPath('userData')`), never beside the portable `.exe`
- **All core features `F01`–`F11` retained** (minus Android background lock, deferred with Android). Master-password change UI and automatic clipboard clearing deferred (manual clipboard clear retained).

## Next Action

Local Windows agent/user: Run `git pull`, execute `npm ci`, `npm test`, `npm run build`, and `pwsh -File scripts/build-win.ps1`, then complete the **Phase 5** checklist in [PHASE_4_REPORT.md](./docs/reports/PHASE_4_REPORT.md).
