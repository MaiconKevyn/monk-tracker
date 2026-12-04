const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createServer,createStore,seal,unseal} = require('../desktop/sync.cjs');
const {change,merge,habits} = require('../web/model.js');
const h = {name:'Leitura',type:'count',goal:10,unit:'páginas'};
const def = 'habit/leitura/2026-12-03';
const log = 'log/leitura/2026-12-03';

test('edições offline convergem em qualquer ordem e uma repetição é idempotente',()=>{
  const initial=change({},'mac',def,h);
  const a=change(initial,'mac',log,4);
  const b=change(initial,'android','log/leitura/2026-12-04',7);
  assert.deepEqual(merge(a,b),merge(b,a));
  assert.deepEqual(merge(a,b),merge(a,b,a,b));
  const conflict=change(initial,'android',log,8);
  assert.equal(merge(a,conflict)[log].value,merge(conflict,a)[log].value);
  assert.equal(change(merge(a,conflict),'android',log,0)[log].value,0);
});
test('alterar a meta e arquivar preservam o diário anterior',()=>{
  let data=change({},'mac',def,h);
  data=change(data,'mac',log,4);
  data=change(data,'mac','habit/leitura/2026-12-04',{...h,goal:20});
  data=change(data,'mac','habit/leitura/2026-12-06',null);
  assert.equal(habits(data,'2026-12-02').length,0);
  assert.equal(habits(data,'2026-12-03')[0].total,4);
  assert.equal(habits(data,'2026-12-03')[0].goal,10);
  assert.equal(habits(data,'2026-12-05')[0].goal,20);
  assert.equal(habits(data,'2026-12-06').length,0);
});
test('dois clientes, persistência após reinício e rejeição de códigos inválidos',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'retiro-test-'));
  const store=createStore(dir);
  const server=createServer(store);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true});});
  const url='http://127.0.0.1:'+server.address().port+'/v1/sync';
  async function send(secret,data) {
    return fetch(url,{method:'POST',body:seal(secret,'retiro/request',{nonce:'test',data})});
  }
  store.update(change({},'mac',def,h));
  const phone=change({},'phone',log,3);
  const res=await send(store.secret,phone);
  assert.equal(res.status,200);
  const result=unseal(store.secret,'retiro/response',await res.text());
  assert.equal(result.nonce,'test');
  assert.equal(habits(result.data,'2026-12-03')[0].total,3);
  assert.deepEqual(store.read(),createStore(dir).read());
  assert.equal((await send('wrong',{})).status,400);
  assert.equal((await send(store.secret,{'unexpected':42})).status,400);
  assert.equal(store.read()[log].value,3);
});
test('a sequência conta dias completos e deixa o dia em aberto até a virada',()=>{
  let data=change({},'phone',def,h);
  data=change(data,'phone',log,10);
  const {streak}=require('../web/model.js');
  assert.equal(streak(data,'2026-12-04'),1);
  data=change(data,'mac','log/leitura/2026-12-04',10);
  assert.equal(streak(data,'2026-12-04'),2);
  assert.equal(streak(data,'2026-12-06'),0);
});
