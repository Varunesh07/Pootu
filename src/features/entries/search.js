/**
 * Unlocked-only, in-memory search & filter utility.
 * Intentionally matches ONLY:
 *   - entry titles
 *   - API key provider names
 *   - assigned collection/project names
 *
 * NEVER indexes or matches secret values (passwords, API keys, URIs, .env text, secure note text, notes).
 */

/**
 * Filter entries by category, collection, and non-secret search query.
 * @param {import('../../core/models.js').VaultEntry[]} entries
 * @param {import('../../core/models.js').VaultCollection[]} collections
 * @param {{
 *   query?: string,
 *   typeFilter?: string,        // 'all' | EntryType
 *   collectionFilter?: string,  // 'all' | 'uncategorized' | collectionId
 * }} [filters]
 * @returns {import('../../core/models.js').VaultEntry[]}
 */
export function filterAndSearchEntries(entries, collections, filters = {}) {
  const query = String(filters.query ?? '').trim().toLowerCase();
  const typeFilter = filters.typeFilter || 'all';
  const collectionFilter = filters.collectionFilter || 'all';

  const collectionNames = new Map();
  for (const col of collections) {
    collectionNames.set(col.id, String(col.name ?? '').toLowerCase());
  }

  return entries
    .filter((entry) => {
      if (typeFilter !== 'all' && entry.type !== typeFilter) {
        return false;
      }
      if (collectionFilter === 'uncategorized') {
        if (entry.collectionId !== null) return false;
      } else if (collectionFilter !== 'all') {
        if (entry.collectionId !== collectionFilter) return false;
      }

      if (query.length === 0) return true;

      const titleMatch = String(entry.title ?? '').toLowerCase().includes(query);
      if (titleMatch) return true;

      if (entry.type === 'apiKey') {
        const providerMatch = String(entry.fields?.provider ?? '').toLowerCase().includes(query);
        if (providerMatch) return true;
      }

      if (entry.collectionId) {
        const colName = collectionNames.get(entry.collectionId) || '';
        if (colName.includes(query)) return true;
      }

      return false;
    })
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
}
