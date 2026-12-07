const {contextBridge,ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('MacRetiro',{
  onNavigate: callback => { ipcRenderer.on('navigate', (_, destination) => callback(destination)); },
  voice: payload => ipcRenderer.invoke('voice',payload),
  appearance: source => ipcRenderer.send('appearance',source),
  sync: data => ipcRenderer.invoke('sync',data),
  cloudCode: () => ipcRenderer.invoke('cloud-code'),
  exportDiary: data => ipcRenderer.invoke('export-diary',data),
  importDiary: () => ipcRenderer.invoke('import-diary'),
  pairing: () => ipcRenderer.invoke('pair')
});
