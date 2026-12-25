import { describe, it, expect } from 'vitest';
import { createEmptyVault } from '../src/core/models.js';
import { addCollectionToVault } from '../src/features/collections/collectionService.js';
import {
  addEntryToVault,
  updateEntryInVault,
  deleteEntryFromVault,
  listEntries,
  moveEntryToCollection,
} from '../src/features/entries/entryService.js';
import { ERROR_CODES } from '../src/core/errors.js';

describe('entryService CRUD for all 5 types', () => {
  it('creates, updates, moves, lists, and deletes all 5 entry types immutably', () => {
    let vault = createEmptyVault();
    const colRes = addCollectionToVault(vault, 'Demo App');
    vault = colRes.vault;
    const colId = colRes.collection.id;

    const samples = [
      { type: 'login', title: 'Synthetic Portal', fields: { url: 'https://demo.invalid', username: 'alice', password: 'dummy-pw-1' } },
      { type: 'apiKey', title: 'Cloud Token', fields: { provider: 'MockCloud', key: 'sk_dummy_123' } },
      { type: 'environment', title: 'Prod .env', fields: { environmentName: 'production', filename: '.env.prod', rawText: '# comment\nKEY="val"\n' } },
      { type: 'database', title: 'Local DB', fields: { engine: 'Postgres', host: '127.0.0.1', port: '5432', database: 'demo', username: 'pg', password: 'pw', connectionUri: '' } },
      { type: 'secureNote', title: 'Recovery Codes', fields: { text: 'DUMMY-CODE-1\nDUMMY-CODE-2' } },
    ];

    const createdIds = [];
    for (const s of samples) {
      const res = addEntryToVault(vault, { ...s, collectionId: colId });
      vault = res.vault;
      createdIds.push(res.entry.id);
    }

    expect(listEntries(vault).length).toBe(5);

    // Update login
    const updated = updateEntryInVault(vault, createdIds[0], {
      title: 'Synthetic Portal Updated',
      fields: { username: 'bob' },
    });
    expect(updated.entry.fields.username).toBe('bob');
    expect(updated.entry.fields.password).toBe('dummy-pw-1'); // preserved!
    vault = updated.vault;

    // Move to Uncategorized
    const moved = moveEntryToCollection(vault, createdIds[0], null);
    expect(moved.entry.collectionId).toBeNull();
    vault = moved.vault;

    // Delete entry
    const afterDelete = deleteEntryFromVault(vault, createdIds[4]);
    expect(afterDelete.entries.length).toBe(4);
  });

  it('rejects unknown collection references, invalid types, and missing entry IDs', () => {
    const vault = createEmptyVault();
    expect(() =>
      addEntryToVault(vault, { type: 'login', title: 'Bad Col', collectionId: 'missing-id', fields: {} })
    ).toThrowError(expect.objectContaining({ code: ERROR_CODES.COLLECTION_NOT_FOUND }));

    expect(() =>
      addEntryToVault(vault, { type: 'nope', title: 'Bad Type', fields: {} })
    ).toThrowError(expect.objectContaining({ code: ERROR_CODES.INVALID_ENTRY_TYPE }));

    expect(() => deleteEntryFromVault(vault, 'missing-entry')).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.ENTRY_NOT_FOUND })
    );
  });
});
