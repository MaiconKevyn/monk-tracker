const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {habitIcons, habitColors, perfectIcons} = require('../web/model');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('appearance offers exactly three themes and migrates only the saved style on startup', () => {
  const choices = [...read('web/index.html').matchAll(/name="style" value="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(choices, ['prism', 'glass', 'studio']);
  for (const previous of [null, 'pixel', 'orbit', 'brisa', 'kintsugi', 'monk', 'aurora', 'unknown', ...choices]) {
    const saved = new Map([['retiroData', '{"existing":true}'], ['monk.theme', 'dark'], ['monk.accent', 'teal'], ['monk.layout', 'grid']]);
    if (previous) saved.set('monk.style', previous);
    const expected = new Map(saved);
    expected.set('monk.style', choices.includes(previous) ? previous : 'prism');
    const root = {dataset:{}};
    vm.runInNewContext(read('web/theme.js'), {
      document: {readyState:'loading', documentElement:root, addEventListener() {}},
      window: {addEventListener() {}},
      matchMedia: () => ({matches:false, addEventListener() {}}),
      localStorage: {getItem: k => saved.get(k) ?? null, setItem: (k,v) => saved.set(k,v)}
    });
    assert.deepEqual(saved, expected);
    assert.equal(root.dataset.style, expected.get('monk.style'));
    assert.equal(root.dataset.theme, 'dark');
  }
});

test('every gallery symbol has a web glyph and an Android widget drawable', () => {
  const glyphs = vm.runInNewContext(read('web/icons.js') + '\npaths');
  const widgetIcons = read('android/app/src/main/java/app/retiro/habitos/HabitIcons.java');
  for (const key of Object.keys(habitIcons)) {
    assert.ok(widgetIcons.includes('case "' + key + '":'), key);
    assert.ok(Object.hasOwn(glyphs, key), key);
    assert.match(read('android/app/src/main/res/drawable/ic_habit_' + key + '.xml'), /android:pathData=/);
  }
  for (const key of Object.keys(perfectIcons)) {
    assert.ok(Object.hasOwn(glyphs, key), 'perfectIcon:' + key);
  }
});

test('every gallery color defines light and dark widget and diary accents', () => {
  const css = read('web/habit-appearance.css');
  for (const key of Object.keys(habitColors)) {
    for (const mode of ['light', 'dark']) {
      assert.match(css, new RegExp('--habit-' + key + '-' + mode + ': #[0-9a-f]{6};'), key);
    }
    assert.ok(css.includes('[data-habit-color="' + key + '"]'), key);
  }
});

test('custom app accents define solid 6-digit hex tokens and appear in theme.js and index.html', () => {
  const css = read('web/habit-appearance.css');
  const themeJs = read('web/theme.js');
  const html = read('web/index.html');
  const accents = ['blue', 'teal', 'green', 'amber', 'orange', 'rose', 'violet', 'red', 'coral', 'gold', 'mint', 'indigo'];
  for (const key of accents) {
    assert.match(css, new RegExp(':root\\[data-accent="' + key + '"\\] \\{--custom-accent-l:#[0-9a-f]{6};--custom-accent-d:#[0-9a-f]{6}\\}'), key);
    assert.ok(themeJs.includes("'" + key + "'"), key);
    assert.ok(html.includes('name="accent" value="' + key + '"'), key);
  }
  assert.ok(html.includes('id="feedback-sound-pack"'));
  assert.ok(html.includes('id="pref-completed-bottom"'));
  assert.ok(read('web/feedback.js').includes('monk.soundPack'));
});

function openDiary(data, AndroidRetiro) {
  const storage = new Map([['monk.layout', 'compact'], ['monk.completedBottom', 'on'], ['retiroData', JSON.stringify(data)]]);
  const elements = new Map();
  const rootEl = {dataset: {style: 'prism', theme: 'light'}};
  const stubEl = () => ({
    innerHTML: '', textContent: '', value: '', open: false, hidden: false,
    children: [], childElementCount: 0, dataset: {},
    addEventListener() {}, setAttribute() {}, removeAttribute() {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
    focus() {}, close() {}, showModal() {}
  });
  const clicks = [];
  const doc = {
    documentElement: rootEl,
    activeElement: {matches: () => false, dataset: {}, id: ''},
    hidden: false,
    querySelector(sel) {
      if (!elements.has(sel)) elements.set(sel, stubEl());
      return elements.get(sel);
    },
    querySelectorAll: () => [],
    addEventListener(type, listener) { if (type === 'click') clicks.push(listener); }
  };
  const win = {
    Retiro: require('../web/model.js'), AndroidRetiro,
    document: doc,
    localStorage: {
      retiroData: JSON.stringify(data),
      retiroDevice: 'test-dev',
      getItem: k => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
      removeItem: k => storage.delete(k)
    },
    getMonkLayout: () => storage.get('monk.layout') || 'list',
    setMonkLayout: v => storage.set('monk.layout', v),
    getMonkCompletedBottom: () => storage.get('monk.completedBottom') === 'on',
    MonkFeedback: {enter() {}, progress() {}, complete() {}, preview() {}},
    crypto: {randomUUID: () => 'uuid-1'},
    getComputedStyle: () => ({getPropertyValue: key => ' ' + key + ' '}),
    addEventListener() {},
    scrollTo() {},
    setInterval: () => 0,
    setTimeout: () => 0,
    clearTimeout() {}
  };
  win.window = win;
  win.globalThis = win;
  vm.createContext(win);
  vm.runInContext(read('web/icons.js'), win);
  vm.runInContext(read('web/monk-week.js'), win);
  vm.runInContext(read('web/prism.js'), win);
  vm.runInContext(read('web/glass.js'), win);
  vm.runInContext(read('web/studio.js'), win);
  vm.runInContext(read('web/app.js'), win);
  function tap(act) {
    const target = {dataset: {act}, closest: s => s === '[data-act]' ? target : null};
    for (const listener of clicks) listener({target, detail: 1});
  }
  return {win, rootEl, storage, tap, main: doc.querySelector('#main')};
}

test('Android keeps the diary and both widgets in sync when any habit has a custom color', () => {
  const Retiro = require('../web/model.js');
  const today = Retiro.day();
  const gym = {name: 'Ir à academia', type: 'check', goal: 1, unit: 'vez', icon: 'fitness'};
  const initial = Retiro.change({}, 'dev', 'habit/academia/' + today, {...gym, appearance: {color: 'green'}});
  let diary, rings;
  const {win, main, storage, tap} = openDiary(initial, {
    widgetTaps: () => '[]',
    widgetSnapshots(week, water, progress) {
      diary = JSON.parse(week).week[0].items;
      rings = JSON.parse(progress).items;
    }
  });
  for (const list of [diary, rings]) {
    assert.equal(list[0].lightColor, '--habit-green-light');
    assert.equal(list[0].darkColor, '--habit-green-dark');
  }
  vm.runInContext("write('habit/novo/' + today, {name:'Novo', type:'check', icon:'book', goal:1, unit:'vez'})", win);
  for (const id of ['novo', 'academia']) {
    for (const done of [true, false]) {
      tap('toggle:' + id);
      assert.match(win.document.querySelector('#notice').textContent, done ? /^Meta atingida/ : /^Desmarcado/);
      assert.match(main.innerHTML, new RegExp('data-act="toggle:' + id + '"[^>]*aria-pressed="' + done + '"'));
      assert.equal(JSON.parse(storage.get('retiroData'))['log/' + id + '/' + today].value, Number(done));
      assert.equal(diary.find(h => h.id === id).done, done);
      assert.equal(rings.find(h => h.id === id).done, Number(done));
    }
  }
});

test('a failing widget cannot interrupt a saved tap and is refreshed on the next poll', () => {
  const Retiro = require('../web/model.js');
  const initial = Retiro.change({}, 'dev', 'habit/academia/' + Retiro.day(), {
    name: 'Ir à academia', type: 'check', goal: 1, unit: 'vez', icon: 'fitness'
  });
  let fail = false, total;
  const {win, tap, main, storage} = openDiary(initial, {
    widgetTaps: () => '[]',
    widgetSnapshots(week) {
      if (fail) throw Error('widget unavailable');
      total = JSON.parse(week).week[0].items[0].total;
    }
  });
  fail = true;
  tap('toggle:academia');
  assert.match(main.innerHTML, /data-act="toggle:academia"[^>]*aria-pressed="true"/);
  assert.equal(total, 0);
  const saved = storage.get('retiroData');
  fail = false;
  win.refresh();
  assert.equal(total, 1);
  assert.equal(storage.get('retiroData'), saved);
});

test('all themes support badges, day periods, 3 layouts, completed-bottom, and space profile', () => {
  const Retiro = require('../web/model.js');
  const today = '2026-12-06';
  let data = Retiro.change({}, 'mac', 'space', {name: 'Maicon', mantra: 'Foco tranquilo', perfectIcon: 'lotus', weekStart: 0});
  data = Retiro.change(data, 'mac', 'habit/agua/2026-12-01', {
    name: 'Beber água', type: 'count', goal: 3, unit: 'L', icon: 'water', mode: 'dose', doseMl: 500,
    period: 'morning', appearance: {badge: '💧', color: 'sky'}
  });
  data = Retiro.change(data, 'mac', 'habit/leitura/2026-12-01', {
    name: 'Ler livro', type: 'count', goal: 10, unit: 'páginas', icon: 'book', mode: 'target',
    period: 'evening', appearance: {badge: 'AB', color: 'violet'}
  });
  data = Retiro.change(data, 'mac', 'habit/meditar/2026-12-01', {
    name: 'Meditar', type: 'check', goal: 1, unit: 'vez', icon: 'meditate', period: 'morning'
  });
  // Complete agua (first in morning) so completedBottom should place meditar before agua.
  data = Retiro.change(data, 'mac', 'log/agua/2026-12-06', 3);
  data = Retiro.change(data, 'mac', 'log/agua/2026-12-05', 3);
  data = Retiro.change(data, 'mac', 'log/leitura/2026-12-05', 10);
  data = Retiro.change(data, 'mac', 'log/meditar/2026-12-05', 1);

  const {win, rootEl, storage} = openDiary(data);
  vm.runInContext(`today = '${today}'; selected = '${today}'; historyDate = '${today}';`, win);

  const allStyles = ['prism', 'glass', 'studio'];
  for (const style of allStyles) {
    rootEl.dataset.style = style;
    for (const layout of ['list', 'grid', 'compact']) {
      storage.set('monk.layout', layout);
      const html = vm.runInContext('diary()', win);
      assert.ok(html.includes('habit-badge'), `${style} missing emoji/monogram badge`);
      assert.ok(html.includes('💧') && html.includes('AB'), `${style} missing custom badges`);
      assert.ok(html.includes('period-filter') && html.includes('period-group'), `${style} missing period groups`);
      assert.ok(html.includes('Manhã') && html.includes('Noite'), `${style} missing period headings`);
      assert.ok(html.includes('Maicon') && html.includes('Foco tranquilo'), `${style} missing space name/mantra`);
      if (layout === 'grid') assert.ok(html.includes('is-grid'), `${style} missing grid class`);
      if (layout === 'compact') assert.ok(html.includes('is-compact'), `${style} missing compact class`);
      // Completed-bottom: meditar (pending) should appear before agua (done) inside Morning group.
      const idxMeditar = html.indexOf('data-habit="meditar"');
      const idxAgua = html.indexOf('data-habit="agua"');
      assert.ok(idxMeditar > -1 && idxAgua > -1 && idxMeditar < idxAgua, `${style} completedBottom ordering failed`);
    }
  }
  // Check custom perfect-day icon 'lotus' on completed Saturday Dec 5 (in week Nov 29..Dec 5 for weekStart=0).
  vm.runInContext(`selected = '2026-12-05'; calendarOpen = true;`, win);
  for (const style of allStyles) {
    rootEl.dataset.style = style;
    const html = vm.runInContext('diary()', win);
    assert.ok(html.includes('data-perfect="lotus"'), `${style} missing custom perfect-day icon lotus`);
  }
});
