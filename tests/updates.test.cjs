const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function page(play = true) {
  const elements = {}, calls = [], messages = [], storage = new Map();
  let resume;
  const bridge = {appVersion:()=>'0.9.9', playBuild:()=>play, updateApp:cmd=>calls.push(cmd)};
  const window = {AndroidRetiro:bridge};
  const document = {
    querySelector: key => elements[key] ||= {hidden:true,scrollIntoView(){}},
    addEventListener: (_,cb) => resume = cb
  };
  vm.runInNewContext(fs.readFileSync('web/updates.js','utf8'), {
    document, window, toast:msg=>messages.push(msg), setTimeout(){}, clearTimeout(){},
    localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}
  });
  return {calls, messages, resume, ...window.MonkUpdates, banner:elements['#update-notice'],
    action:elements['#update-action'], later:elements['#update-later']};
}

test('Play needs separate user gestures for download and install, even after resume', () => {
  const t=page();
  t.receive('available','75');
  assert.deepEqual(t.calls,['check']);
  t.later.onclick();
  t.resume();
  t.receive('available','75');
  assert.equal(t.banner.hidden,true);
  t.check(true);
  t.receive('available','75');
  assert.equal(t.banner.hidden,false);
  t.action.onclick();
  t.receive('downloading','75');
  assert.equal(t.action.hidden,true);
  t.receive('ready','75');
  assert.equal(t.action.hidden,false);
  assert.equal(t.calls.at(-1),'start');
  t.action.onclick();
  assert.equal(t.calls.at(-1),'install');
});

test('automatic failures stay silent, manual checks can open Play, and a new version resets deferral', () => {
  const t=page();
  t.receive('error');
  assert.equal(t.banner.hidden,true);
  t.check(true);
  t.receive('error');
  assert.equal(t.action.textContent,'Abrir Play Store');
  t.action.onclick();
  assert.equal(t.calls.at(-1),'store');
  t.receive('cancelled','75');
  t.receive('available','75');
  assert.equal(t.banner.hidden,true);
  t.receive('available','76');
  assert.equal(t.banner.hidden,false);
});

test('GitHub tags compare numerically and ignore malformed or older releases', () => {
  const t=page(false);
  for(const tag of ['v0.9.9','v0.9.8','v0.9.10-rc','bad']){
    t.receive('release',tag);
    assert.equal(t.banner.hidden,true);
  }
  t.receive('release','v0.10.0');
  assert.equal(t.banner.hidden,false);
  t.action.onclick();
  assert.equal(t.calls.at(-1),'start');
});

test('offline privacy policy matches public listing text', () => {
  const template = fs.readFileSync('web/index.html','utf8').match(/<template id="privacy-policy">([\s\S]+?)<\/template>/)[1];
  const paragraphs = fs.readFileSync('docs/privacidade.md','utf8').trim().split('\n\n').slice(1);
  assert.deepEqual(template.trim().split('\n').map(line => line.trim().replace(/<[^>]*>/g,'')),
    paragraphs.map(line=>line.replace(/^## /,'')));
});
