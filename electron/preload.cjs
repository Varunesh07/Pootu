'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Minimal, strictly scoped IPC surface — zero unrestricted Node.js access in renderer.
contextBridge.exposeInMainWorld(
  'pootuAPI',
  Object.freeze({
    vault: Object.freeze({
      getInfo: () => ipcRenderer.invoke('vault:getInfo'),
      load: () => ipcRenderer.invoke('vault:load'),
      save: (bytes) => ipcRenderer.invoke('vault:save', bytes),
    }),
    files: Object.freeze({
      openFile: (options) => ipcRenderer.invoke('files:open', options),
      saveFile: (options) => ipcRenderer.invoke('files:save', options),
    }),
    clipboard: Object.freeze({
      writeText: (text) => ipcRenderer.invoke('clipboard:write', text),
      clear: () => ipcRenderer.invoke('clipboard:clear'),
    }),
    preferences: Object.freeze({
      load: () => ipcRenderer.invoke('prefs:load'),
      save: (prefs) => ipcRenderer.invoke('prefs:save', prefs),
    }),
  })
);
