'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {readBackupFile, MAX_IMPORT} = require('../desktop/backup.cjs');

test('backup size applies to bytes, accepts the precise limit and rejects one extra byte',async t=>{
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'monk-file-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file = path.join(dir,'sample.json');
  const raw = JSON.stringify({name:'Chá 💧',long:'x'.repeat(9*1024*1024)});
  const padded = raw + ' '.repeat(MAX_IMPORT-Buffer.byteLength(raw));
  assert.equal(MAX_IMPORT,16*1024*1024);
  await fs.writeFile(file,padded);
  assert.equal((await readBackupFile(file))===padded,true);
  await fs.appendFile(file,' ');
  assert.deepEqual(await readBackupFile(file),{tooLarge:true});
  await fs.writeFile(file,'');
  assert.equal(await readBackupFile(file),'');
  await fs.unlink(file);
  await assert.rejects(readBackupFile(file),{code:'ENOENT'});
});

test('every script loaded by the diary is also served by the Android WebView',async()=>{
  const html = await fs.readFile(path.join(__dirname,'../web/index.html'),'utf8');
  const activity = await fs.readFile(path.join(__dirname,'../android/app/src/main/java/app/retiro/habitos/MainActivity.java'),'utf8');
  const files = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m=>m[1]);
  assert.ok(files.includes('backup.js'));
  for (const name of files) {
    await fs.access(path.join(__dirname,'../web',name));
    assert.ok(activity.includes('Map.entry("' + name + '", "application/javascript")'),name);
  }
});
