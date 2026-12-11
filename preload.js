const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('player', {
  onMedia: fn => ipcRenderer.on('media', (_, m) => fn(m)),
  onHover: fn => ipcRenderer.on('hover', (_, h) => fn(h)),
  onWinPos: fn => ipcRenderer.on('winpos', (_, b) => fn(b)),
  control: cmd => ipcRenderer.send('control', cmd),
  lyrics: q => ipcRenderer.invoke('lyrics', q),
  quit: () => ipcRenderer.send('quit'),
  resize: (w, h) => ipcRenderer.send('resize', w, h),
  resizeDone: () => ipcRenderer.send('resize-done'),
});
