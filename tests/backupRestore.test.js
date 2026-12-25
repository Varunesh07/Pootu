import { describe, it, expect } from 'vitest';
import { VaultEngine } from '../src/vault/vaultEngine.js';
import { createMemoryVaultStorage } from '../src/vault/persistence.js';
import { createEntry } from '../src/core/models.js';
import { buildBackupFilename } from '../src/features/backup/backupService.js';
import { ERROR_CODES } from '../src/core/errors.js';

const FAST_KDF = { m: 8192, t: 1, p: 1 };

describe('encrypted backup export & explicit-replacement restore', () => {
  it('builds consistent backup filenames', () => {
    const dt = new Date(2026, 11, 25); // 2026-12-25
    expect(buildBackupFilename(7, dt)).toBe('pootu-backup-20261225-r7.pootu');
  });

  it('detects older revision and same vault ID; rejects wrong password/tampering; leaves active vault untouched until commit', async () => {
    const storage = createMemoryVaultStorage();
    const engine = new VaultEngine({ storage, kdfParams: FAST_KDF, useWorker: false });

    await engine.create('Main-Pass-123!', 'Main-Pass-123!');
    const r1Backup = await engine.exportEncrypted();

    // Advance active vault to revision 2
    await engine.save((v) => ({
      ...v,
      entries: [
        ...v.entries,
        createEntry({ type: 'login', title: 'Newer Entry', fields: { url: '', username: 'u', password: 'p' } }),
      ],
    }));
    expect(engine.getMetadata().revision).toBe(2);

    // Wrong password rejected without mutating active vault
    await expect(engine.validateAndRestore(r1Backup, 'Wrong-Pass-999!')).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.DECRYPTION_FAILED })
    );
    expect(engine.getMetadata().revision).toBe(2);

    // Tampered file rejected without mutating active vault
    const tampered = r1Backup.slice();
    tampered[tampered.length - 1] ^= 0xff;
    await expect(engine.validateAndRestore(tampered, 'Main-Pass-123!')).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.DECRYPTION_FAILED })
    );
    expect(engine.getMetadata().revision).toBe(2);

    // Valid older backup reports sameVault=true, revisionRelation='older'
    const inspection = await engine.validateAndRestore(r1Backup, 'Main-Pass-123!');
    expect(inspection.comparison.sameVault).toBe(true);
    expect(inspection.comparison.revisionRelation).toBe('older');
    expect(inspection.comparison.current.revision).toBe(2);
    expect(inspection.comparison.incoming.revision).toBe(1);

    // Canceling before commit leaves active vault at revision 2
    expect(engine.getMetadata().revision).toBe(2);

    // Explicit commit replaces active vault and preserves rev 2 in storage.previous
    const activeBeforeCommit = await storage.readVault();
    await engine.commitRestore(r1Backup, 'Main-Pass-123!');
    expect(engine.getMetadata().revision).toBe(1);
    const prevAfterCommit = await storage.readPreviousVault();
    expect(prevAfterCommit).toEqual(activeBeforeCommit);
  });

  it('flags a different vault ID and switches session password seamlessly after confirmed restore', async () => {
    const storageA = createMemoryVaultStorage();
    const engineA = new VaultEngine({ storage: storageA, kdfParams: FAST_KDF, useWorker: false });
    await engineA.create('VaultA-Password!', 'VaultA-Password!');

    const storageB = createMemoryVaultStorage();
    const engineB = new VaultEngine({ storage: storageB, kdfParams: FAST_KDF, useWorker: false });
    await engineB.create('VaultB-Password!', 'VaultB-Password!');
    await engineB.save((v) => ({
      ...v,
      entries: [...v.entries, createEntry({ type: 'secureNote', title: 'From B', fields: { text: 'note-b' } })],
    }));
    const backupB = await engineB.exportEncrypted();

    const inspection = await engineA.validateAndRestore(backupB, 'VaultB-Password!');
    expect(inspection.comparison.sameVault).toBe(false);
    expect(inspection.comparison.revisionRelation).toBe('newer');

    await engineA.commitRestore(backupB, 'VaultB-Password!');
    expect(engineA.getMetadata().vaultId).toBe(engineB.getMetadata().vaultId);

    // Subsequent save must encrypt using Vault B's password!
    await engineA.save((v) => ({
      ...v,
      entries: [...v.entries, createEntry({ type: 'secureNote', title: 'After Restore', fields: { text: 'ok' } })],
    }));
    engineA.lock();
    const unlocked = await engineA.unlock('VaultB-Password!');
    expect(unlocked.payload.entries.length).toBe(2);
    await expect(engineA.unlock('VaultA-Password!')).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.DECRYPTION_FAILED })
    );
  });
});
