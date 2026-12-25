import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ENTRY_TYPES,
  ENTRY_TYPE_LABELS,
  ENTRY_TYPE_PLURAL_LABELS,
  shortVaultId,
} from '../core/models.js';
import { getSafeErrorMessage } from '../core/errors.js';
import { useSession } from './SessionContext.jsx';
import {
  addEntryToVault,
  deleteEntryFromVault,
  updateEntryInVault,
} from '../features/entries/entryService.js';
import {
  addCollectionToVault,
  countEntriesInCollection,
  deleteCollectionFromVault,
  listCollections,
  renameCollectionInVault,
} from '../features/collections/collectionService.js';
import { filterAndSearchEntries } from '../features/entries/search.js';
import { EntryDetail } from '../features/entries/EntryDetail.jsx';
import { EntryEditor } from '../features/entries/EntryEditor.jsx';
import {
  CollectionDeleteDialog,
  CollectionNameDialog,
} from '../features/collections/CollectionManager.jsx';
import { PasswordGeneratorModal } from '../features/generator/PasswordGeneratorModal.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { BrandMark } from '../components/BrandMark.jsx';

export function VaultWorkspace({ onImportEnv, onExportEnv, renderSettingsView }) {
  const {
    payload,
    saveVault,
    lockVault,
    preferences,
    toggleTheme,
    clearClipboard,
    showToast,
  } = useSession();

  const [typeFilter, setTypeFilter] = useState('all');
  const [collectionFilter, setCollectionFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [editorState, setEditorState] = useState(null); // null | { mode: 'create', type } | { mode: 'edit', entryId }
  const [activeView, setActiveView] = useState('vault'); // 'vault' | 'settings'
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [genOpen, setGenOpen] = useState(false);
  const [colDialog, setColDialog] = useState(null); // null | { mode: 'create' } | { mode: 'rename', collection }
  const [colToDelete, setColToDelete] = useState(null);
  const [entryToDelete, setEntryToDelete] = useState(null);
  const [pendingNavAction, setPendingNavAction] = useState(null);

  const searchInputRef = useRef(null);
  const addMenuRef = useRef(null);
  const editorDirtyRef = useRef(false);

  function guardedNavigate(action) {
    if (editorState && editorDirtyRef.current) {
      setPendingNavAction(() => action);
      return;
    }
    action();
  }

  // Desktop keyboard shortcuts: Ctrl+F focus search, Ctrl+L lock vault, Esc close dropdown
  useEffect(() => {
    function onKeyDown(e) {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setActiveView('vault');
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 0);
      } else if (mod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        lockVault(null);
      } else if (e.key === 'Escape' && addMenuOpen) {
        e.preventDefault();
        setAddMenuOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lockVault, addMenuOpen]);

  useEffect(() => {
    if (!addMenuOpen) return undefined;
    function onPointerDown(e) {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target)) {
        setAddMenuOpen(false);
      }
    }
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [addMenuOpen]);

  const collections = useMemo(() => (payload ? listCollections(payload) : []), [payload]);
  const collectionMap = useMemo(() => {
    const map = new Map();
    for (const c of collections) map.set(c.id, c.name);
    return map;
  }, [collections]);

  const filteredEntries = useMemo(() => {
    if (!payload) return [];
    return filterAndSearchEntries(payload.entries, payload.collections, {
      query: searchQuery,
      typeFilter,
      collectionFilter,
    });
  }, [payload, searchQuery, typeFilter, collectionFilter]);

  const selectedEntry = useMemo(() => {
    if (!payload || !selectedId) return null;
    return payload.entries.find((e) => e.id === selectedId) ?? null;
  }, [payload, selectedId]);

  const typeCounts = useMemo(() => {
    const counts = { all: 0, login: 0, apiKey: 0, environment: 0, database: 0, secureNote: 0 };
    if (!payload) return counts;
    counts.all = payload.entries.length;
    for (const e of payload.entries) {
      if (counts[e.type] !== undefined) counts[e.type] += 1;
    }
    return counts;
  }, [payload]);

  const uncategorizedCount = useMemo(() => {
    if (!payload) return 0;
    return payload.entries.reduce((acc, e) => (e.collectionId === null ? acc + 1 : acc), 0);
  }, [payload]);

  function openCreateEntry(type) {
    setAddMenuOpen(false);
    guardedNavigate(() => {
      setActiveView('vault');
      setEditorState({ mode: 'create', type });
    });
  }

  function selectCategory(type) {
    guardedNavigate(() => {
      setActiveView('vault');
      setTypeFilter(type);
      setEditorState(null);
    });
  }

  function selectCollection(colId) {
    guardedNavigate(() => {
      setActiveView('vault');
      setCollectionFilter(colId);
      setEditorState(null);
    });
  }

  async function handleSaveEntry(normalized) {
    try {
      let savedId = null;
      await saveVault((current) => {
        if (editorState?.mode === 'edit' && editorState.entryId) {
          const res = updateEntryInVault(current, editorState.entryId, normalized);
          savedId = res.entry.id;
          return res.vault;
        }
        const res = addEntryToVault(current, normalized);
        savedId = res.entry.id;
        return res.vault;
      });
      setSelectedId(savedId);
      setEditorState(null);
      showToast(editorState?.mode === 'edit' ? 'Entry updated.' : 'Entry saved.');
    } catch (err) {
      showToast(getSafeErrorMessage(err), 'danger');
      throw err;
    }
  }

  async function handleConfirmDeleteEntry() {
    if (!entryToDelete) return;
    const id = entryToDelete.id;
    try {
      await saveVault((current) => deleteEntryFromVault(current, id));
      if (selectedId === id) setSelectedId(null);
      setEditorState(null);
      setEntryToDelete(null);
      showToast('Entry deleted.');
    } catch (err) {
      showToast(getSafeErrorMessage(err), 'danger');
    }
  }

  async function handleSaveCollection(name) {
    try {
      await saveVault((current) => {
        if (colDialog?.mode === 'rename' && colDialog.collection) {
          return renameCollectionInVault(current, colDialog.collection.id, name).vault;
        }
        return addCollectionToVault(current, name).vault;
      });
      showToast(colDialog?.mode === 'rename' ? 'Collection renamed.' : 'Collection created.');
      setColDialog(null);
    } catch (err) {
      showToast(getSafeErrorMessage(err), 'danger');
      throw err;
    }
  }

  async function handleConfirmDeleteCollection(collectionId, mode) {
    try {
      await saveVault((current) => deleteCollectionFromVault(current, collectionId, mode).vault);
      if (collectionFilter === collectionId) {
        setCollectionFilter('all');
      }
      if (mode === 'deleteEntries' && selectedEntry?.collectionId === collectionId) {
        setSelectedId(null);
      }
      setColToDelete(null);
      showToast(
        mode === 'deleteEntries'
          ? 'Collection and its entries deleted.'
          : 'Collection deleted; entries moved to Uncategorized.'
      );
    } catch (err) {
      showToast(getSafeErrorMessage(err), 'danger');
    }
  }

  const listPaneTitle = useMemo(() => {
    if (searchQuery.trim()) return `Search: "${searchQuery.trim()}"`;
    if (collectionFilter === 'uncategorized') return 'Uncategorized';
    if (collectionFilter !== 'all') return collectionMap.get(collectionFilter) || 'Collection';
    if (typeFilter === 'all') return 'All Entries';
    return ENTRY_TYPE_PLURAL_LABELS[typeFilter] || 'Entries';
  }, [searchQuery, collectionFilter, collectionMap, typeFilter]);

  function getEntrySubtitle(entry) {
    if (entry.type === 'login') return entry.fields?.username || entry.fields?.url || '';
    if (entry.type === 'apiKey') return entry.fields?.provider || '';
    if (entry.type === 'environment') return entry.fields?.environmentName || entry.fields?.filename || '';
    if (entry.type === 'database') return entry.fields?.engine || entry.fields?.host || '';
    if (entry.type === 'secureNote') return 'Encrypted note';
    return '';
  }

  const defaultCollectionIdForNew =
    collectionFilter !== 'all' && collectionFilter !== 'uncategorized' ? collectionFilter : null;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-left">
          <div className="auth-brand">
            <BrandMark />
            <span>Pootu</span>
          </div>
          <span className="type-badge accent mono" title={`Vault ID: ${payload?.vaultId}`}>
            {shortVaultId(payload?.vaultId)} · r{payload?.revision}
          </span>
        </div>

        <div className="app-header-center">
          <label htmlFor="vault-search" className="sr-only">
            Search titles, providers, and collections
          </label>
          <input
            id="vault-search"
            ref={searchInputRef}
            className="input"
            style={{ height: 32, fontSize: 13 }}
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setActiveView('vault');
            }}
            placeholder="Search titles, providers, collections… (Ctrl+F)"
            autoComplete="off"
          />
        </div>

        <div className="app-header-right">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => clearClipboard()}
            title="Clear system clipboard"
          >
            Clear clipboard
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setGenOpen(true)}
            title="Open password generator"
          >
            Generator
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={toggleTheme}
            title="Toggle light or dark theme"
          >
            {preferences.theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          {renderSettingsView && (
            <button
              type="button"
              className={`btn btn-sm ${activeView === 'settings' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                if (activeView === 'settings') {
                  setActiveView('vault');
                } else {
                  guardedNavigate(() => {
                    setActiveView('settings');
                    setEditorState(null);
                  });
                }
              }}
            >
              Settings
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => lockVault(null)}
            title="Lock vault (Ctrl+L)"
          >
            Lock
          </button>
        </div>
      </header>

      <div className="workspace">
        {/* Sidebar */}
        <aside className="sidebar" aria-label="Vault navigation">
          <div ref={addMenuRef} style={{ marginBottom: 14, position: 'relative' }}>
            <button
              type="button"
              className="btn btn-primary btn-full btn-sm"
              onClick={() => setAddMenuOpen((o) => !o)}
              aria-expanded={addMenuOpen}
            >
              + New Entry
            </button>
            {addMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: 34,
                  left: 0,
                  right: 0,
                  zIndex: 40,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 6,
                  boxShadow: 'var(--shadow-md)',
                  padding: 4,
                }}
              >
                {ENTRY_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="nav-item"
                    onClick={() => openCreateEntry(t)}
                  >
                    <span className="nav-item-label">{ENTRY_TYPE_LABELS[t]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="sidebar-section">
            <div className="sidebar-section-header">
              <span>Categories</span>
            </div>
            <button
              type="button"
              className={`nav-item ${activeView === 'vault' && typeFilter === 'all' && collectionFilter === 'all' ? 'active' : ''}`}
              onClick={() => {
                guardedNavigate(() => {
                  setActiveView('vault');
                  setTypeFilter('all');
                  setCollectionFilter('all');
                  setEditorState(null);
                });
              }}
            >
              <span className="nav-item-label">All Entries</span>
              <span className="nav-count">{typeCounts.all}</span>
            </button>
            {ENTRY_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                className={`nav-item ${activeView === 'vault' && typeFilter === t ? 'active' : ''}`}
                onClick={() => selectCategory(t)}
              >
                <span className="nav-item-label">{ENTRY_TYPE_PLURAL_LABELS[t]}</span>
                <span className="nav-count">{typeCounts[t]}</span>
              </button>
            ))}
          </div>

          <div className="sidebar-section">
            <div className="sidebar-section-header">
              <span>Collections</span>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                style={{ width: 20, height: 20, fontSize: 14 }}
                onClick={() => setColDialog({ mode: 'create' })}
                title="Create new collection"
                aria-label="Create new collection"
              >
                +
              </button>
            </div>
            <button
              type="button"
              className={`nav-item ${activeView === 'vault' && collectionFilter === 'uncategorized' ? 'active' : ''}`}
              onClick={() => selectCollection('uncategorized')}
            >
              <span className="nav-item-label">Uncategorized</span>
              <span className="nav-count">{uncategorizedCount}</span>
            </button>
            {collections.map((col) => {
              const count = countEntriesInCollection(payload, col.id);
              return (
                <div
                  key={col.id}
                  style={{ display: 'flex', alignItems: 'center', gap: 2 }}
                >
                  <button
                    type="button"
                    className={`nav-item ${activeView === 'vault' && collectionFilter === col.id ? 'active' : ''}`}
                    onClick={() => selectCollection(col.id)}
                  >
                    <span className="nav-item-label">{col.name}</span>
                    <span className="nav-count">{count}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    style={{ width: 22, height: 22, fontSize: 11, flexShrink: 0 }}
                    onClick={() => setColDialog({ mode: 'rename', collection: col })}
                    title={`Rename ${col.name}`}
                    aria-label={`Rename ${col.name}`}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    style={{ width: 22, height: 22, fontSize: 11, flexShrink: 0, color: 'var(--danger)' }}
                    onClick={() => setColToDelete(col)}
                    title={`Delete ${col.name}`}
                    aria-label={`Delete ${col.name}`}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Main Content */}
        {activeView === 'settings' && renderSettingsView ? (
          <main className="detail-pane">
            {renderSettingsView({ onBack: () => setActiveView('vault') })}
          </main>
        ) : (
          <>
            {/* Entry List */}
            <section className="list-pane" aria-label="Entries list">
              <div className="list-pane-header">
                <span className="list-pane-title">{listPaneTitle}</span>
                <span className="nav-count">{filteredEntries.length}</span>
              </div>
              <div className="list-scroll">
                {filteredEntries.length === 0 ? (
                  <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                    <div style={{ marginBottom: 10 }}>
                      {searchQuery.trim()
                        ? 'No matching titles, providers, or collections.'
                        : 'No entries here yet.'}
                    </div>
                    {(searchQuery.trim() || typeFilter !== 'all' || collectionFilter !== 'all') && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setSearchQuery('');
                          setTypeFilter('all');
                          setCollectionFilter('all');
                        }}
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                ) : (
                  filteredEntries.map((entry) => {
                    const subtitle = getEntrySubtitle(entry);
                    const colName = entry.collectionId ? collectionMap.get(entry.collectionId) : null;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        className={`entry-row ${selectedId === entry.id && !editorState ? 'active' : ''}`}
                        onClick={() => {
                          setAddMenuOpen(false);
                          if (selectedId === entry.id && !editorState) return;
                          guardedNavigate(() => {
                            setSelectedId(entry.id);
                            setEditorState(null);
                          });
                        }}
                      >
                        <div className="entry-row-top">
                          <span className="entry-row-title">{entry.title}</span>
                          <span className="type-badge">{ENTRY_TYPE_LABELS[entry.type]}</span>
                        </div>
                        <div className="entry-row-meta">
                          {subtitle && <span>{subtitle}</span>}
                          {subtitle && colName && <span>·</span>}
                          {colName && <span>{colName}</span>}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {/* Detail / Editor */}
            <main className="detail-pane">
              {editorState ? (
                <EntryEditor
                  entry={editorState.mode === 'edit' ? selectedEntry : null}
                  entryType={editorState.mode === 'create' ? editorState.type : undefined}
                  collections={collections}
                  defaultCollectionId={defaultCollectionIdForNew}
                  onSave={handleSaveEntry}
                  onCancel={() => {
                    editorDirtyRef.current = false;
                    setEditorState(null);
                  }}
                  onDirtyChange={(dirty) => {
                    editorDirtyRef.current = dirty;
                  }}
                  onImportEnv={onImportEnv}
                  onExportEnv={onExportEnv}
                />
              ) : selectedEntry ? (
                <EntryDetail
                  entry={selectedEntry}
                  collectionName={
                    selectedEntry.collectionId ? collectionMap.get(selectedEntry.collectionId) : null
                  }
                  onEdit={(entry) => setEditorState({ mode: 'edit', entryId: entry.id })}
                  onDelete={(entry) => setEntryToDelete(entry)}
                  onExportEnv={onExportEnv}
                />
              ) : (
                <EmptyState
                  title="Select or create an entry"
                  description="Store website logins, API keys, verbatim .env files, database credentials, and secure notes locally."
                  action={
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => openCreateEntry(typeFilter === 'all' ? 'login' : typeFilter)}
                    >
                      + Create {ENTRY_TYPE_LABELS[typeFilter === 'all' ? 'login' : typeFilter]}
                    </button>
                  }
                />
              )}
            </main>
          </>
        )}
      </div>

      {/* Modals */}
      <PasswordGeneratorModal open={genOpen} onClose={() => setGenOpen(false)} />

      <CollectionNameDialog
        open={Boolean(colDialog)}
        mode={colDialog?.mode || 'create'}
        initialName={colDialog?.collection?.name || ''}
        onSave={handleSaveCollection}
        onCancel={() => setColDialog(null)}
      />

      <CollectionDeleteDialog
        open={Boolean(colToDelete)}
        collection={colToDelete}
        entryCount={colToDelete ? countEntriesInCollection(payload, colToDelete.id) : 0}
        onConfirm={handleConfirmDeleteCollection}
        onCancel={() => setColToDelete(null)}
      />

      <ConfirmDialog
        open={Boolean(entryToDelete)}
        title={`Delete "${entryToDelete?.title || 'entry'}"?`}
        message="This will permanently remove this entry from your vault. Consider exporting an encrypted backup first if unsure."
        confirmLabel="Delete entry"
        confirmVariant="danger"
        onConfirm={handleConfirmDeleteEntry}
        onCancel={() => setEntryToDelete(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingNavAction)}
        title="Discard unsaved changes?"
        message="You have unsaved edits on this entry. Navigating away will discard them."
        confirmLabel="Discard"
        confirmVariant="danger"
        onConfirm={() => {
          const action = pendingNavAction;
          editorDirtyRef.current = false;
          setPendingNavAction(null);
          action?.();
        }}
        onCancel={() => setPendingNavAction(null)}
      />
    </div>
  );
}
