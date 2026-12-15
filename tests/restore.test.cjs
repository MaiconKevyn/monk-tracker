'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {merge, change, prepareRestore, habits} = require('../web/model.js');

const day = '2026-12-14';
const key = 'log/agua/' + day;
const habit = 'habit/agua/' + day;
const voice = 'voice/abc/' + day;
const rec = (n, value, device='local') => ({n, device, value});
const base = merge({
  [habit]:rec(1, {name:'Água', type:'count', goal:3, unit:'L'}),
  [key]:rec(8, 1)
});
const batch = n => Object.fromEntries(Array.from({length:n}, (_,i) =>
  ['log/h'+i+'/'+day, rec(i+1, 1)]));

test('restore counts winning revisions and leaves the original map untouched',async()=>{
  const incoming = {
    [habit]:rec(1, null, 'a'), [key]:rec(8, 2, 'z'),
    [voice]:rec(21, {id:'agua', unit:'L', amount:0.5, cancelled:false}),
    focus:rec(33, null)
  };
  const plan = await prepareRestore(base, incoming);
  assert.deepEqual([plan.count,plan.added,plan.updated],[3,1,1]);
  assert.deepEqual(Object.keys(plan.edits),[key,voice]);
  assert.deepEqual(plan.diary,merge(base,incoming));
  assert.deepEqual(habits(plan.diary,day),habits(merge(base,incoming),day));
  assert.equal(habits(plan.diary,day)[0].total,2.5);
  assert.equal(change(plan.diary,'mac',key,0)[key].n,22);
  assert.equal(base[key].value,1);
  assert.equal(base[voice],undefined);
});

test('same and older revisions retain local values without copying the map',async()=>{
  for (const record of [rec(1,0,'z'),rec(8,0,'a'),rec(8,0)]) {
    const plan = await prepareRestore(base, {[key]:record});
    assert.equal(plan.diary,base);
    assert.equal(plan.count,1);
    assert.equal(plan.added+plan.updated,0);
  }
  assert.equal((await prepareRestore(base,{focus:42})).count,0);
});

test('invalid sources and losing records are rejected before publication',async()=>{
  for (const source of [null,[],false,1,'a',{[key]:rec(1,-1)},
    JSON.parse('{"__proto__":{}}'),{...batch(15),'log/h/2026-02-29':rec(15,1)}]) {
    await assert.rejects(prepareRestore(base,source),/inválid/);
    assert.throws(()=>merge(base,source),/inválid/);
    assert.equal(Object.keys(base).length,2);
  }
});

test('cancelling between batches cannot publish a partial result',async()=>{
  let checks=0;
  const stopped=await prepareRestore(base,batch(4500),async()=>++checks<2);
  assert.equal(stopped,null);
  assert.equal(checks,2);
  assert.deepEqual(Object.keys(base),[habit,key]);
});

test('a small overlap uses only changed registers, large changes use a snapshot',async()=>{
  const large = merge(batch(6000));
  for (const n of [1,128,129,2048]) {
    const source = batch(6000);
    for (let i=0;i<n;i++) source['log/h'+i+'/'+day]=rec(i+6001,2);
    const plan=await prepareRestore(large,source);
    assert.equal(plan.count,6000);
    assert.equal(plan.updated,n);
    assert.equal(plan.added,0);
    if (n<=128) assert.deepEqual(merge(large,plan.edits),plan.diary);
    else assert.equal(plan.edits,null);
    assert.deepEqual(plan.diary,merge(large,source));
  }
});
