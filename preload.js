const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  setMode:  (mode) => ipcRenderer.send('setMode', mode),
  chip:     (idx) => ipcRenderer.send('chip', idx),
  setPanel: (side, idx) => ipcRenderer.send('setPanel', side, idx),
  swap:     () => ipcRenderer.send('swap'),
  reload:   (i) => ipcRenderer.send('reload', i),
  fit:      (i) => ipcRenderer.send('fit', i),
  zoom:     (i, delta) => ipcRenderer.send('zoom', i, delta),
  ready:    () => ipcRenderer.send('ready'),
  onState:  (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
});
