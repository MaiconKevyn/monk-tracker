const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes, createCipheriv, createDecipheriv } = require('node:crypto');
const { merge } = require('../web/model.js');
const MAX_BODY = 8 * 1024 * 1024;
const PORT = 43821;

function atomic(file, data) {
  fs.writeFileSync(file + '.tmp', data, {mode: 0o600});
  fs.renameSync(file + '.tmp', file);
}
function createStore(dir) {
  fs.mkdirSync(dir, {recursive:true, mode:0o700});
  const file = path.join(dir,'diario.json');
  const secretFile = path.join(dir,'pareamento');
  if (!fs.existsSync(secretFile)) atomic(secretFile,randomBytes(12).toString('hex'));
  const secret = fs.readFileSync(secretFile,'utf8');
  const backups = path.join(dir, 'backups');
  let data, damaged = false, revision = randomBytes(12).toString('hex');
  try {
    const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : {};
    data = merge(saved);
    if (Object.hasOwn(saved, 'focus')) atomic(file, JSON.stringify(data));
  } catch {
    // Refuse sync until an explicit restore. Never replace corrupt input with {}.
    damaged = true;
    data = null;
  }
  function latestBackup() {
    if (data && Object.keys(data).length) return JSON.stringify(data);
    if (!fs.existsSync(backups)) return null;
    for (const name of fs.readdirSync(backups).filter(s=>s.endsWith('.json')).sort().reverse()) {
      try {
        const candidate = merge(JSON.parse(fs.readFileSync(path.join(backups,name),'utf8')));
        if (Object.keys(candidate).length) return JSON.stringify(candidate);
      } catch { /* skip a bad snapshot and offer the next one */ }
    }
    return null;
  }
  function update(input) {
    if (damaged) throw Error('Restaure o diário no Mac antes de sincronizar.');
    const next = merge(data,input);
    if (Object.keys(next).some(k => next[k] !== data[k])) {
      if (Object.keys(data).length) {
        fs.mkdirSync(backups, {recursive:true, mode:0o700});
        const previous = path.join(backups, new Date().toISOString().slice(0,10) + '.json');
        if (!fs.existsSync(previous)) atomic(previous, JSON.stringify(data));
      }
      atomic(file,JSON.stringify(next));
      data = next;
      revision = randomBytes(12).toString('hex');
    }
    return data;
  }
  return {
    secret, read:()=>data, update, latestBackup, damaged:()=>damaged,
    original:()=>damaged ? fs.readFileSync(file,'utf8') : null,
    restore(input) {
      const next = merge(input);
      if (!Object.keys(next).length) throw Error('Cópia vazia');
      if (!damaged) return update(next);
      const original = path.join(dir,'diario-invalido-'+Date.now()+'.json');
      fs.copyFileSync(file,original,fs.constants.COPYFILE_EXCL);
      fs.chmodSync(original,0o600);
      atomic(file,JSON.stringify(next));
      data = next;
      damaged = false;
      revision = randomBytes(12).toString('hex');
      return data;
    },
    exchange(input,known) {
      if (damaged) throw Error('Diário indisponível');
      if (input != null) update(input);
      return {revision,data:known===revision ? null : data};
    }
  };
}
// Wire format: 12-byte random IV followed by AES-256-GCM ciphertext and a 16-byte tag.
// Direction-specific authenticated data prevents reflection of requests as responses.
function seal(secret, direction, value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(), iv);
  cipher.setAAD(Buffer.from(direction));
  return Buffer.concat([iv,cipher.update(JSON.stringify(value),'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');
}
function unseal(secret, direction, wire) {
  const raw = Buffer.from(wire,'base64');
  const cipher = createDecipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(),raw.subarray(0,12));
  cipher.setAAD(Buffer.from(direction));
  cipher.setAuthTag(raw.subarray(-16));
  return JSON.parse(Buffer.concat([cipher.update(raw.subarray(12,-16)),cipher.final()]).toString());
}
function createServer(store, galaxyKey = ()=>'') {
  return http.createServer({requestTimeout:15000, headersTimeout:10000}, async (req,res) => {
    if (req.method !== 'POST' || req.url !== '/v1/sync') { res.writeHead(404).end(); return; }
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) { res.writeHead(413).end(); return; }
        chunks.push(chunk);
      }
      const {nonce,data,version,revision} = unseal(store.secret,'retiro/request',Buffer.concat(chunks).toString());
      if (typeof nonce !== 'string' || nonce.length > 100) throw Error();
      if (version !== 3 && store.read()?.schema) throw Error('Atualize os dois aparelhos.');
      const result=version===3 ? {nonce,version,...store.exchange(data,revision)} : {nonce,data:store.update(data)};
      if(version===3 && !revision) result.voiceKey=galaxyKey();
      if(version===2) {result.version=2;result.voiceKey=galaxyKey();}
      const wire = seal(store.secret,'retiro/response',result);
      res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'}).end(wire);
    } catch { if (!res.headersSent) res.writeHead(400).end(); }
  });
}
module.exports = {createStore,createServer,PORT,seal,unseal};
