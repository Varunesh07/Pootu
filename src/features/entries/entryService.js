/**
 * Pure immutable entry service operating on VaultPayload snapshots.
 * Validates type, fields, size limits, and collection references.
 */

import { createDefaultFields, createEntry, nowIso } from '../../core/models.js';
import { validateEntry } from '../../core/validation.js';
import { ERROR_CODES, PootuError } from '../../core/errors.js';

/**
 * List entries sorted alphabetically by title (case-insensitive).
 * @param {import('../../core/models.js').VaultPayload} vault
 * @returns {import('../../core/models.js').VaultEntry[]}
 */
export function listEntries(vault) {
  return [...vault.entries].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
}

/**
 * Return a single entry by ID or null.
 */
export function getEntryById(vault, entryId) {
  return vault.entries.find((e) => e.id === entryId) ?? null;
}

/**
 * Add a validated entry to a vault payload (immutable update).
 */
export function addEntryToVault(vault, input) {
  const collectionId = input.collectionId || null;
  if (collectionId && !vault.collections.some((c) => c.id === collectionId)) {
    throw new PootuError(ERROR_CODES.COLLECTION_NOT_FOUND);
  }
  const entry = createEntry({ ...input, collectionId });
  validateEntry(entry);
  return {
    vault: {
      ...vault,
      entries: [...vault.entries, entry],
    },
    entry,
  };
}

/**
 * Update an existing entry immutably (preserves id and createdAt).
 */
export function updateEntryInVault(vault, entryId, patch) {
  const idx = vault.entries.findIndex((e) => e.id === entryId);
  if (idx === -1) {
    throw new PootuError(ERROR_CODES.ENTRY_NOT_FOUND);
  }
  const existing = vault.entries[idx];
  const nextCollectionId =
    patch.collectionId !== undefined ? patch.collectionId || null : existing.collectionId;
  if (nextCollectionId && !vault.collections.some((c) => c.id === nextCollectionId)) {
    throw new PootuError(ERROR_CODES.COLLECTION_NOT_FOUND);
  }

  const defaults = createDefaultFields(existing.type);
  const nextFields = { ...defaults, ...existing.fields };
  if (patch.fields && typeof patch.fields === 'object') {
    for (const key of Object.keys(defaults)) {
      if (patch.fields[key] !== undefined && patch.fields[key] !== null) {
        nextFields[key] = String(patch.fields[key]);
      }
    }
  }

  const updated = {
    ...existing,
    title: patch.title !== undefined ? String(patch.title).trim() : existing.title,
    collectionId: nextCollectionId,
    fields: nextFields,
    notes: patch.notes !== undefined ? String(patch.notes) : existing.notes,
    updatedAt: nowIso(),
  };

  validateEntry(updated);

  const entries = vault.entries.slice();
  entries[idx] = updated;
  return {
    vault: {
      ...vault,
      entries,
    },
    entry: updated,
  };
}

/**
 * Delete an entry by ID immutably.
 */
export function deleteEntryFromVault(vault, entryId) {
  const exists = vault.entries.some((e) => e.id === entryId);
  if (!exists) {
    throw new PootuError(ERROR_CODES.ENTRY_NOT_FOUND);
  }
  return {
    ...vault,
    entries: vault.entries.filter((e) => e.id !== entryId),
  };
}

/**
 * Move an entry to a target collection (or null for Uncategorized).
 */
export function moveEntryToCollection(vault, entryId, collectionId) {
  return updateEntryInVault(vault, entryId, { collectionId: collectionId || null });
}
