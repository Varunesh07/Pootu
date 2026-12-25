'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, dialog, clipboard, session } = require('electron');

const VAULT_FILE = 'vault.pootu';
const TMP_FILE = 'vault.tmp';
const PREV_FILE = 'vault.prev.pootu';
const PREFS_FILE = 'preferences.json';
const MAX_VAULT_BYTES = 16 * 1024 * 1024; // 16 MiB
const MAX_CLIPBOARD_BYTES = 2 * 1024 * 1024; // 2 MiB
const ALLOWED_LOCK_VALUES = new Set([0, 1, 5, 15, 30]);

const CSP_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; img-src 'self' data:; connect-src 'none'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none';";

let mainWindow = null;

/**
 * Always store persistent vault & prefs in app.getPath('userData') (e.g. %APPDATA%\Pootu\),
 * NEVER beside process.execPath (Windows portable .exe extracts to a temp folder every launch).
 */
function getAppPaths() {
  const dir = app.getPath('userData');
  return {
    dir,
    vault: path.join(dir, VAULT_FILE),
    tmp: path.join(dir, TMP_FILE),
    prev: path.join(dir, PREV_FILE),
    prefs: path.join(dir, PREFS_FILE),
  };
}

function isUint8Array(val) {
  return val instanceof Uint8Array;
}

/**
 * Strict safe atomic vault replacement:
 *   write vault.tmp -> fsync -> read back & verify byte equality -> copy vault.pootu to vault.prev.pootu -> rename
 */
function writeAtomicVerified(paths, bytes) {
  if (!isUint8Array(bytes) || bytes.length === 0 || bytes.length > MAX_VAULT_BYTES) {
    throw new Error('INVALID_VAULT_BYTES');
  }
  fs.mkdirSync(paths.dir, { recursive: true });
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const fd = fs.openSync(paths.tmp, 'w');
  try {
    let written = 0;
    while (written < buf.length) {
      const n = fs.writeSync(fd, buf, written, buf.length - written, written);
      if (n <= 0) throw new Error('PARTIAL_WRITE');
      written += n;
    }
    fs.fsyncSync(fd);
  } catch (err) {
    try { fs.unlinkSync(paths.tmp); } catch {}
    throw new Error('STORAGE_WRITE_FAILED');
  } finally {
    fs.closeSync(fd);
  }

  let verify;
  try {
    verify = fs.readFileSync(paths.tmp);
  } catch {
    try { fs.unlinkSync(paths.tmp); } catch {}
    throw new Error('ATOMIC_VERIFY_FAILED');
  }
  if (verify.length !== buf.length || !verify.equals(buf)) {
    try { fs.unlinkSync(paths.tmp); } catch {}
    throw new Error('ATOMIC_VERIFY_FAILED');
  }

  if (fs.existsSync(paths.vault)) {
    fs.copyFileSync(paths.vault, paths.prev);
  }
  fs.renameSync(paths.tmp, paths.vault);

  return {
    path: paths.vault,
    bytes: buf.length,
    hasPrev: fs.existsSync(paths.prev),
  };
}

function sanitizePrefs(raw) {
  const theme = raw && raw.theme === 'dark' ? 'dark' : 'light';
  const rawLock = raw && typeof raw === 'object' ? raw.autoLockMinutes : undefined;
  const hasExplicitLock =
    rawLock !== undefined && rawLock !== null && rawLock !== '' && typeof rawLock !== 'boolean';
  const lockVal = hasExplicitLock ? Number(rawLock) : NaN;
  const autoLockMinutes = ALLOWED_LOCK_VALUES.has(lockVal) ? lockVal : 5;
  return { theme, autoLockMinutes };
}

function sanitizeDialogFilters(filters) {
  if (!Array.isArray(filters)) return [];
  const safe = [];
  for (const item of filters.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' ? item.name.slice(0, 64) : 'Files';
    const extensions = Array.isArray(item.extensions)
      ? item.extensions
          .filter((ext) => typeof ext === 'string' && /^[a-zA-Z0-9*]{1,16}$/.test(ext))
          .slice(0, 10)
      : [];
    if (extensions.length > 0) {
      safe.push({ name, extensions });
    }
  }
  return safe;
}

function assertTrustedSender(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    throw new Error('UNTRUSTED_IPC_SENDER');
  }
  const url = event.senderFrame?.url || '';
  if (!url.startsWith('file://')) {
    throw new Error('UNTRUSTED_IPC_ORIGIN');
  }
}

function registerIpcHandlers() {
  ipcMain.handle('vault:getInfo', (event) => {
    assertTrustedSender(event);
    const p = getAppPaths();
    return {
      platform: 'electron',
      vaultPath: p.vault,
      hasVault: fs.existsSync(p.vault),
      hasPrev: fs.existsSync(p.prev),
    };
  });

  ipcMain.handle('vault:load', (event) => {
    assertTrustedSender(event);
    const p = getAppPaths();
    if (!fs.existsSync(p.vault)) return null;
    const stat = fs.statSync(p.vault);
    if (stat.size > MAX_VAULT_BYTES) {
      throw new Error('VAULT_TOO_LARGE');
    }
    const buf = fs.readFileSync(p.vault);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  });

  ipcMain.handle('vault:save', (event, bytes) => {
    assertTrustedSender(event);
    if (!isUint8Array(bytes) || bytes.length === 0 || bytes.length > MAX_VAULT_BYTES) {
      throw new Error('INVALID_VAULT_BYTES');
    }
    return writeAtomicVerified(getAppPaths(), bytes);
  });

  ipcMain.handle('files:open', async (event, options) => {
    assertTrustedSender(event);
    const opts = options && typeof options === 'object' ? options : {};
    const title = typeof opts.title === 'string' ? opts.title.slice(0, 120) : 'Open File';
    const filters = sanitizeDialogFilters(opts.filters);
    const maxBytes =
      Number.isInteger(opts.maxBytes) && opts.maxBytes > 0 && opts.maxBytes <= MAX_VAULT_BYTES
        ? opts.maxBytes
        : MAX_VAULT_BYTES;

    const dialogOpts = {
      title,
      properties: ['openFile'],
      filters: filters.length > 0 ? filters : undefined,
    };
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);

    if (res.canceled || !res.filePaths || !res.filePaths[0]) {
      return { canceled: true };
    }
    const targetPath = res.filePaths[0];
    const stat = fs.statSync(targetPath);
    if (!stat.isFile()) {
      throw new Error('INVALID_INPUT');
    }
    if (stat.size > maxBytes) {
      throw new Error('FILE_TOO_LARGE');
    }
    const buf = fs.readFileSync(targetPath);
    return {
      canceled: false,
      name: path.basename(targetPath),
      bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
    };
  });

  ipcMain.handle('files:save', async (event, options) => {
    assertTrustedSender(event);
    if (!options || typeof options !== 'object') {
      throw new Error('INVALID_INPUT');
    }
    const bytes = options.bytes;
    if (!isUint8Array(bytes) || bytes.length > MAX_VAULT_BYTES) {
      throw new Error('INVALID_INPUT');
    }
    const title = typeof options.title === 'string' ? options.title.slice(0, 120) : 'Save File';
    const defaultName =
      typeof options.defaultName === 'string' && options.defaultName.length > 0
        ? path.basename(options.defaultName).slice(0, 120)
        : 'export.bin';
    const filters = sanitizeDialogFilters(options.filters);

    const dialogOpts = {
      title,
      defaultPath: defaultName,
      filters: filters.length > 0 ? filters : undefined,
    };
    const res = mainWindow
      ? await dialog.showSaveDialog(mainWindow, dialogOpts)
      : await dialog.showSaveDialog(dialogOpts);

    if (res.canceled || !res.filePath) {
      return { canceled: true };
    }
    const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    fs.writeFileSync(res.filePath, buf);
    return {
      canceled: false,
      name: path.basename(res.filePath),
    };
  });

  ipcMain.handle('clipboard:write', (event, text) => {
    assertTrustedSender(event);
    if (typeof text !== 'string') {
      throw new Error('INVALID_INPUT');
    }
    if (Buffer.byteLength(text, 'utf8') > MAX_CLIPBOARD_BYTES) {
      throw new Error('FIELD_TOO_LARGE');
    }
    clipboard.writeText(text);
    return { ok: true };
  });

  ipcMain.handle('clipboard:clear', (event) => {
    assertTrustedSender(event);
    clipboard.clear();
    return { ok: true };
  });

  ipcMain.handle('prefs:load', (event) => {
    assertTrustedSender(event);
    const p = getAppPaths();
    if (!fs.existsSync(p.prefs)) {
      return sanitizePrefs(null);
    }
    try {
      const text = fs.readFileSync(p.prefs, 'utf8');
      if (text.length > 4096) return sanitizePrefs(null);
      return sanitizePrefs(JSON.parse(text));
    } catch {
      return sanitizePrefs(null);
    }
  });

  ipcMain.handle('prefs:save', (event, rawPrefs) => {
    assertTrustedSender(event);
    const p = getAppPaths();
    const safe = sanitizePrefs(rawPrefs);
    fs.mkdirSync(p.dir, { recursive: true });
    fs.writeFileSync(p.prefs, JSON.stringify(safe, null, 2), 'utf8');
    return safe;
  });
}

function readInitialBackgroundColor() {
  try {
    const p = getAppPaths();
    if (fs.existsSync(p.prefs)) {
      const text = fs.readFileSync(p.prefs, 'utf8');
      if (text.length <= 4096) {
        const parsed = JSON.parse(text);
        if (parsed && parsed.theme === 'dark') return '#111417';
      }
    }
  } catch {
    // Fallback to light background
  }
  return '#f4f5f6';
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 820,
    minHeight: 560,
    title: 'Pootu',
    autoHideMenuBar: true,
    backgroundColor: readInitialBackgroundColor(),
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webSecurity: true,
    },
  });

  // Block popups, webviews, and external/unexpected navigation
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  // Enforce CSP header on responses in addition to index.html meta tag
  if (session.defaultSession) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [CSP_POLICY],
        },
      });
    });
    // Deny all runtime permission requests (camera, geolocation, notifications, etc.)
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, callback) => {
      callback(false);
    });
  }

  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
