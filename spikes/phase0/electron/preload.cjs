'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Minimal, tightly scoped IPC surface — zero unrestricted Node.js access in renderer
contextBridge.exposeInMainWorld('pootuSpike', Object.freeze({
  getInfo: () => ipcRenderer.invoke('spike:getInfo'),
  saveVault: (bytes) => ipcRenderer.invoke('spike:saveVault', bytes),
  loadVault: () => ipcRenderer.invoke('spike:loadVault'),
  exportFile: (bytes) => ipcRenderer.invoke('spike:exportFile', bytes),
  importFile: () => ipcRenderer.invoke('spike:importFile'),
}));
