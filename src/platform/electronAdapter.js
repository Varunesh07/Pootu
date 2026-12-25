/**
 * Electron desktop platform adapter wrapping the minimal contextBridge API (window.pootuAPI).
 * Zero Node.js or Electron imports inside renderer code.
 */

import { createDefaultPreferences } from '../core/models.js';
import { sanitizePreferences } from '../core/validation.js';

/**
 * Create a platform adapter backed by Electron preload IPC bridge.
 * @param {any} api - window.pootuAPI
 */
export function createElectronAdapter(api) {
  return {
    platformName: 'electron',
    isNativeDesktop: true,

    storage: {
      async hasVault() {
        const info = await api.vault.getInfo();
        return Boolean(info?.hasVault);
      },
      async readVault() {
        const data = await api.vault.load();
        if (!data) return null;
        return data instanceof Uint8Array ? data : new Uint8Array(data);
      },
      async writeVault(bytes) {
        return api.vault.save(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      },
      async getStorageInfo() {
        return api.vault.getInfo();
      },
    },

    files: {
      async pickOpenFile(options = {}) {
        const res = await api.files.openFile(options);
        if (!res || res.canceled) return { canceled: true };
        return {
          canceled: false,
          name: res.name || 'file',
          bytes: res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes),
        };
      },
      async saveFile(options = {}) {
        const payload = {
          title: options.title,
          defaultName: options.defaultName,
          filters: options.filters,
          bytes: options.bytes instanceof Uint8Array ? options.bytes : new Uint8Array(options.bytes),
        };
        const res = await api.files.saveFile(payload);
        if (!res || res.canceled) return { canceled: true };
        return {
          canceled: false,
          name: res.name || options.defaultName || 'file',
        };
      },
    },

    clipboard: {
      async copyText(text) {
        await api.clipboard.writeText(String(text ?? ''));
      },
      async clear() {
        await api.clipboard.clear();
      },
    },

    preferences: {
      async load() {
        try {
          const prefs = await api.preferences.load();
          return sanitizePreferences(prefs);
        } catch {
          return createDefaultPreferences();
        }
      },
      async save(prefs) {
        const safe = sanitizePreferences(prefs);
        await api.preferences.save(safe);
        return safe;
      },
    },
  };
}
