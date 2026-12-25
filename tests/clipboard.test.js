import { describe, it, expect, vi } from 'vitest';
import { createElectronAdapter } from '../src/platform/electronAdapter.js';
import { createWebFallbackAdapter } from '../src/platform/webFallbackAdapter.js';

describe('platform clipboard and IPC adapter boundary', () => {
  it('delegates writeText and manual clear through minimal electron pootuAPI', async () => {
    const mockApi = {
      vault: {
        getInfo: vi.fn().mockResolvedValue({ platform: 'electron', vaultPath: 'C:\\AppData\\vault.pootu', hasVault: true, hasPrev: true }),
        load: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
        save: vi.fn().mockResolvedValue({ path: 'C:\\AppData\\vault.pootu', bytes: 3, hasPrev: true }),
      },
      files: {
        openFile: vi.fn().mockResolvedValue({ canceled: true }),
        saveFile: vi.fn().mockResolvedValue({ canceled: false, name: 'backup.pootu' }),
      },
      clipboard: {
        writeText: vi.fn().mockResolvedValue({ ok: true }),
        clear: vi.fn().mockResolvedValue({ ok: true }),
      },
      preferences: {
        load: vi.fn().mockResolvedValue({ theme: 'dark', autoLockMinutes: 15, extra: 'ignored' }),
        save: vi.fn().mockResolvedValue({ theme: 'dark', autoLockMinutes: 15 }),
      },
    };

    const adapter = createElectronAdapter(mockApi);
    expect(adapter.isNativeDesktop).toBe(true);

    await adapter.clipboard.copyText('synthetic-secret');
    expect(mockApi.clipboard.writeText).toHaveBeenCalledWith('synthetic-secret');

    await adapter.clipboard.clear();
    expect(mockApi.clipboard.clear).toHaveBeenCalledTimes(1);

    const loadedPrefs = await adapter.preferences.load();
    expect(loadedPrefs).toEqual({ theme: 'dark', autoLockMinutes: 15 });

    const saveRes = await adapter.files.saveFile({
      title: 'Export',
      defaultName: 'backup.pootu',
      bytes: new Uint8Array([9, 8, 7]),
    });
    expect(saveRes).toEqual({ canceled: false, name: 'backup.pootu' });
  });

  it('web fallback adapter stores only sanitized non-secret prefs and rejects missing clipboard gracefully', async () => {
    const adapter = createWebFallbackAdapter();
    expect(adapter.platformName).toBe('web');

    await adapter.storage.writeVault(new Uint8Array([1, 2, 3, 4]));
    expect(await adapter.storage.hasVault()).toBe(true);
    expect(await adapter.storage.readVault()).toEqual(new Uint8Array([1, 2, 3, 4]));

    const info = await adapter.storage.getStorageInfo();
    expect(info.hasVault).toBe(true);

    // In Node environment without navigator.clipboard, copy/clear fail cleanly with CLIPBOARD_FAILED
    await expect(adapter.clipboard.copyText('x')).rejects.toThrow();
    await expect(adapter.clipboard.clear()).rejects.toThrow();
  });
});
