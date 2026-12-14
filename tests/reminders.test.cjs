'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const model = require('../web/model.js');

function fixture(bridge = {}) {
  const values = new Map();
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key,value) => values.set(key,value),
    removeItem: key => values.delete(key)
  };
  const context = {Retiro:model,localStorage,...bridge};
  vm.runInNewContext(readFileSync(require.resolve('../web/reminders.js'),'utf8'),context);
  return {api:context.MonkReminders,values,localStorage};
}

function editor(time) {
  const label = {hidden:!time}, status = {};
  const reminder = {value:time || '09:00',disabled:!time,closest:() => label};
  const notify = {checked:!!time};
  notify.form = {isConnected:true,elements:{notify,reminder},querySelector:() => status};
  return {notify,reminder,label,status,form:notify.form};
}

test('failed diary save restores an added, changed or removed local reminder and allows retry', () => {
  for (const [from,to] of [[null,'08:30'],['09:00','14:30'],['10:00',null]]) {
    const {api,values} = fixture();
    const {form} = editor(to);
    const key = 'monk.reminder.water';
    if (from) values.set(key,from);
    assert.throws(() => api.save(form,'water',() => { throw Error('quota'); }),/quota/);
    assert.equal(values.get(key) ?? null,from);
    let commits = 0;
    api.save(form,'water',() => { commits++; });
    assert.equal(commits,1);
    assert.equal(values.get(key) ?? null,to);
  }
});

test('a reminder storage error stops the diary commit, unchanged preferences require no write', () => {
  const {api,localStorage,values} = fixture();
  const {form} = editor('09:00');
  let commits = 0;
  localStorage.setItem = () => { throw Error('full'); };
  assert.throws(() => api.save(form,'water',() => commits++),/full/);
  assert.equal(commits,0);
  values.set('monk.reminder.water','09:00');
  api.save(form,'water',() => commits++);
  assert.equal(commits,1);
});

test('permission applies only to the requesting editor, with a single pending Android prompt',async () => {
  let requests = 0;
  const {api} = fixture({AndroidRetiro:{requestReminders() { requests++; }}});
  const first = editor(null), second = editor('10:30');
  first.notify.checked = true;
  const open = api.toggle(first.notify);
  first.form.isConnected = false;
  api.permission(false);
  await open;
  assert.equal(first.notify.checked,true);
  assert.equal(second.notify.checked,true);
  assert.equal(second.reminder.disabled,false);
  const current = editor(null);
  current.notify.checked = true;
  const a = api.toggle(current.notify);
  current.notify.checked = false;
  await api.toggle(current.notify);
  current.notify.checked = true;
  const b = api.toggle(current.notify);
  assert.equal(requests,2);
  api.permission(true);
  await Promise.all([a,b]);
  assert.equal(current.reminder.disabled,false);
  assert.equal(current.label.hidden,false);
});

test('a cancelled Mac reminder stays off after the system grants permission', async () => {
  let answer;
  const {api} = fixture({MacRetiro:{requestReminders:() => new Promise(resolve => { answer = resolve; })}});
  const {notify,reminder} = editor(null);
  notify.checked = true;
  const request = api.toggle(notify);
  notify.checked = false;
  await api.toggle(notify);
  answer(true);
  await request;
  assert.equal(notify.checked,false);
  assert.equal(reminder.disabled,true);
});

test('calendar reads each preference once per batch and picks up new times in the next batch', () => {
  const {api} = fixture();
  const now = new Date(2026,11,14,8);
  const map = model.change({},'test','habit/water/2026-12-14',
    {type:'check',name:'Água',goal:1,unit:'vez',weekdays:[1]});
  for (const at of ['09:00','14:30']) {
    let reads = 0;
    const jobs = api.calendar(map,now,() => { reads++; return at; });
    assert.equal(reads,1);
    assert.equal(jobs.length,53);
    assert.ok(jobs.every(job => job.at === at));
  }
});
