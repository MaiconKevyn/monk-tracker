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

test('atualização e sincronização removem o desafio legado e preservam os registros', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monk-upgrade-'));
  t.after(() => fs.rmSync(dir, {recursive:true}));
  const file = path.join(dir, 'diario.json');
  let diary = change({}, 'mac', def, {...h, weekdays:[4]});
  diary = change(diary, 'mac', log, 10);
  diary = change(diary, 'mac', 'routineOrder', ['leitura']);
  diary = change(diary, 'phone', 'voice/entry/2026-12-03', {id:'leitura', unit:'páginas', amount:2, cancelled:false});
  const legacy = {...diary, focus:{device:'mac', n:5, value:{name:'Pacto', start:'2026-12-01', end:'2026-12-10', rule:'strict', habits:['leitura']}}};
  fs.writeFileSync(file, JSON.stringify(legacy));
  const store = createStore(dir);
  assert.deepEqual(store.read(), diary);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {...diary});
  const newer = change(diary, 'phone', 'log/leitura/2026-12-10', 8);
  assert.deepEqual(store.update({...legacy, ...newer}), newer);
  assert.deepEqual(createStore(dir).read(), newer);
  assert.deepEqual(merge(newer, {...legacy, focus:{device:'phone', n:6, value:null}}), newer);
});

test('toques em segundo plano do widget Diário somam doses de água e alternam check/uncheck sem perda', () => {
  const {contributions} = require('../web/model.js');
  let d = {};
  d = change(d, 'phone', 'habit/agua/2026-12-06', {name: 'Beber água', type: 'count', mode: 'dose', goal: 3, unit: 'L', doseMl: 500});
  d = change(d, 'phone', 'habit/academia/2026-12-06', {name: 'Ir à academia', type: 'check', goal: 1, unit: 'vez'});
  // Water +500 ml twice -> 1 L
  d = change(d, 'phone', 'voice/w1/2026-12-06', {id: 'agua', unit: 'L', amount: 0.5, cancelled: false});
  d = change(d, 'phone', 'voice/w2/2026-12-06', {id: 'agua', unit: 'L', amount: 0.5, cancelled: false});
  assert.equal(habits(d, '2026-12-06').find(h => h.id === 'agua').total, 1);

  // Check -> Uncheck -> Re-check academia
  d = change(d, 'phone', 'voice/c1/2026-12-06', {id: 'academia', unit: 'vez', amount: 1, cancelled: false, floor: true});
  assert.equal(habits(d, '2026-12-06').find(h => h.id === 'academia').total, 1);

  const seenAfterCheck = contributions(d, 'academia', '2026-12-06', 'vez');
  d = change(d, 'phone', 'log/academia/2026-12-06', {total: 0, seen: seenAfterCheck});
  assert.equal(habits(d, '2026-12-06').find(h => h.id === 'academia').total, 0);

  d = change(d, 'phone', 'voice/c2/2026-12-06', {id: 'academia', unit: 'vez', amount: 1, cancelled: false, floor: true});
  assert.equal(habits(d, '2026-12-06').find(h => h.id === 'academia').total, 1);
});
