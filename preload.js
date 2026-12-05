const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deskCat', {
  onKey: (fn) => ipcRenderer.on('key', (_e, d) => fn(d)),
  onClick: (fn) => ipcRenderer.on('click', (_e, d) => fn(d)),
  onCursor: (fn) => ipcRenderer.on('cursor', (_e, d) => fn(d)),
  onToast: (fn) => ipcRenderer.on('toast', (_e, d) => fn(d)),
  onSettings: (fn) => ipcRenderer.on('settings', (_e, d) => fn(d)),
  setIgnore: (ignore) => ipcRenderer.send('set-ignore', ignore),
  dragStart: () => ipcRenderer.send('drag-start'),
});
