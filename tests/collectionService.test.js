import { describe, it, expect } from 'vitest';
import { createEmptyVault } from '../src/core/models.js';
import {
  addCollectionToVault,
  renameCollectionInVault,
  deleteCollectionFromVault,
  countEntriesInCollection,
} from '../src/features/collections/collectionService.js';
import { addEntryToVault } from '../src/features/entries/entryService.js';

describe('collectionService', () => {
  it('creates, renames, and safely deletes collections (default move vs cascade delete)', () => {
    let vault = createEmptyVault();
    const c1 = addCollectionToVault(vault, 'Project Alpha');
    vault = c1.vault;
    const c2 = addCollectionToVault(vault, 'Project Beta');
    vault = c2.vault;

    vault = addEntryToVault(vault, {
      type: 'login',
      title: 'Alpha Login',
      collectionId: c1.collection.id,
      fields: { username: 'u', password: 'p', url: '' },
    }).vault;
    vault = addEntryToVault(vault, {
      type: 'apiKey',
      title: 'Beta Key',
      collectionId: c2.collection.id,
      fields: { provider: 'Mock', key: 'k' },
    }).vault;

    expect(countEntriesInCollection(vault, c1.collection.id)).toBe(1);

    const renamed = renameCollectionInVault(vault, c1.collection.id, 'Alpha Renamed');
    vault = renamed.vault;
    expect(vault.collections.find((c) => c.id === c1.collection.id).name).toBe('Alpha Renamed');

    // Default delete moves entries to Uncategorized
    const moved = deleteCollectionFromVault(vault, c1.collection.id);
    vault = moved.vault;
    expect(moved.mode).toBe('moveToUncategorized');
    expect(moved.affectedCount).toBe(1);
    expect(vault.entries.length).toBe(2);
    expect(vault.entries.find((e) => e.title === 'Alpha Login').collectionId).toBeNull();

    // Explicit deleteEntries removes collection and its entries
    const cascaded = deleteCollectionFromVault(vault, c2.collection.id, 'deleteEntries');
    vault = cascaded.vault;
    expect(cascaded.affectedCount).toBe(1);
    expect(vault.entries.length).toBe(1);
    expect(vault.collections.length).toBe(0);
  });
});
