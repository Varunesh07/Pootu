import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ENTRY_TYPES,
  ENTRY_TYPE_LABELS,
  ENTRY_TYPE_PLURAL_LABELS,
  shortVaultId,
} from '../core/models.js';
import { getSafeErrorMessage } from '../core/errors.js';
import { useSession } from './SessionContext.jsx';
import { resolveAndroidBackAction } from './androidLifecycle.js';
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

export function VaultWorkspace({
  onImportEnv,
  onExportEnv,
  canShareEnv = false,
  hasExternalModal = false,
  onCloseExternalModal,
  renderSettingsView,
}) {
  const {
    platform,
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileDetailActive, setMobileDetailActive] = useState(false);
  const [genOpen, setGenOpen] = useState(false);
  const [colDialog, setColDialog] = useState(null); // null | { mode: 'create' } | { mode: 'rename', collection }
  const [colToDelete, setColToDelete] = useState(null);
  const [entryToDelete, setEntryToDelete] = useState(null);
  const [pendingNavAction, setPendingNavAction] = useState(null);

  const searchInputRef = useRef(null);
  const mobileSearchInputRef = useRef(null);
  const addMenuRef = useRef(null);
  const editorDirtyRef = useRef(false);
  const editorCancelRef = useRef(null);

  function guardedNavigate(action) {
    if (editorState && editorDirtyRef.current) {
      setPendingNavAction(() => action);
      return;
    }
    action();
  }

  // Keep latest navigation state in ref for Capacitor hardware back-button listener
  const navStateRef = useRef({});
  navStateRef.current = {
    hasExternalModal,
    onCloseExternalModal,
    genOpen,
    colDialog,
    colToDelete,
    entryToDelete,
    pendingNavAction,
    addMenuOpen,
    mobileNavOpen,
    editorState,
    activeView,
    mobileDetailActive,
  };

  // Android hardware/gesture back button navigation
  useEffect(() => {
    if (!platform.lifecycle?.addBackButtonListener) return undefined;
    let handle = null;
    let disposed = false;

    Promise.resolve(
      platform.lifecycle.addBackButtonListener(() => {
        const s = navStateRef.current;
        const hasModal = Boolean(
          s.hasExternalModal ||
            s.genOpen ||
            s.colDialog ||
            s.colToDelete ||
            s.entryToDelete ||
            s.pendingNavAction ||
            s.addMenuOpen
        );
        const action = resolveAndroidBackAction({
          hasOpenModal: hasModal,
          drawerOpen: s.mobileNavOpen,
          isEditing: Boolean(s.editorState),
          activeView: s.activeView,
          isMobileDetailActive: s.mobileDetailActive,
        });

        switch (action) {
          case 'close_modal':
            if (s.pendingNavAction) setPendingNavAction(null);
            else if (s.entryToDelete) setEntryToDelete(null);
            else if (s.colToDelete) setColToDelete(null);
            else if (s.colDialog) setColDialog(null);
            else if (s.genOpen) setGenOpen(false);
            else if (s.addMenuOpen) setAddMenuOpen(false);
            else if (s.hasExternalModal) s.onCloseExternalModal?.();
            break;
          case 'close_drawer':
            setMobileNavOpen(false);
            break;
          case 'cancel_editor':
            if (editorCancelRef.current) {
              editorCancelRef.current();
            } else {
              setEditorState(null);
              setMobileDetailActive(Boolean(selectedId));
            }
            break;
          case 'leave_settings':
            setActiveView('vault');
            setMobileDetailActive(false);
            break;
          case 'back_to_list':
            setMobileDetailActive(false);
            break;
          case 'minimize_app':
          default:
            platform.lifecycle.minimizeApp?.();
            break;
        }
      })
    ).then((sub) => {
      if (disposed) sub?.remove?.();
      else handle = sub;
    });

    return () => {
      disposed = true;
      handle?.remove?.();
    };
  }, [platform, selectedId]);

  // Desktop keyboard shortcuts: Ctrl+F focus search, Ctrl+L lock vault, Esc close dropdown
  useEffect(() => {
    function onKeyDown(e) {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setActiveView('vault');
        setMobileDetailActive(false);
        setTimeout(() => {
          const target =
            typeof window !== 'undefined' && window.innerWidth <= 768
              ? mobileSearchInputRef.current
              : searchInputRef.current;
          target?.focus();
          target?.select();
        }, 0);
      } else if (mod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        lockVault(null);
      } else if (e.key === 'Escape') {
        if (addMenuOpen) {
          e.preventDefault();
          setAddMenuOpen(false);
        } else if (mobileNavOpen) {
          e.preventDefault();
          setMobileNavOpen(false);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lockVault, addMenuOpen, mobileNavOpen]);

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
    setMobileNavOpen(false);
    guardedNavigate(() => {
      setActiveView('vault');
      setEditorState({ mode: 'create', type });
      setMobileDetailActive(true);
    });
  }

  function selectCategory(type) {
    setMobileNavOpen(false);
    guardedNavigate(() => {
      setActiveView('vault');
      setTypeFilter(type);
      setEditorState(null);
      setMobileDetailActive(false);
    });
  }

  function selectCollection(colId) {
    setMobileNavOpen(false);
    guardedNavigate(() => {
      setActiveView('vault');
      setCollectionFilter(colId);
      setEditorState(null);
      setMobileDetailActive(false);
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
      setMobileDetailActive(true);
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
      if (selectedId === id) {
        setSelectedId(null);
        setMobileDetailActive(false);
      }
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
        setMobileDetailActive(false);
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

  const isDetailScreenVisible = activeView === 'settings' || mobileDetailActive;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-left">
          <button
            type="button"
            className="btn btn-ghost btn-icon mobile-only"
            onClick={() => setMobileNavOpen((o) => !o)}
            aria-label="Open navigation menu"
            aria-expanded={mobileNavOpen}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <div className="auth-brand">
            <BrandMark />
            <span>Pootu</span>
          </div>
          <span className="type-badge accent mono desktop-only" title={`Vault ID: ${payload?.vaultId}`}>
            {shortVaultId(payload?.vaultId)} · r{payload?.revision}
          </span>
        </div>

        <div className="app-header-center desktop-only">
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
            className="btn btn-ghost btn-sm desktop-only"
            onClick={() => clearClipboard()}
            title="Clear system clipboard"
          >
            Clear clipboard
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm desktop-only"
            onClick={() => setGenOpen(true)}
            title="Open password generator"
          >
            Generator
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm desktop-only"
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
                  setMobileDetailActive(false);
                } else {
                  guardedNavigate(() => {
                    setActiveView('settings');
                    setEditorState(null);
                    setMobileDetailActive(true);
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

      <div className={`workspace ${isDetailScreenVisible ? 'mobile-detail-active' : ''}`}>
        {mobileNavOpen && (
          <div
            className="drawer-backdrop mobile-only"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Sidebar / Mobile Drawer */}
        <aside className={`sidebar ${mobileNavOpen ? 'mobile-open' : ''}`} aria-label="Vault navigation">
          <div className="mobile-only drawer-header">
            <div className="auth-brand">
              <BrandMark />
              <span>Pootu</span>
              <span className="type-badge accent mono" style={{ fontSize: 10 }}>
                {shortVaultId(payload?.vaultId)} · r{payload?.revision}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-sm"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
            >
              ✕
            </button>
          </div>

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
                  top: 'calc(100% + 4px)',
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
                setMobileNavOpen(false);
                guardedNavigate(() => {
                  setActiveView('vault');
                  setTypeFilter('all');
                  setCollectionFilter('all');
                  setEditorState(null);
                  setMobileDetailActive(false);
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
                style={{ width: 28, height: 28, fontSize: 15 }}
                onClick={() => {
                  setMobileNavOpen(false);
                  setColDialog({ mode: 'create' });
                }}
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
                    style={{ width: 28, height: 28, fontSize: 12, flexShrink: 0 }}
                    onClick={() => {
                      setMobileNavOpen(false);
                      setColDialog({ mode: 'rename', collection: col });
                    }}
                    title={`Rename ${col.name}`}
                    aria-label={`Rename ${col.name}`}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    style={{ width: 28, height: 28, fontSize: 12, flexShrink: 0, color: 'var(--danger)' }}
                    onClick={() => {
                      setMobileNavOpen(false);
                      setColToDelete(col);
                    }}
                    title={`Delete ${col.name}`}
                    aria-label={`Delete ${col.name}`}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>

          <div className="sidebar-section mobile-only drawer-tools">
            <div className="sidebar-section-header">
              <span>Tools</span>
            </div>
            <button
              type="button"
              className="nav-item"
              onClick={() => {
                setMobileNavOpen(false);
                setGenOpen(true);
              }}
            >
              <span className="nav-item-label">Password generator</span>
            </button>
            <button
              type="button"
              className="nav-item"
              onClick={() => {
                setMobileNavOpen(false);
                clearClipboard();
              }}
            >
              <span className="nav-item-label">Clear clipboard</span>
            </button>
            <button
              type="button"
              className="nav-item"
              onClick={() => toggleTheme()}
            >
              <span className="nav-item-label">
                Switch to {preferences.theme === 'dark' ? 'light' : 'dark'} theme
              </span>
            </button>
          </div>
        </aside>

        {/* Main Content */}
        {activeView === 'settings' && renderSettingsView ? (
          <main className="detail-pane">
            {renderSettingsView({
              onBack: () => {
                setActiveView('vault');
                setMobileDetailActive(false);
              },
            })}
          </main>
        ) : (
          <>
            {/* Entry List */}
            <section className="list-pane" aria-label="Entries list">
              <div className="mobile-only mobile-search-bar">
                <label htmlFor="vault-search-mobile" className="sr-only">
                  Search titles, providers, and collections
                </label>
                <input
                  id="vault-search-mobile"
                  ref={mobileSearchInputRef}
                  className="input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setActiveView('vault');
                  }}
                  placeholder="Search titles, providers, collections…"
                  autoComplete="off"
                />
              </div>
              <div className="list-pane-header">
                <span className="list-pane-title">{listPaneTitle}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="nav-count">{filteredEntries.length}</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm mobile-only"
                    onClick={() => openCreateEntry(typeFilter === 'all' ? 'login' : typeFilter)}
                  >
                    + Add
                  </button>
                </div>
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
                          if (selectedId === entry.id && !editorState) {
                            setMobileDetailActive(true);
                            return;
                          }
                          guardedNavigate(() => {
                            setSelectedId(entry.id);
                            setEditorState(null);
                            setMobileDetailActive(true);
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
                    if (!selectedId) setMobileDetailActive(false);
                  }}
                  onDirtyChange={(dirty) => {
                    editorDirtyRef.current = dirty;
                  }}
                  cancelRef={editorCancelRef}
                  onImportEnv={onImportEnv}
                  onExportEnv={onExportEnv}
                />
              ) : selectedEntry ? (
                <EntryDetail
                  entry={selectedEntry}
                  collectionName={
                    selectedEntry.collectionId ? collectionMap.get(selectedEntry.collectionId) : null
                  }
                  onEdit={(entry) => {
                    setEditorState({ mode: 'edit', entryId: entry.id });
                    setMobileDetailActive(true);
                  }}
                  onDelete={(entry) => setEntryToDelete(entry)}
                  onExportEnv={onExportEnv}
                  canShareEnv={canShareEnv}
                  onBack={() => setMobileDetailActive(false)}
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
