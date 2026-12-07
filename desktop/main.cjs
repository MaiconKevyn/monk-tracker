const {app,BrowserWindow,ipcMain,Menu,nativeTheme,dialog} = require('electron');
const fs = require('node:fs');
const {endpoint} = require('../web/voice-model.js');
const os = require('node:os');
const path = require('node:path');
const {createStore,createServer,PORT} = require('./sync.cjs');
// Keep the existing diary, pairing key and Chromium profile across the rename.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), 'retiro'));
}
let win, server;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
  app.whenReady().then(() => {
    app.setName('Monk Habit Tracker');
    const store = createStore(app.getPath('userData'));
    const readPrivateSetting = name => {
      try {return fs.readFileSync(path.join(app.getPath('userData'),name),'utf8').trim();}
      catch {return '';}
    };
    server = createServer(store,()=>readPrivateSetting('gemini-galaxy'));
    ipcMain.handle('voice',async (_,payload)=>{
      const key=readPrivateSetting('gemini-mac');
      if(!key) return {error:'A credencial de voz do Mac está ausente.'};
      if(typeof payload!=='string' || payload.length>1800000) return {error:'Gravação muito longa.'};
      try {
        const response=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(35000),
          headers:{'content-type':'application/json','x-goog-api-key':key},body:payload});
        return {status:response.status,body:response.ok?await response.json():null};
      } catch { return {error:'Confira a conexão com a internet e tente novamente.'}; }
    });
    let networkError = '';
    server.on('error', () => {networkError = 'Não foi possível abrir a porta de sincronização. Feche outra cópia do Monk Habit Tracker e tente novamente.';});
    server.listen(PORT,'0.0.0.0');
    ipcMain.on('appearance', (_, source) => {
      if (['system', 'light', 'dark'].includes(source) && nativeTheme.themeSource !== source) {
        nativeTheme.themeSource = source;
      }
    });
    ipcMain.handle('sync',(_,data) => store.update(data));
    ipcMain.handle('cloud-code', () => readPrivateSetting('monk-cloud-code'));
    ipcMain.handle('export-diary', async (_, raw) => {
      const {filePath} = await dialog.showSaveDialog(win, {defaultPath:'diario-monk-' + new Date().toISOString().slice(0,10) + '.json'});
      if (!filePath) return false;
      const diary = require('../web/model.js').merge(JSON.parse(raw));
      await fs.promises.writeFile(filePath, JSON.stringify(diary), {mode:0o600});
      return true;
    });
    ipcMain.handle('import-diary', async () => {
      const {filePaths} = await dialog.showOpenDialog(win, {properties:['openFile'], filters:[{name:'Diário JSON',extensions:['json']}]});
      if (!filePaths.length) return null;
      if ((await fs.promises.stat(filePaths[0])).size > 8 * 1024 * 1024) throw Error('Arquivo muito grande');
      return fs.promises.readFile(filePaths[0],'utf8');
    });
    ipcMain.handle('pair',() => ({
      addresses: Object.values(os.networkInterfaces()).flat().filter(i=>i.family === 'IPv4' && !i.internal).map(i=>i.address),
      secret:store.secret.match(/.{4}/g).join('-'), error:networkError
    }));
    function open() {
      win = new BrowserWindow({width:1080,height:790,minWidth:420,minHeight:520,backgroundColor:nativeTheme.shouldUseDarkColors?'#191b2c':'#f6f1e4',
        webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
      win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
      win.webContents.on('will-navigate',e=>e.preventDefault());
      win.webContents.on('context-menu', (_, params) => {
        const items = params.isEditable ? [{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}] :
          params.selectionText ? [{role:'copy'}] : [];
        if (items.length) Menu.buildFromTemplate(items).popup({window:win});
      });
      win.loadFile(path.join(__dirname,'../web/index.html'));
      win.on('closed',()=>{win=null;});
    }
    const destinations = [['Diário','diary','1'],['Estatísticas','history','2'],['Ajustes','settings','3'],
      ['Sincronizar','sync','4'],['Aparência','appearance',',']];
    const navigation = destinations.map(([label,id,key])=>({
      label, accelerator:'Command+'+key, click:()=>win?.webContents.send('navigate',id)
    }));
    Menu.setApplicationMenu(Menu.buildFromTemplate([{role:'appMenu'},{role:'editMenu'},
      {label:'Navegar',submenu:navigation},{label:'Visualização',submenu:[{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'}]},{role:'windowMenu'}]));
    open();
    app.on('activate',()=>{if (!win) open();});
  });
  app.on('window-all-closed',()=>app.quit());
  app.on('before-quit',()=>server?.close());
}
