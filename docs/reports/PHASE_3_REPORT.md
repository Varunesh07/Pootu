# Pootu — Phase 3 Report: `.env` Management, Encrypted Backup & Restore

**Date:** 2026-12-25  
**Status:** COMPLETE (Unit tests & Vite build green; native Windows file dialogs **PENDING for Phase 5 Local Windows**)  
**Scope Executed:** Phase 3 (`P3-T01`–`P3-T06`) — pure JavaScript, Windows-only v1.0, no Capacitor.

---

## 1. Summary

Completed verbatim `.env` import/export with mandatory plaintext Git-commit warning (`F04`), portable encrypted `.pootu` backup export and explicit-replacement restore with early size/header/KDF validation, password verification, `vaultId` + `revision` + `updatedAt` comparison, different-vault and older-revision warnings, default-checked pre-replacement backup option, and cancel safety (`F11`), plus the `SettingsView` panel.

---

## 2. Files Created / Changed

- **Environment (`src/features/environment/`):** `envFileService.js`
- **Backup & Restore (`src/features/backup/`):** `backupService.js`, `RestoreConfirmDialog.jsx`
- **Settings (`src/features/settings/`):** `SettingsView.jsx`
- **App Integration:** `src/app/App.jsx`
- **Tests (`tests/`):** `envPreservation.test.js`, `backupRestore.test.js`
- **Docs:** `PROJECT_PROGRESS.md`, `docs/reports/PHASE_3_REPORT.md`

---

## 3. Verification Results

- **`npm test` (Vitest 3.2.7):** **10 test files passed, 29 tests passed (0 failed)** in `3.13s`
  - Prior suites: `format` (5), `validation` (6), `persistence` (2), `vaultEngine` (3), `passwordGenerator` (3), `entryService` (2), `collectionService` (1), `search` (1)
  - New Phase 3 suites:
    - `tests/envPreservation.test.js` — 3 passed (byte-for-byte CRLF/LF, comments, single/double quotes, multiline, Unicode, `$`, `=`; invalid UTF-8 & > 1 MiB rejection; export filename traversal/Windows char sanitization)
    - `tests/backupRestore.test.js` — 3 passed (filename format, wrong password & tampered file rejection leaving active vault untouched, older revision & same vault ID detection, `.prev` preservation on replace, different vault ID detection & session password switch on commit)
- **`npm run build` (Vite 6.4.6):** **PASS** in `2.35s`
  - Caught and fixed one wrong import path (`inspectEnvelope` in `src/features/backup/backupService.js` imported from `src/vault/vaultEngine.js`).
  - `dist/index.html` `0.76 kB`
  - `dist/assets/kdf.worker-CoGKvzkd.js` `18.42 kB`
  - `dist/assets/index-wwKyX5zC.css` `14.00 kB`
  - `dist/assets/index-CrTk9Gvy.js` `341.98 kB`

---

## 4. Acceptance Criteria Status

| Criterion | Status |
|---|---|
| `F04` verbatim `.env` import/export preserving CRLF/LF, comments, quotes, multiline, Unicode | **PASS** |
| Mandatory plaintext `.env` Git-commit warning before export | **PASS** |
| `F11` encrypted `.pootu` export (`pootu-backup-YYYYMMDD-r<rev>.pootu`) | **PASS** |
| Restore rejects wrong password, tampered/corrupt/oversized files, bad KDF bounds | **PASS** |
| Restore shows `vaultId` + `revision` + `updatedAt` comparison + warns on different vault / older revision | **PASS** |
| Default-checked pre-replacement backup option; cancel leaves active vault untouched | **PASS** |
| `SettingsView` with theme, auto-lock interval, backup/restore panel, storage info, deferred password-change note | **PASS** |
| `npm test` and `npm run build` green | **PASS** |

---

## 5. Pending for Phase 5 (Local Windows)

- Verify real Windows native Open/Save dialogs for `.pootu` backups and `.env` import/export.
- Verify CRLF `.env` files round-trip unchanged through Windows filesystem dialogs.
- Confirm pre-replacement backup cancel path leaves active `%APPDATA%\Pootu\vault.pootu` untouched.

---

## 6. Blockers / Notes

- Fixed `inspectEnvelope` import path in `src/features/backup/backupService.js` during build check.
- Proceeding to Phase 4 (auto-lock controller, manual Clear clipboard button in header, keyboard shortcuts, `scripts/build-win.ps1` & `electron-builder` config, README/THIRD_PARTY_NOTICES, final checks).
