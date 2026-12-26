import { describe, it, expect, vi } from 'vitest';
import {
  createCapacitorAdapter,
  filtersToMimeTypes,
  guessSaveMimeType,
} from '../src/platform/capacitorAdapter.js';
import { bytesToBase64 } from '../src/vault/format.js';
import { bytesEqual } from '../src/vault/persistence.js';
import { ERROR_CODES } from '../src/core/errors.js';
import { DEFAULT_AUTO_LOCK_MINUTES } from '../src/core/models.js';

function createMockFilesystem({ truncateWrite = false, failWrite = false } = {}) {
  const files = new Map();
  const dirs = new Set();

  return {
    _files: files,
    Directory: { Data: 'DATA' },
    async mkdir({ path }) {
      dirs.add(path);
    },
    async stat({ path }) {
      if (!files.has(path)) throw new Error('ENOENT');
      return { size: files.get(path).length, type: 'file' };
    },
    async writeFile({ path, data }) {
      if (failWrite) throw new Error('ENOSPC');
      const raw = Buffer.from(data, 'base64');
      const stored = truncateWrite ? new Uint8Array(raw.subarray(0, Math.max(1, raw.length - 3))) : new Uint8Array(raw);
      files.set(path, stored);
    },
    async readFile({ path }) {
      if (!files.has(path)) throw new Error('ENOENT');
      // Wrap with newlines to verify flexible Android base64 decoding
      const b64 = bytesToBase64(files.get(path));
      const wrapped = b64.length > 8 ? `${b64.slice(0, 8)}\n${b64.slice(8)}` : b64;
      return { data: wrapped };
    },
    async copy({ from, to }) {
      if (!files.has(from)) throw new Error('ENOENT');
      if (files.has(to)) throw new Error('EEXIST'); // Ensure adapter deletes stale .prev first!
      files.set(to, files.get(from).slice());
    },
    async rename({ from, to }) {
      if (!files.has(from)) throw new Error('ENOENT');
      files.set(to, files.get(from).slice());
      files.delete(from);
    },
    async deleteFile({ path }) {
      if (!files.has(path)) throw new Error('ENOENT');
      files.delete(path);
    },
  };
}

function createMemoryPrefs() {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, v),
  };
}

describe('capacitorAdapter (Android storage, SAF, clipboard, prefs)', () => {
  it('writes atomically, verifies read-back, rotates .prev safely, and rolls back on write/verify failure', async () => {
    const fsMock = createMockFilesystem();
    const adapter = createCapacitorAdapter({
      Filesystem: fsMock,
      Directory: fsMock.Directory,
      preferencesStore: createMemoryPrefs(),
    });

    expect(await adapter.storage.hasVault()).toBe(false);
    expect(await adapter.storage.readVault()).toBeNull();

    const rev1 = new Uint8Array([0x50, 0x4f, 0x4f, 0x54, 0x55, 0x01, 0x11, 0x22, 0x33]);
    const rev2 = new Uint8Array([0x50, 0x4f, 0x4f, 0x54, 0x55, 0x01, 0xaa, 0xbb, 0xcc, 0xdd]);
    const rev3 = new Uint8Array([0x50, 0x4f, 0x4f, 0x54, 0x55, 0x01, 0x99, 0x88, 0x77, 0x66, 0x55]);

    const r1 = await adapter.storage.writeVault(rev1);
    expect(r1.hasPrev).toBe(false);
    expect(bytesEqual(await adapter.storage.readVault(), rev1)).toBe(true);

    // Second write creates .prev
    const r2 = await adapter.storage.writeVault(rev2);
    expect(r2.hasPrev).toBe(true);
    expect(bytesEqual(await adapter.storage.readVault(), rev2)).toBe(true);
    expect(bytesEqual(fsMock._files.get('pootu/vault.prev.pootu'), rev1)).toBe(true);

    // Third write must safely overwrite existing .prev (mock throws EEXIST if not removed first)
    const r3 = await adapter.storage.writeVault(rev3);
    expect(r3.hasPrev).toBe(true);
    expect(bytesEqual(await adapter.storage.readVault(), rev3)).toBe(true);
    expect(bytesEqual(fsMock._files.get('pootu/vault.prev.pootu'), rev2)).toBe(true);

    // Simulated truncated write must fail verify, remove .tmp, and preserve rev3
    const badVerifyFs = createMockFilesystem({ truncateWrite: true });
    badVerifyFs._files.set('pootu/vault.pootu', rev3.slice());
    const badVerifyAdapter = createCapacitorAdapter({
      Filesystem: badVerifyFs,
      Directory: badVerifyFs.Directory,
      preferencesStore: createMemoryPrefs(),
    });
    await expect(badVerifyAdapter.storage.writeVault(rev1)).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.ATOMIC_VERIFY_FAILED })
    );
    expect(badVerifyFs._files.has('pootu/vault.tmp')).toBe(false);
    expect(bytesEqual(badVerifyFs._files.get('pootu/vault.pootu'), rev3)).toBe(true);

    // Simulated disk error cleans up .tmp and preserves rev3
    const failWriteFs = createMockFilesystem({ failWrite: true });
    failWriteFs._files.set('pootu/vault.pootu', rev3.slice());
    const failWriteAdapter = createCapacitorAdapter({
      Filesystem: failWriteFs,
      Directory: failWriteFs.Directory,
      preferencesStore: createMemoryPrefs(),
    });
    await expect(failWriteAdapter.storage.writeVault(rev1)).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.STORAGE_WRITE_FAILED })
    );
    expect(bytesEqual(failWriteFs._files.get('pootu/vault.pootu'), rev3)).toBe(true);
  });

  it('handles SAF open/save/share, empty .env files, oversized rejection, and Unicode round-trip', async () => {
    const unicodeBytes = new TextEncoder().encode('# பூட்டு test\r\nTOKEN="a=b$c"\n');
    const PootuFiles = {
      pickOpenFile: vi
        .fn()
        .mockResolvedValueOnce({ canceled: true })
        .mockResolvedValueOnce({ canceled: false, oversized: true, name: 'huge.env', size: 2 * 1024 * 1024 })
        .mockResolvedValueOnce({ canceled: false, oversized: false, name: 'empty.env', dataBase64: '' })
        .mockResolvedValueOnce({
          canceled: false,
          oversized: false,
          name: '.env.prod',
          dataBase64: bytesToBase64(unicodeBytes),
        }),
      saveFile: vi.fn().mockResolvedValue({ canceled: false, name: 'pootu-backup.pootu' }),
      shareFile: vi.fn().mockResolvedValue({ canceled: false, shared: true }),
      cleanupExports: vi.fn().mockResolvedValue({ cleaned: true }),
    };

    const adapter = createCapacitorAdapter({
      Filesystem: createMockFilesystem(),
      Directory: { Data: 'DATA' },
      PootuFiles,
      preferencesStore: createMemoryPrefs(),
    });

    expect(await adapter.files.pickOpenFile()).toEqual({ canceled: true });

    const oversized = await adapter.files.pickOpenFile({ maxBytes: 1024 * 1024 });
    expect(oversized.oversized).toBe(true);
    expect(oversized.bytes).toBeNull();

    const empty = await adapter.files.pickOpenFile({ maxBytes: 1024 * 1024 });
    expect(empty.canceled).toBe(false);
    expect(empty.bytes).toEqual(new Uint8Array(0));

    const prod = await adapter.files.pickOpenFile({ maxBytes: 1024 * 1024 });
    expect(prod.name).toBe('.env.prod');
    expect(bytesEqual(prod.bytes, unicodeBytes)).toBe(true);

    const saved = await adapter.files.saveFile({ defaultName: 'pootu-backup.pootu', bytes: unicodeBytes });
    expect(saved.canceled).toBe(false);
    expect(PootuFiles.saveFile).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultName: 'pootu-backup.pootu',
        mimeType: 'application/octet-stream',
        dataBase64: bytesToBase64(unicodeBytes),
      })
    );

    await adapter.files.shareFile({ defaultName: '.env.prod', bytes: unicodeBytes });
    expect(PootuFiles.shareFile).toHaveBeenCalledWith(
      expect.objectContaining({ mimeType: 'text/plain', defaultName: '.env.prod' })
    );

    await adapter.files.cleanupExports();
    expect(PootuFiles.cleanupExports).toHaveBeenCalledTimes(1);

    expect(filtersToMimeTypes([{ extensions: ['pootu'] }])).toEqual(['*/*']);
    expect(guessSaveMimeType('test.pootu')).toBe('application/octet-stream');
    expect(guessSaveMimeType('.env.staging')).toBe('text/plain');
  });

  it('delegates clipboard operations and sanitizes non-secret preferences', async () => {
    const PootuClipboard = {
      copyText: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn().mockResolvedValue(undefined),
    };
    const prefsStore = createMemoryPrefs();
    const adapter = createCapacitorAdapter({
      Filesystem: createMockFilesystem(),
      Directory: { Data: 'DATA' },
      PootuClipboard,
      preferencesStore: prefsStore,
    });

    await adapter.clipboard.copyText('synthetic-secret');
    expect(PootuClipboard.copyText).toHaveBeenCalledWith({ text: 'synthetic-secret' });
    await adapter.clipboard.clear();
    expect(PootuClipboard.clear).toHaveBeenCalledTimes(1);

    const initial = await adapter.preferences.load();
    expect(initial).toEqual({ theme: 'light', autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES });

    const saved = await adapter.preferences.save({
      theme: 'dark',
      autoLockMinutes: 15,
      masterPassword: 'MUST_NEVER_BE_STORED',
    });
    expect(saved).toEqual({ theme: 'dark', autoLockMinutes: 15 });
    expect(prefsStore.get('pootu.preferences.v1')).not.toContain('MUST_NEVER_BE_STORED');
  });
});
