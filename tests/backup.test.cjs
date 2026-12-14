'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {merge, change, habits} = require('../web/model.js');

const day = '2026-12-14';
const register = (value, n=1, device='test') => ({n, device, value});

test('numeric logs enforce the same ID and date boundaries as structured logs', () => {
  for (const value of [1,{total:1,seen:{}}]) {
    const seed = {['log/seed/'+day]:register(1)};
    for (const key of ['log//'+day,'log/x/y/'+day,'log/a_/'+day,'log/'+'a'.repeat(65)+'/'+day,
      'log/a/2025-02-29','log/a/0999-12-31','log/a/'+day+'/', 'log/a/2026-1-014']) {
      assert.throws(() => merge(seed,{[key]:register(value)}), /Registro inválido/,key);
    }
    for (const key of ['log/A-z/2024-02-29','log/7/1000-01-01','log/'+'a'.repeat(64)+'/'+day]) {
      assert.deepEqual(merge(seed,{[key]:register(value)})[key].value,value);
    }
  }
});

test('an older invalid log still rejects the entire import', () => {
  const key = 'log/agua/'+day;
  for (const invalid of [-1,1000001,NaN,'3',null]) {
    assert.throws(() => merge({[key]:register(3,10)},{[key]:register(invalid)}),/Registro inválido/);
  }
});

test('merged indexes use only winning voice events and advance past log-only revisions', () => {
  const key = 'voice/sip/'+day;
  const habit = {name:'Água',type:'count',goal:3,unit:'L',mode:'dose',doseMl:500};
  const event = {id:'agua',unit:'L',amount:0.5,cancelled:false};
  const first = {['habit/agua/'+day]:register(habit),[key]:register(event,3,'a')};
  const late = {[key]:register({...event,amount:1},3,'b'),['log/agua/'+day]:register(1,57)};
  for (const state of [merge(first,late),merge(late,first),merge(first,late,first)]) {
    assert.equal(habits(state,day).length,1);
    assert.equal(habits(state,day)[0].total,2);
    const pending = change(state,'local','log/agua/'+day,1.5);
    assert.equal(pending['log/agua/'+day].n,58);
    const cancelled = merge(state,{[key]:register({...event,cancelled:true},4)});
    assert.equal(habits(cancelled,day)[0].total,1);
  }
});
