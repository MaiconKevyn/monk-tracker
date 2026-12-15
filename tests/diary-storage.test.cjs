'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const create = require('../web/diary-storage.js');
const {merge, change} = require('../web/model.js');

const date = '2026-12-14';
const log = 'log/x/' + date;
const large = merge(Object.fromEntries(Array.from({length:3000}, (_,i) =>
  ['log/h'+i+'/'+date, {n:i+1,device:'mac',value:1}])));
const base = JSON.stringify(large);
const journal = 'monk.diaryChanges';

function setup(raw=base) {
  const storage = {
    retiroData:raw,
    setItem(k,v) {this[k]=v;},
    getItem(k) {return this[k] ?? null;},
    removeItem(k) {delete this[k];}
  };
  const native = {
    base:raw, changes:'{}',
    readDiarySnapshot() {return this.base;},
    readDiaryChanges() {return this.changes;},
    saveDiarySnapshot(text) {this.base=text;this.changes='{}';return true;},
    saveDiaryChanges(text) {this.changes=text;return true;}
  };
  const reports=[];
  const open = () => create(storage,native,merge,saved=>reports.push(saved));
  const db = open();
  const {diary} = db.read();
  return {storage,native,db,open,reports,diary};
}
function mark(db,diary,value,key=log) {
  const edits={};
  const next=change(diary,'android',key,value,edits);
  db.persist(next,edits);
  return next;
}

test('small diaries and old Android bridges still write complete copies',()=>{
  for (const raw of ['{}',base]) {
    const {storage,native,db,diary}=setup(raw);
    if (raw===base) delete native.saveDiaryChanges;
    const next=mark(db,diary,1);
    assert.equal(storage.retiroData,JSON.stringify(next));
    assert.equal(native.base,storage.retiroData);
    assert.equal(storage[journal],undefined);
  }
});

test('large diaries coalesce repeated edits across restarts and survive loss of either copy',()=>{
  const {storage,native,db,open,diary}=setup();
  let map=mark(db,diary,1);
  const resumed=open();
  map=mark(resumed,resumed.read().diary,2,'log/y/'+date);
  map=mark(resumed,map,0);
  assert.equal(native.base,base);
  assert.equal(storage.retiroData,base);
  assert.equal(storage[journal],native.changes);
  assert.deepEqual(Object.keys(JSON.parse(native.changes)),[log,'log/y/'+date]);
  delete storage.retiroData;delete storage[journal];
  const restored=open().read();
  assert.equal(restored.consolidate,true);
  assert.deepEqual(restored.diary,map);
  storage.retiroData=base;storage[journal]=native.changes;
  native.base=native.changes='{}';
  assert.deepEqual(open().read().diary,map);
});

test('a crash between writes, opposite conflicts and a stale journal use register clocks',()=>{
  const {db,storage,native,open,diary}=setup();
  const first=mark(db,diary,1);
  const second=mark(db,first,0);
  native.changes=JSON.stringify({[log]:first[log]});
  assert.deepEqual(open().read().diary,second);
  const other=change(first,'z',log,3);
  native.changes=JSON.stringify({[log]:other[log]});
  assert.deepEqual(open().read().diary,other);
  storage.retiroData=native.base=JSON.stringify(other);
  native.changes=storage[journal];
  assert.deepEqual(open().read().diary,other);
});

test('quota fallback writes a full base, a rejected save never leaks into a later journal',()=>{
  const {db,storage,native,diary,open}=setup();
  const first=mark(db,diary,1);
  const set=storage.setItem;
  storage.setItem=()=>{throw Object.assign(Error('quota'),{name:'QuotaExceededError'});};
  assert.throws(()=>mark(db,first,2,'log/failed/'+date),/quota/);
  assert.deepEqual(open().read().diary,first);
  storage.setItem=set;
  const next=mark(db,first,3);
  assert.deepEqual(open().read().diary,next);
  storage.setItem=function(k,v){if(k===journal)throw Object.assign(Error(),{name:'QuotaExceededError'});set.call(this,k,v);};
  const last=mark(db,next,4);
  assert.equal(native.base,JSON.stringify(last));
  assert.equal(native.changes,'{}');
  assert.equal(storage[journal],undefined);
});

test('failed mirror warns and the next write or retry repairs the entire native copy',()=>{
  for(const retry of [true,false]){
    const {db,native,diary,open,reports}=setup();
    native.saveDiaryChanges=()=>{throw Error('no space');};
    let next=mark(db,diary,1);
    assert.deepEqual(reports,[false]);
    assert.deepEqual(open().read().diary,next);
    if(retry)db.retry(next);
    else next=mark(db,next,2,'log/y/'+date);
    assert.equal(native.base,JSON.stringify(next));
    assert.deepEqual(reports,[false,true]);
    assert.deepEqual(open().read().diary,next);
  }
});

test('corrupt or orphaned journals suspend writes and preserve every valid fragment',()=>{
  const {storage,native,db,open,diary}=setup();
  const first=mark(db,diary,1);
  native.changes='{';
  let loaded=open().read();
  assert.equal(loaded.recovery.snapshot,true);
  assert.deepEqual(loaded.diary,first);
  native.changes=storage[journal];
  storage[journal]='null';
  loaded=open().read();
  assert.equal(loaded.recovery.snapshot,false);
  assert.equal(JSON.parse(loaded.recovery.raw).changes,'null');
  assert.deepEqual(loaded.diary,first);
  storage[journal]=native.changes;
  delete storage.retiroData;
  native.base='{}';
  assert.ok(open().read().recovery);
  assert.equal(native.changes,storage[journal]);
});

test('recursive schema and negative-balance repairs are included in an incremental save',()=>{
  const {db,open}=setup();
  const habit={name:'Estudar',type:'count',unit:'min',goal:30,mode:'count'};
  const start=change(change(large,'mac','habit/x/'+date,habit),'mac',log,1);
  db.persist(start);
  const event=amount=>({id:'x',amount,unit:'min',cancelled:false});
  const a=mark(db,start,event(-1),'voice/a/'+date);
  assert.deepEqual(open().read().diary,a);
  const concurrent=merge(a,change(start,'mac','voice/b/'+date,event(-1)));
  db.persist(concurrent);
  const next=mark(db,concurrent,event(1),'voice/c/'+date);
  assert.notDeepEqual(next[log],concurrent[log]);
  assert.equal(JSON.stringify(open().read().diary),JSON.stringify(next));
});

test('bounded journal consolidates without losing edits, including after failed cleanup',()=>{
  const {db,native,diary,open,storage}=setup();
  const edits={};
  let next=mark(db,diary,1);
  for(let i=0;i<180;i++) {
    const key='voice/e'+i+'/'+date;
    edits[key]={n:4000+i,device:'mac',value:{id:'x',unit:'min',amount:1,cancelled:false}};
  }
  next=merge(next,edits);
  storage.removeItem=()=>{throw Error('interrupted');};
  db.persist(next,edits);
  assert.equal(native.base,JSON.stringify(next));
  assert.equal(native.changes,'{}');
  assert.deepEqual(open().read().diary,next);
});

test('desktop can reopen unsynced edits and consolidate them on an external merge',()=>{
  const {storage}=setup();
  const open=()=>create(storage,undefined,merge);
  const db=open();
  const next=mark(db,db.read().diary,1);
  assert.equal(storage.retiroData,base);
  assert.deepEqual(open().read().diary,next);
  const synced=merge(next,change(large,'remote','log/y/'+date,1));
  db.persist(synced);
  assert.equal(storage[journal],undefined);
  assert.deepEqual(open().read().diary,synced);
});

function limitedWebView() {
  const {gzipSync, gunzipSync} = require('node:zlib');
  const env = setup();
  const {storage, native} = env;
  native.packDiary = text => gzipSync(text).toString('base64');
  native.unpackDiary = encoded => gunzipSync(Buffer.from(encoded,'base64')).toString();
  const write = storage.setItem;
  storage.setItem = function(k,v) {
    if (v.length > 50000) throw Object.assign(Error('full'),{name:'QuotaExceededError'});
    write.call(this,k,v);
  };
  return env;
}

test('quota keeps two independent copies and replays journal changes over the packed base',()=>{
  const {storage,native,open,db,diary}=limitedWebView();
  const updated=change(diary,'mac','habit/x/'+date,{name:'Água 💧',type:'count',unit:'ml',goal:2000});
  db.persist(updated);
  const saved=storage.retiroData;
  assert.match(saved,/^gzip:/);
  assert.equal(native.base,JSON.stringify(updated));
  assert.equal(open().read().consolidate,false);
  const resumed=open();
  const latest=mark(resumed,resumed.read().diary,500);
  assert.equal(storage.retiroData,saved);
  assert.equal(storage[journal],native.changes);
  assert.deepEqual(open().read().diary,latest);
  native.base=native.changes='{}';
  const recovered=open().read();
  assert.equal(recovered.consolidate,true);
  assert.deepEqual(recovered.diary,latest);
});

test('a rejected compact write leaves the old base, unsynced journal and native mirror untouched',()=>{
  for(const failure of ['pack','write','access']){
    const {storage,native,db,open,diary}=limitedWebView();
    const current=mark(db,diary,1);
    const old=[storage.retiroData,storage[journal],native.base,native.changes];
    let tried=false;
    if(failure==='pack')native.packDiary=()=>null;
    if(failure==='write')storage.setItem=()=>{throw Object.assign(Error('full'),{name:'QuotaExceededError'});};
    if(failure==='access'){
      native.packDiary=()=>{tried=true;};
      storage.setItem=()=>{throw Error('denied');};
    }
    assert.throws(()=>db.persist(change(current,'mac',log,2)),/full|denied/);
    assert.equal(tried,false);
    assert.deepEqual([storage.retiroData,storage[journal],native.base,native.changes],old);
    assert.deepEqual(open().read().diary,current);
  }
});

test('a damaged compressed base preserves the original and exposes the intact native diary for recovery',()=>{
  for(const fail of [()=>null,()=>{throw Error('invalid gzip')},undefined]) {
    const {storage,native,db,open,diary}=limitedWebView();
    db.persist(diary);
    storage.retiroData='gzip:damaged';
    native.unpackDiary=fail;
    const result=open().read();
    assert.equal(result.recovery.raw,'gzip:damaged');
    assert.equal(result.recovery.snapshot,false);
    assert.deepEqual(result.diary,diary);
    assert.equal(result.consolidate,false);
  }
});

test('an imported revision shares the journal with newer local edits on both copies',async()=>{
  const {prepareRestore}=require('../web/model.js');
  const {diary,db,storage,native,open}=setup();
  const local=mark(db,diary,4);
  const revised='log/h0/'+date;
  const incoming={...diary,[revised]:{n:9000,device:'mac',value:2}};
  const {edits,diary:combined}=await prepareRestore(local,incoming);
  db.persist(combined,edits);
  assert.equal(storage.retiroData,base);
  assert.equal(native.base,base);
  assert.equal(native.changes,storage[journal]);
  assert.deepEqual(Object.keys(JSON.parse(native.changes)),[log,revised]);
  assert.deepEqual(open().read().diary,combined);
  assert.equal(combined[log].value,4);
  assert.equal(combined[revised].value,2);
  const final=mark(db,combined,5,revised);
  assert.equal(final[revised].n,9001);
  assert.deepEqual(open().read().diary,final);
});
