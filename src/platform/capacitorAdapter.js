/**
 * Capacitor 7 Android platform adapter.
 * Reuses core atomic write verification (writeAtomicVerified) and binary base64 helpers
 * from src/vault/ while isolating all native plugin calls behind one injectable contract.
 *
 * Zero React or Electron dependencies — fully testable in Node/Vitest via injected mocks.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Filesystem as CapFilesystem } from '@capacitor/filesystem';
import { createDefaultPreferences } from '../core/models.js';
import { sanitizePreferences } from '../core/validation.js';
import { ERROR_CODES, PootuError } from '../core/errors.js';
import { base64ToBytes, bytesToBase64, MAX_VAULT_BYTES } from '../vault/format.js';
import { writeAtomicVerified } from '../vault/persistence.js';

const PREFS_KEY = 'pootu.preferences.v1';
const VAULT_DIR = 'pootu';
const VAULT_FILE = `${VAULT_DIR}/vault.pootu`;
const VAULT_TMP_FILE = `${VAULT_DIR}/vault.tmp`;
const VAULT_PREV_FILE = `${VAULT_DIR}/vault.prev.pootu`;

const VAULT_PATHS = Object.freeze({
  dir: VAULT_DIR,
  vault: VAULT_FILE,
  tmp: VAULT_TMP_FILE,
  prev: VAULT_PREV_FILE,
});

function decodeBase64Flexible(b64) {
  if (typeof b64 !== 'string') {
    throw new PootuError(ERROR_CODES.INVALID_BASE64);
  }
  const cleaned = b64.replace(/\s+/g, '');
  if (cleaned.length === 0) return new Uint8Array(0);
  return base64ToBytes(cleaned);
}

/**
 * Derive conservative Android MIME types from desktop filter definitions.
 * Always includes application/octet-stream + text/plain fallback when needed so
 * SAF pickers never grey out .pootu or dotfiles like .env on FuntouchOS.
 * @param {Array<{ name?: string, extensions?: string[] }>} [filters]
 * @returns {string[]}
 */
export function filtersToMimeTypes(filters) {
  if (!Array.isArray(filters) || filters.length === 0) {
    return ['*/*'];
  }
  const exts = filters.flatMap((f) => f.extensions || []).map((e) => String(e).toLowerCase());
  if (exts.includes('*') || exts.includes('pootu')) {
    return ['*/*'];
  }
  if (exts.includes('env')) {
    return ['*/*'];
  }
  return ['*/*'];
}

export function guessSaveMimeType(defaultName) {
  const lower = String(defaultName || '').toLowerCase();
  if (lower.endsWith('.pootu')) return 'application/octet-stream';
  if (lower.endsWith('.env') || lower.includes('.env.') || lower.endsWith('.txt')) return 'text/plain';
  return 'application/octet-stream';
}

function getDefaultPrefsStore() {
  return {
    get(key) {
      if (typeof localStorage === 'undefined') return null;
      return localStorage.getItem(key);
    },
    set(key, value) {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    },
  };
}

const cachedPlugins = new Map();
function getNativePlugin(name) {
  if (!cachedPlugins.has(name)) {
    cachedPlugins.set(name, registerPlugin(name));
  }
  return cachedPlugins.get(name);
}

/**
 * Create a Capacitor Android platform adapter with injectable plugins for testing.
 * @param {Object} [deps]
 */
export function createCapacitorAdapter(deps = {}) {
  const Filesystem = deps.Filesystem || CapFilesystem;
  const dirEnum = deps.Directory || Directory;
  const AppPlugin = deps.App || CapApp;
  const PootuFiles = deps.PootuFiles || getNativePlugin('PootuFiles');
  const PootuClipboard = deps.PootuClipboard || getNativePlugin('PootuClipboard');
  const PootuBiometric = deps.PootuBiometric || getNativePlugin('PootuBiometric');
  const prefsStore = deps.preferencesStore || getDefaultPrefsStore();
  const dataDir = dirEnum.Data;

  const fsOps = {
    async mkdir(dir) {
      try {
        await Filesystem.mkdir({ path: dir, directory: dataDir, recursive: true });
      } catch {
        // Directory may already exist on Android
      }
    },
    async writeSyncFile(filePath, bytes) {
      const b64 = bytesToBase64(bytes);
      await Filesystem.writeFile({
        path: filePath,
        data: b64,
        directory: dataDir,
        recursive: true,
      });
    },
    async readFile(filePath) {
      const res = await Filesystem.readFile({ path: filePath, directory: dataDir });
      if (!res || res.data === undefined || res.data === null) {
        throw new PootuError(ERROR_CODES.STORAGE_READ_FAILED);
      }
      if (res.data instanceof Uint8Array) return res.data;
      if (typeof res.data === 'string') return decodeBase64Flexible(res.data);
      throw new PootuError(ERROR_CODES.STORAGE_READ_FAILED);
    },
    async exists(filePath) {
      try {
        await Filesystem.stat({ path: filePath, directory: dataDir });
        return true;
      } catch {
        return false;
      }
    },
    async copyFile(src, dst) {
      // Safe to remove stale .prev before copying active vault -> .prev
      try {
        await Filesystem.deleteFile({ path: dst, directory: dataDir });
      } catch {
        // Ignore if .prev does not exist yet
      }
      await Filesystem.copy({
        from: src,
        to: dst,
        directory: dataDir,
        toDirectory: dataDir,
      });
    },
    async rename(src, dst) {
      await Filesystem.rename({
        from: src,
        to: dst,
        directory: dataDir,
        toDirectory: dataDir,
      });
    },
    async unlink(filePath) {
      await Filesystem.deleteFile({ path: filePath, directory: dataDir });
    },
  };

  return {
    platformName: 'android',
    isNativeDesktop: false,
    isNativeMobile: true,

    storage: {
      async hasVault() {
        return fsOps.exists(VAULT_FILE);
      },
      async readVault() {
        const present = await fsOps.exists(VAULT_FILE);
        if (!present) return null;
        return fsOps.readFile(VAULT_FILE);
      },
      async writeVault(bytes) {
        return writeAtomicVerified(fsOps, VAULT_PATHS, bytes);
      },
      async getStorageInfo() {
        const [hasVault, hasPrev] = await Promise.all([
          fsOps.exists(VAULT_FILE),
          fsOps.exists(VAULT_PREV_FILE),
        ]);
        return {
          platform: 'android',
          vaultPath: 'App-private storage (pootu/vault.pootu)',
          hasVault,
          hasPrev,
        };
      },
    },

    files: {
      async pickOpenFile(options = {}) {
        const maxBytes = options.maxBytes ?? MAX_VAULT_BYTES;
        const mimeTypes = options.mimeTypes || filtersToMimeTypes(options.filters);
        const res = await PootuFiles.pickOpenFile({
          title: options.title || 'Select file',
          mimeTypes,
          maxBytes,
        });
        if (!res || res.canceled) {
          return { canceled: true };
        }
        if (res.oversized) {
          return {
            canceled: false,
            oversized: true,
            name: res.name || 'file',
            size: res.size,
            bytes: null,
          };
        }
        const bytes = decodeBase64Flexible(res.dataBase64 || '');
        if (bytes.length > maxBytes) {
          return {
            canceled: false,
            oversized: true,
            name: res.name || 'file',
            size: bytes.length,
            bytes: null,
          };
        }
        return {
          canceled: false,
          oversized: false,
          name: res.name || 'file',
          bytes,
        };
      },

      async saveFile(options = {}) {
        const bytes = options.bytes instanceof Uint8Array ? options.bytes : new Uint8Array(options.bytes);
        if (bytes.length > MAX_VAULT_BYTES) {
          throw new PootuError(ERROR_CODES.FILE_TOO_LARGE);
        }
        const defaultName = options.defaultName || 'export';
        const mimeType = options.mimeType || guessSaveMimeType(defaultName);
        const res = await PootuFiles.saveFile({
          title: options.title || 'Save file',
          defaultName,
          mimeType,
          dataBase64: bytesToBase64(bytes),
        });
        if (!res || res.canceled) {
          return { canceled: true };
        }
        return {
          canceled: false,
          name: res.name || defaultName,
        };
      },

      async shareFile(options = {}) {
        const bytes = options.bytes instanceof Uint8Array ? options.bytes : new Uint8Array(options.bytes);
        if (bytes.length > MAX_VAULT_BYTES) {
          throw new PootuError(ERROR_CODES.FILE_TOO_LARGE);
        }
        const defaultName = options.defaultName || 'export';
        const mimeType = options.mimeType || guessSaveMimeType(defaultName);
        return PootuFiles.shareFile({
          title: options.title || 'Share file',
          defaultName,
          mimeType,
          dataBase64: bytesToBase64(bytes),
        });
      },

      async cleanupExports() {
        try {
          if (typeof PootuFiles.cleanupExports === 'function') {
            await PootuFiles.cleanupExports();
          }
        } catch {
          // Best-effort cleanup
        }
      },
    },

    clipboard: {
      async copyText(text) {
        await PootuClipboard.copyText({ text: String(text ?? '') });
      },
      async clear() {
        await PootuClipboard.clear();
      },
    },

    preferences: {
      async load() {
        try {
          const raw = prefsStore.get(PREFS_KEY);
          if (!raw) return createDefaultPreferences();
          return sanitizePreferences(JSON.parse(raw));
        } catch {
          return createDefaultPreferences();
        }
      },
      async save(prefs) {
        const safe = sanitizePreferences(prefs);
        try {
          prefsStore.set(PREFS_KEY, JSON.stringify(safe));
        } catch {
          // Ignore non-secret prefs write failure
        }
        return safe;
      },
    },

    biometrics: {
      getStatus: () => PootuBiometric.getStatus(),
      enroll: (password) => PootuBiometric.enroll({ password }),
      unlock: () => PootuBiometric.unlock(),
      disable: () => PootuBiometric.disable(),
      openEnrollmentSettings: () => PootuBiometric.openEnrollmentSettings(),
    },

    lifecycle: {
      addAppStateChangeListener: (callback) => AppPlugin.addListener('appStateChange', callback),
      addBackButtonListener: (callback) => AppPlugin.addListener('backButton', callback),
      minimizeApp: () => AppPlugin.minimizeApp(),
    },
  };
}

export function isCapacitorNativeAndroid() {
  try {
    return typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}
