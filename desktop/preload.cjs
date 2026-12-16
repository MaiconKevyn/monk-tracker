const {contextBridge,ipcRenderer} = require('electron');
const version = process.argv.find(arg => arg.startsWith('--monk-version='))?.split('=')[1];
contextBridge.exposeInMainWorld('MacRetiro',{
  updateApp: action => ipcRenderer.invoke('app-update', action),
  appVersion: () => version,
  reminderMetrics: id => ipcRenderer.invoke('reminder-metrics',id),
  requestReminders: () => ipcRenderer.invoke('request-reminders'),
  scheduleReminders: batch => ipcRenderer.invoke('schedule-reminders',batch),
  onReminder: callback => ipcRenderer.on('reminder',(_,event)=>callback(event)),
  ackReminder: session => ipcRenderer.send('ack-reminder',session),
  onNavigate: callback => { ipcRenderer.on('navigate', (_, destination) => callback(destination)); },
  voice: payload => ipcRenderer.invoke('voice',payload),
  appearance: source => ipcRenderer.send('appearance',source),
  sync: data => ipcRenderer.invoke('sync',data),
  cloudCode: () => ipcRenderer.invoke('cloud-code'),
  exportDiary: (data,original) => ipcRenderer.invoke('export-diary',data,original),
  needsRecovery: () => ipcRenderer.sendSync('needs-recovery'),
  latestBackup: () => ipcRenderer.invoke('latest-backup'),
  restoreDiary: data => ipcRenderer.invoke('restore-diary',data),
  exchangeJSON: (text,revision) => ipcRenderer.invoke('exchange-json',text,revision),
  importDiary: () => ipcRenderer.invoke('import-diary'),
  pairing: () => ipcRenderer.invoke('pair')
});
