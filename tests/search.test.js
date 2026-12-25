import { describe, it, expect } from 'vitest';
import { createEmptyVault } from '../src/core/models.js';
import { addCollectionToVault } from '../src/features/collections/collectionService.js';
import { addEntryToVault } from '../src/features/entries/entryService.js';
import { filterAndSearchEntries } from '../src/features/entries/search.js';

describe('unlocked-only search', () => {
  it('matches titles, API key providers, and collection names while NEVER matching secret values', () => {
    let vault = createEmptyVault();
    const col = addCollectionToVault(vault, 'Harbor Analytics');
    vault = col.vault;

    vault = addEntryToVault(vault, {
      type: 'login',
      title: 'Dashboard Login',
      collectionId: col.collection.id,
      fields: {
        url: 'https://hidden-url-token.invalid',
        username: 'secret-user-zzz',
        password: 'SUPER_SECRET_PASSWORD_XYZ',
      },
      notes: 'SECRET_NOTE_TOKEN_999',
    }).vault;

    vault = addEntryToVault(vault, {
      type: 'apiKey',
      title: 'Billing Key',
      collectionId: null,
      fields: {
        provider: 'RazorpaySandbox',
        key: 'sk_live_NEVER_INDEX_ME',
      },
    }).vault;

    vault = addEntryToVault(vault, {
      type: 'environment',
      title: 'Staging Env',
      collectionId: null,
      fields: {
        environmentName: 'staging',
        filename: '.env',
        rawText: 'DB_PASS=NEVER_SEARCHABLE_VALUE',
      },
    }).vault;

    // Matches title
    expect(filterAndSearchEntries(vault.entries, vault.collections, { query: 'dashboard' }).length).toBe(1);
    // Matches API key provider
    expect(filterAndSearchEntries(vault.entries, vault.collections, { query: 'razorpay' }).length).toBe(1);
    // Matches collection name
    expect(filterAndSearchEntries(vault.entries, vault.collections, { query: 'harbor' }).length).toBe(1);

    // Must NOT match secrets, passwords, usernames, notes, or raw .env text
    expect(filterAndSearchEntries(vault.entries, vault.collections, { query: 'SUPER_SECRET_PASSWORD_XYZ' }).length).toBe(0);
    expect(filterAndSearchEntries(vault.entries, vault.collections, { query: 'NEVER_INDEX_ME' }).length).toBe(0);
    expect(filterAndSearchEntries(vault.entries, vault.collections, { query: 'NEVER_SEARCHABLE_VALUE' }).length).toBe(0);
    expect(filterAndSearchEntries(vault.entries, vault.collections, { query: 'SECRET_NOTE_TOKEN_999' }).length).toBe(0);
    expect(filterAndSearchEntries(vault.entries, vault.collections, { query: 'secret-user-zzz' }).length).toBe(0);

    // Category & collection filters
    expect(filterAndSearchEntries(vault.entries, vault.collections, { typeFilter: 'apiKey' }).length).toBe(1);
    expect(filterAndSearchEntries(vault.entries, vault.collections, { collectionFilter: 'uncategorized' }).length).toBe(2);
  });
});
