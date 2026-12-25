/**
 * Pure JavaScript data models and factories for Pootu v1.0.
 * Zero React or Electron dependencies.
 */

export const VAULT_FORMAT_VERSION = 1;

export const ENTRY_TYPES = Object.freeze([
  'login',
  'apiKey',
  'environment',
  'database',
  'secureNote',
]);

export const ENTRY_TYPE_LABELS = Object.freeze({
  login: 'Login',
  apiKey: 'API Key',
  environment: 'Environment File',
  database: 'Database',
  secureNote: 'Secure Note',
});

export const ENTRY_TYPE_PLURAL_LABELS = Object.freeze({
  login: 'Logins',
  apiKey: 'API Keys',
  environment: '.env Files',
  database: 'Databases',
  secureNote: 'Secure Notes',
});

export const DEFAULT_AUTO_LOCK_MINUTES = 5;
export const AUTO_LOCK_OPTIONS = Object.freeze([
  { value: 1, label: '1 minute' },
  { value: 5, label: '5 minutes' },
  { value: 15, label: '15 minutes' },
  { value: 30, label: '30 minutes' },
  { value: 0, label: 'Never' },
]);

/**
 * @typedef {'login'|'apiKey'|'environment'|'database'|'secureNote'} EntryType
 *
 * @typedef {Object} LoginFields
 * @property {string} url
 * @property {string} username
 * @property {string} password
 *
 * @typedef {Object} ApiKeyFields
 * @property {string} provider
 * @property {string} key
 *
 * @typedef {Object} EnvironmentFields
 * @property {string} environmentName
 * @property {string} filename
 * @property {string} rawText
 *
 * @typedef {Object} DatabaseFields
 * @property {string} engine
 * @property {string} host
 * @property {string} port
 * @property {string} database
 * @property {string} username
 * @property {string} password
 * @property {string} connectionUri
 *
 * @typedef {Object} SecureNoteFields
 * @property {string} text
 *
 * @typedef {Object} VaultCollection
 * @property {string} id
 * @property {string} name
 * @property {string} createdAt
 * @property {string} updatedAt
 *
 * @typedef {Object} VaultEntry
 * @property {string} id
 * @property {string|null} collectionId
 * @property {EntryType} type
 * @property {string} title
 * @property {Object} fields
 * @property {string} notes
 * @property {string} createdAt
 * @property {string} updatedAt
 *
 * @typedef {Object} VaultPayload
 * @property {number} formatVersion
 * @property {string} vaultId
 * @property {number} revision
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {VaultCollection[]} collections
 * @property {VaultEntry[]} entries
 *
 * @typedef {Object} Preferences
 * @property {'light'|'dark'} theme
 * @property {number} autoLockMinutes
 */

/**
 * Generate a stable random UUID using Web Crypto API.
 * @returns {string}
 */
export function createId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Return current UTC ISO-8601 timestamp.
 * @returns {string}
 */
export function nowIso() {
  return new Date().toISOString();
}

/**
 * Return default empty fields object for an entry type.
 * @param {EntryType} type
 * @returns {Object}
 */
export function createDefaultFields(type) {
  switch (type) {
    case 'login':
      return { url: '', username: '', password: '' };
    case 'apiKey':
      return { provider: '', key: '' };
    case 'environment':
      return { environmentName: 'development', filename: '.env', rawText: '' };
    case 'database':
      return {
        engine: '',
        host: '',
        port: '',
        database: '',
        username: '',
        password: '',
        connectionUri: '',
      };
    case 'secureNote':
      return { text: '' };
    default:
      return {};
  }
}

/**
 * Create a new empty vault payload.
 * @param {string} [vaultId]
 * @returns {VaultPayload}
 */
export function createEmptyVault(vaultId = createId()) {
  const ts = nowIso();
  return {
    formatVersion: VAULT_FORMAT_VERSION,
    vaultId,
    revision: 1,
    createdAt: ts,
    updatedAt: ts,
    collections: [],
    entries: [],
  };
}

/**
 * Create a new collection object.
 * @param {string} name
 * @returns {VaultCollection}
 */
export function createCollection(name) {
  const ts = nowIso();
  return {
    id: createId(),
    name: String(name ?? '').trim(),
    createdAt: ts,
    updatedAt: ts,
  };
}

/**
 * Create a new entry object normalized for its entry type.
 * @param {{ type: EntryType, title: string, collectionId?: string|null, fields?: Object, notes?: string }} input
 * @returns {VaultEntry}
 */
export function createEntry(input) {
  const ts = nowIso();
  const defaults = createDefaultFields(input.type);
  const fields = { ...defaults };
  if (input.fields && typeof input.fields === 'object') {
    for (const key of Object.keys(defaults)) {
      if (input.fields[key] !== undefined && input.fields[key] !== null) {
        fields[key] = String(input.fields[key]);
      }
    }
  }
  return {
    id: createId(),
    collectionId: input.collectionId ? String(input.collectionId) : null,
    type: input.type,
    title: String(input.title ?? '').trim(),
    fields,
    notes: input.notes !== undefined && input.notes !== null ? String(input.notes) : '',
    createdAt: ts,
    updatedAt: ts,
  };
}

/**
 * Default non-secret application preferences.
 * @returns {Preferences}
 */
export function createDefaultPreferences() {
  return {
    theme: 'light',
    autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES,
  };
}

/**
 * Compute a short display fingerprint from a vaultId UUID.
 * @param {string} vaultId
 * @returns {string}
 */
export function shortVaultId(vaultId) {
  if (!vaultId || typeof vaultId !== 'string') return 'unknown';
  return vaultId.slice(0, 8).toUpperCase();
}
