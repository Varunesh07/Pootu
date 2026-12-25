/**
 * Browser/web fallback adapter for local Vite dev/preview and tests.
 * Stores ONLY the encrypted .pootu binary blob (IndexedDB when available, else memory)
 * and non-secret UI preferences (theme, autoLockMinutes) in localStorage.
 */

import { createDefaultPreferences } from '../core/models.js';
import { sanitizePreferences } from '../core/validation.js';
import { MAX_VAULT_BYTES } from '../vault/format.js';
import { ERROR_CODES, PootuError } from '../core/errors.js';

const PREFS_KEY = 'pootu.preferences.v1';
const IDB_NAME = 'pootu_encrypted_store';
const IDB_STORE = 'vault';
const IDB_KEY = 'active_vault_bytes';
const IDB_PREV_KEY = 'prev_vault_bytes';

function hasIndexedDB() {
  return typeof indexedDB !== 'undefined';
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function idbPut(key, value) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function createWebFallbackAdapter() {
  /** @type {Uint8Array|null} */
  let memVault = null;
  /** @type {Uint8Array|null} */
  let memPrev = null;

  return {
    platformName: 'web',
    isNativeDesktop: false,

    storage: {
      async hasVault() {
        const bytes = await this.readVault();
        return bytes !== null;
      },
      async readVault() {
        if (hasIndexedDB()) {
          const data = await idbGet(IDB_KEY);
          if (!data) return null;
          return data instanceof Uint8Array ? data.slice() : new Uint8Array(data);
        }
        return memVault ? memVault.slice() : null;
      },
      async writeVault(bytes) {
        if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > MAX_VAULT_BYTES) {
          throw new PootuError(ERROR_CODES.INVALID_INPUT);
        }
        const copy = bytes.slice();
        if (hasIndexedDB()) {
          const existing = await idbGet(IDB_KEY);
          if (existing) {
            await idbPut(IDB_PREV_KEY, existing);
          }
          await idbPut(IDB_KEY, copy);
          const verify = await idbGet(IDB_KEY);
          if (!verify || verify.byteLength !== copy.byteLength) {
            throw new PootuError(ERROR_CODES.ATOMIC_VERIFY_FAILED);
          }
          return {
            path: 'Browser IndexedDB (encrypted .pootu only)',
            bytes: copy.byteLength,
            hasPrev: Boolean(existing),
          };
        }
        if (memVault) memPrev = memVault.slice();
        memVault = copy;
        return {
          path: 'Memory storage (volatile)',
          bytes: copy.byteLength,
          hasPrev: memPrev !== null,
        };
      },
      async getStorageInfo() {
        const has = await this.hasVault();
        const hasPrev = hasIndexedDB() ? Boolean(await idbGet(IDB_PREV_KEY)) : memPrev !== null;
        return {
          platform: 'web',
          vaultPath: hasIndexedDB()
            ? 'Browser IndexedDB (encrypted .pootu only)'
            : 'In-memory (session only)',
          hasVault: has,
          hasPrev,
        };
      },
    },

    files: {
      async pickOpenFile(options = {}) {
        if (typeof document === 'undefined') return { canceled: true };
        return new Promise((resolve) => {
          const input = document.createElement('input');
          input.type = 'file';
          if (Array.isArray(options.filters) && options.filters.length > 0) {
            const exts = options.filters
              .flatMap((f) => f.extensions || [])
              .map((ext) => (ext.startsWith('.') ? ext : `.${ext}`));
            if (exts.length > 0) input.accept = exts.join(',');
          }
          let settled = false;
          const finish = (val) => {
            if (settled) return;
            settled = true;
            resolve(val);
          };
          input.addEventListener('change', async () => {
            const file = input.files?.[0];
            if (!file) {
              finish({ canceled: true });
              return;
            }
            const maxBytes = options.maxBytes ?? MAX_VAULT_BYTES;
            if (file.size > maxBytes) {
              finish({ canceled: false, name: file.name, bytes: null, oversized: true, size: file.size });
              return;
            }
            const buf = await file.arrayBuffer();
            finish({ canceled: false, name: file.name, bytes: new Uint8Array(buf) });
          });
          input.addEventListener('cancel', () => finish({ canceled: true }));
          input.click();
        });
      },
      async saveFile(options = {}) {
        if (typeof document === 'undefined' || typeof Blob === 'undefined') {
          return { canceled: true };
        }
        const bytes = options.bytes instanceof Uint8Array ? options.bytes : new Uint8Array(options.bytes);
        const blob = new Blob([bytes], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        try {
          const a = document.createElement('a');
          a.href = url;
          a.download = options.defaultName || 'download';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          return { canceled: false, name: a.download };
        } finally {
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      },
    },

    clipboard: {
      async copyText(text) {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(String(text ?? ''));
          return;
        }
        throw new PootuError(ERROR_CODES.CLIPBOARD_FAILED);
      },
      async clear() {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText('');
          return;
        }
        throw new PootuError(ERROR_CODES.CLIPBOARD_FAILED);
      },
    },

    preferences: {
      async load() {
        try {
          if (typeof localStorage === 'undefined') return createDefaultPreferences();
          const raw = localStorage.getItem(PREFS_KEY);
          if (!raw) return createDefaultPreferences();
          return sanitizePreferences(JSON.parse(raw));
        } catch {
          return createDefaultPreferences();
        }
      },
      async save(prefs) {
        const safe = sanitizePreferences(prefs);
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(PREFS_KEY, JSON.stringify(safe));
          }
        } catch {
          // Ignore storage quota issues for non-secret prefs
        }
        return safe;
      },
    },
  };
}
