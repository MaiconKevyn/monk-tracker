const {contextBridge,ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('MacRetiro',{
  onNavigate: callback => { ipcRenderer.on('navigate', (_, destination) => callback(destination)); },
  voice: payload => ipcRenderer.invoke('voice',payload),
  appearance: source => ipcRenderer.send('appearance',source),
  sync: data => ipcRenderer.invoke('sync',data),
  pairing: () => ipcRenderer.invoke('pair')
});
