/**
 * Pure immutable collection service operating on VaultPayload snapshots.
 * Supports create, rename, and explicit safe delete (move to Uncategorized vs cascade delete).
 */

import { createCollection, nowIso } from '../../core/models.js';
import { validateCollectionName } from '../../core/validation.js';
import { ERROR_CODES, PootuError } from '../../core/errors.js';

/**
 * List collections sorted alphabetically by name (case-insensitive).
 */
export function listCollections(vault) {
  return [...vault.collections].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
}

/**
 * Add a collection immutably.
 */
export function addCollectionToVault(vault, name) {
  const validName = validateCollectionName(name);
  const collection = createCollection(validName);
  return {
    vault: {
      ...vault,
      collections: [...vault.collections, collection],
    },
    collection,
  };
}

/**
 * Rename an existing collection immutably.
 */
export function renameCollectionInVault(vault, collectionId, nextName) {
  const validName = validateCollectionName(nextName);
  const idx = vault.collections.findIndex((c) => c.id === collectionId);
  if (idx === -1) {
    throw new PootuError(ERROR_CODES.COLLECTION_NOT_FOUND);
  }
  const existing = vault.collections[idx];
  const updated = {
    ...existing,
    name: validName,
    updatedAt: nowIso(),
  };
  const collections = vault.collections.slice();
  collections[idx] = updated;
  return {
    vault: {
      ...vault,
      collections,
    },
    collection: updated,
  };
}

/**
 * Delete a collection explicitly choosing either:
 *   - 'moveToUncategorized' (default): keeps all entries and sets collectionId = null
 *   - 'deleteEntries': removes the collection and all entries belonging to it
 *
 * @param {import('../../core/models.js').VaultPayload} vault
 * @param {string} collectionId
 * @param {'moveToUncategorized'|'deleteEntries'} [mode]
 */
export function deleteCollectionFromVault(vault, collectionId, mode = 'moveToUncategorized') {
  const exists = vault.collections.some((c) => c.id === collectionId);
  if (!exists) {
    throw new PootuError(ERROR_CODES.COLLECTION_NOT_FOUND);
  }
  const collections = vault.collections.filter((c) => c.id !== collectionId);
  let entries;
  let affectedCount = 0;

  if (mode === 'deleteEntries') {
    entries = vault.entries.filter((e) => {
      if (e.collectionId === collectionId) {
        affectedCount += 1;
        return false;
      }
      return true;
    });
  } else {
    const ts = nowIso();
    entries = vault.entries.map((e) => {
      if (e.collectionId === collectionId) {
        affectedCount += 1;
        return { ...e, collectionId: null, updatedAt: ts };
      }
      return e;
    });
  }

  return {
    vault: {
      ...vault,
      collections,
      entries,
    },
    affectedCount,
    mode,
  };
}

/**
 * Count entries assigned to a specific collection.
 */
export function countEntriesInCollection(vault, collectionId) {
  return vault.entries.reduce((acc, e) => (e.collectionId === collectionId ? acc + 1 : acc), 0);
}
