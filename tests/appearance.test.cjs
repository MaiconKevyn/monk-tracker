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
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, insertAdjacentHTML() {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
    focus() {}, close() {}, showModal() {}
  });
  const clicks = [];
  const doc = {
    documentElement: rootEl,
    activeElement: {matches: () => false, dataset: {}, id: ''},
    hidden: false,
    querySelector(sel) {
      if (sel === "dialog[open]") return null;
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
  vm.runInContext(read('web/statistics.js'), win);
  vm.runInContext(read('web/diary-storage.js'), win);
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

test('Today actions never overwrite the day selected in the diary', () => {
  const M = require('../web/model.js');
  const today = M.day(), yesterday = M.offset(today, -1);
  let initial = M.change({}, 'dev', 'habit/gym/' + yesterday, {name:'Treino',type:'check',unit:'vez',goal:1});
  initial = M.change(initial, 'dev', 'habit/water/' + yesterday,
    {name:'Água',type:'count',mode:'dose',doseMl:250,unit:'L',goal:2});
  initial = M.change(initial, 'dev', 'log/gym/' + yesterday, 1);
  const {win, tap, main, storage} = openDiary(initial);
  vm.runInContext("selected = offset(today,-1); tab = 'history'; historyMode = 'today'; render()", win);
  tap('todayEntry:gym');
  assert.match(main.innerHTML, /data-act="todayEntry:gym"[^>]+aria-pressed="true"/);
  tap('todayEntry:water');
  tap('todayEntry:gym');
  const saved = M.merge(JSON.parse(storage.get('retiroData')));
  const totals = date => Object.fromEntries(M.habits(saved,date).map(h => [h.id,h.total]));
  assert.deepEqual(totals(yesterday), {gym:1,water:0});
  assert.deepEqual(totals(today), {gym:0,water:.25});
  assert.equal(vm.runInContext('selected',win),yesterday);
});

test('a failed diary write leaves the check unchanged, reports the problem and permits retry', () => {
  const M = require('../web/model.js');
  const initial = M.change({},'dev','habit/gym/'+M.day(),{name:'Treino',type:'check',unit:'vez',goal:1});
  const {win,tap,storage} = openDiary(initial);
  const set = win.localStorage.setItem;
  win.localStorage.setItem = () => {throw Error('quota');};
  tap('toggle:gym');
  assert.match(win.document.querySelector('#notice').textContent,/Não foi possível salvar/);
  assert.equal(vm.runInContext('habits(data,today)[0].total',win),0);
  assert.equal(storage.get('retiroData'),JSON.stringify(initial));
  win.localStorage.setItem = set;
  tap('toggle:gym');
  assert.equal(vm.runInContext('habits(data,today)[0].total',win),1);
});

test('date reuse during merge still validates every record and each new day', () => {
  const {merge} = require('../web/model.js');
  const record = {n:1,device:'abc',value:1};
  const valid = {'log/a/2024-02-29':record};
  assert.throws(() => merge(valid,{'log/b/2024-02-29':{...record,value:-1}}));
  assert.throws(() => merge(valid,{'log/b/2025-02-29':record}));
  assert.equal(Object.keys(merge(valid,{'log/b/2024-02-29':record})).length,2);
});

test('Android reconciles an interrupted WebView write and retains the newest clock per record', () => {
  const M = require('../web/model.js'), day = M.day();
  const base = M.change({},'dev','habit/gym/'+day,{name:'Treino',type:'check',unit:'vez',goal:1});
  const snapshot = M.change(base,'dev','log/gym/'+day,1);
  const web = M.change(snapshot,'dev','log/gym/'+day,0);
  for (const [local,expected] of [[{},1],[base,1],[web,0]]) {
    let copy = JSON.stringify(snapshot);
    const {storage,tap} = openDiary(local,{
      readDiarySnapshot:()=>copy,
      saveDiarySnapshot:value=>{copy=value;return true;}
    });
    const total = raw => M.habits(M.merge(JSON.parse(raw)),day)[0].total;
    assert.equal(total(storage.get('retiroData')),expected);
    assert.equal(total(copy),expected);
    tap('toggle:gym');
    assert.equal(total(copy),1-expected);
    assert.equal(storage.get('retiroData'),copy);
  }
});

test('a damaged native copy suspends writes without replacing the WebView diary', () => {
  const initial = {['log/gym/'+require('../web/model.js').day()]:{device:'dev',n:1,value:1}};
  const {main,storage} = openDiary(initial,{readDiarySnapshot:()=>'{',saveDiarySnapshot:()=>assert.fail()});
  assert.match(main.innerHTML,/Recuperar diário/);
  assert.match(main.innerHTML,/Usar cópia do aparelho/);
  assert.equal(storage.get('retiroData'),JSON.stringify(initial));
});

test('diary keyboard navigation respects week preferences, leap days, year boundaries and today', () => {
  const {win} = openDiary({});
  const next = (d, key, start = 1) => win.diaryDayForKey(d, key, start, '2026-12-12');
  assert.equal(next('2024-03-01','ArrowLeft'), '2024-02-29');
  assert.equal(next('2025-12-31','ArrowRight'), '2026-01-01');
  assert.equal(next('2026-01-01','ArrowUp'), '2025-12-25');
  assert.equal(next('2026-12-06','ArrowDown'), '2026-12-12');
  assert.equal(next('2026-12-12','ArrowRight'), '2026-12-12');
  assert.equal(next('2026-12-02','Home'), '2026-11-30');
  assert.equal(next('2026-12-02','Home',0), '2026-11-29');
  assert.equal(next('2026-12-02','End',0), '2026-12-05');
  assert.equal(next('2026-12-10','End'), '2026-12-12');
  assert.equal(next('1000-01-01','Home'), '1000-01-01');
  for (const key of ['Tab','Enter','Escape',' ']) assert.equal(next('2026-12-01',key), null);
});

test('all calendars describe daily progress and retain the selected week across theme changes', () => {
  const model = require('../web/model.js');
  let d = model.change({},'a','habit/gym/2026-11-28',{name:'Treino',type:'check',unit:'vez',goal:1});
  d = model.change(d,'a','habit/book/2026-11-28',{name:'Ler',type:'check',unit:'vez',goal:1});
  d = model.change(d,'a','log/book/2026-12-03',1);
  const {win,rootEl,storage} = openDiary(d);
  const initial = storage.get('retiroData');
  vm.runInContext("today = '2026-12-04'; selected = '2026-12-03'; calendarOpen = true;", win);
  for (const style of ['prism','glass','studio']) {
    rootEl.dataset.style = style;
    const html = vm.runInContext('diary()',win);
    assert.equal((html.match(/aria-current="date"/g)||[]).length,1);
    assert.equal((html.match(/data-act="day:/g)||[]).length,7);
    assert.match(html,/data-act="day:2026-12-03"[^>]*1 de 2 metas atingidas/);
    assert.match(html,/data-act="day:2026-12-05"[^>]*disabled/);
    assert.match(html,/aria-controls="diary-week"/);
    assert.match(html,/Semana de 30 de novembro de 2026/);
  }
  assert.equal(storage.get('retiroData'),initial);
});

test('dates outside the diary format cannot enter the calendar, including its first partial week', () => {
  const {win} = openDiary({});
  vm.runInContext("today = selected = '2026-12-04'; calendarOpen = true;", win);
  for (const date of ['0999-12-31','2026-02-29','0000-00-00','']) {
    win.selectDiaryDay(date);
    assert.equal(vm.runInContext('selected',win),'2026-12-04');
  }
  win.selectDiaryDay('1000-01-01');
  const html = vm.runInContext('diary()',win);
  assert.equal((html.match(/data-act="day:/g)||[]).length,7);
  assert.match(html,/data-act="day:0999-12-31"[^>]*disabled/);
  assert.doesNotMatch(html,/data-act="week:-7"/);
});

test('quick creation interprets compact durations, decimals and Brazilian step counts', () => {
  const {win} = openDiary({});
  for (const [name,goal,unit,mode] of [
    ['Estudar 1h30',90,'min','count'],['Yoga 1 hora e 5 minutos',65,'min','count'],
    ['Pausa 0h45',45,'min','count'],['Caminhar 5.000 passos',5000,'passos','count'],
    ['Correr 2,5 km',2.5,'km','count'],['Correr 0.125 km',0.125,'km','count'],
    ['Ler 30 páginas',30,'páginas','count'],['Beber 1,5 L de água',1.5,'L','dose'],
    ['Treinar 10 repetições',10,'repetições','count'],['Água',3,'L','dose']
  ]) {
    const {habit} = win.parseQuickHabit(name);
    assert.deepEqual([habit.goal,habit.unit,habit.mode],[goal,unit,mode],name);
  }
});

test('quick creation reports invalid amounts and leaves ordinary check and avoidance habits alone', () => {
  const {win} = openDiary({});
  for (const name of ['Meditar 0 min','Caminhar -5 km','Correr −3 km','Estudar 1h78',
    'Beber 0,0002 L de água','Correr 1000001 km','Treinar 1.2.3 km']) {
    const result = win.parseQuickHabit(name);
    assert.ok(result.error,name);
    assert.equal(result.habit,undefined);
  }
  assert.equal(win.parseQuickHabit('Sem videogame').habit.type,'avoid');
  assert.equal(win.parseQuickHabit('Conversar com a família').habit.type,'check');
});

test('direct and typed suggestions agree and matching active or archived names are excluded', () => {
  const M = require('../web/model');
  let d = M.change({},'test','habit/x/'+M.day(), {name:'Ler um livro',type:'check',unit:'vez',goal:1});
  d = M.change(d,'test','habit/y/'+M.day(), {name:'Beber AGUA',type:'check',unit:'vez',goal:1,archived:true});
  const {win}=openDiary(d);
  assert.doesNotMatch(win.suggestions(9),/preset:(leitura|agua)/);
  assert.equal(win.parseQuickHabit('Ler um livro').id,'leitura');
  assert.equal(win.parseQuickHabit('Ler um livro').habit.mode,'target');
  assert.equal(win.matchingHabit(win.parseQuickHabit('Água')).id,'y');
  assert.equal(win.matchingHabit(win.parseQuickHabit('Ler um livro')).id,'x');
  assert.equal(vm.runInContext('presets.every(p=>JSON.stringify(presetHabit(p))===JSON.stringify(parseQuickHabit(p[1])))',win),true);
});

test('recovery offers an intact local copy first and keeps external import and original export', () => {
  const key = 'log/gym/' + require('../web/model.js').day();
  const broken = {readDiarySnapshot: () => '{', saveDiarySnapshot: () => assert.fail()};
  for (const data of [{[key]:{device:'dev',n:1,value:1}}, {}]) {
    const {main} = openDiary(data,broken);
    const actions = [...main.innerHTML.matchAll(/data-act="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(actions, data[key] ? ['deviceBackup','importDiary','exportDiary'] : ['importDiary','exportDiary']);
    assert.equal(main.innerHTML.match(/class="primary"/g).length,1);
    assert.ok(main.innerHTML.includes('class="primary" data-act="' + actions[0] + '"'));
  }
});

test('retrying an Android snapshot restores focus only when the focused action disappears', () => {
  let ready = false;
  const {win,tap} = openDiary({}, {saveDiarySnapshot: () => ready});
  const button = win.document.querySelector('#snapshot-notice');
  const focus = [];
  win.document.querySelector('.diary-notices button:not([hidden])').focus = () => focus.push('sync');
  win.document.activeElement = button;
  tap('retrySnapshot');
  assert.equal(button.hidden,false);
  assert.deepEqual(focus,[]);
  ready = true;
  tap('retrySnapshot');
  assert.equal(button.hidden,true);
  assert.deepEqual(focus,['sync']);
  win.document.activeElement = win.document.querySelector('#main');
  button.hidden = false;
  tap('retrySnapshot');
  assert.equal(button.hidden,true);
  assert.deepEqual(focus,['sync']);
});

function openWeek(habit, start = 1) {
  const M = require('../web/model.js');
  const map = M.change(M.change({},'demo','space',{weekStart:start}),'demo','habit/h/2026-12-01',habit);
  const view = openDiary(map);
  view.win.CSS = {escape: text => text};
  vm.runInContext(`selected='2026-12-10';today=historyDate='2026-12-12';tab='history';historyMode='week';
    expandedWeekHabit='h';comparingWeeks=true;render()`, view.win);
  return view;
}

test('weekly entries act on their own day and never change future, rest or off-screen days', () => {
  const {win,tap,storage,main} = openWeek({name:'Treino',type:'check',unit:'vez',goal:1,weekdays:[1,5,0]});
  const initial = storage.get('retiroData');
  assert.match(main.innerHTML,/weekEntry:h:2026-12-11/);
  assert.doesNotMatch(main.innerHTML,/weekEntry:h:2026-12-(10|13)/);
  for (const d of ['2026-12-10','2026-12-13','2026-12-04','invalid']) tap('weekEntry:h:'+d);
  assert.equal(storage.get('retiroData'),initial);
  tap('weekEntry:h:2026-12-11');
  const saved = () => JSON.parse(storage.get('retiroData'));
  assert.equal(saved()['log/h/2026-12-11'].value,1);
  assert.equal(Object.keys(saved()).filter(k=>k.startsWith('log/')).length,1);
  assert.equal(vm.runInContext('selected',win),'2026-12-10');
  assert.match(main.innerHTML,/Desmarcar/);
  assert.match(main.innerHTML,/id="orbit-comparison"/);
  tap('weekEntry:h:2026-12-11');
  assert.equal(saved()['log/h/2026-12-11'].value,0);
  vm.runInContext("expandedWeekHabit=null",win);
  tap('weekEntry:h:2026-12-11');
  assert.equal(saved()['log/h/2026-12-11'].value,0);
});

test('weekly comparison honors Sunday, past periods and matching cutoffs across the new year', () => {
  const {win,main} = openWeek({name:'Treino',type:'check',unit:'vez',goal:1},0);
  vm.runInContext("today=historyDate='2027-01-02';render()",win);
  assert.match(main.innerHTML,/Dom<b>27<\/b>/);
  assert.match(main.innerHTML,/27 dez – 2 jan/);
  assert.match(main.innerHTML,/20 – 26 dez/);
  vm.runInContext("today=historyDate='2026-12-29';render()",win);
  assert.match(main.innerHTML,/27 – 29 dez/);
  assert.match(main.innerHTML,/20 – 22 dez/);
  vm.runInContext("historyDate='2026-12-15';render()",win);
  assert.match(main.innerHTML,/13 – 19 dez/);
  assert.doesNotMatch(main.innerHTML,/>Esta semana</);
});

test('weekly and occurrence entries stay outside the daily goal denominator after a correction', () => {
  for(const extra of [{trackingOnly:true},{weeklyGoal:3}]) {
    const {tap,main,win} = openWeek({name:'Treino',type:'check',unit:'vez',goal:1,...extra});
    tap('weekEntry:h:2026-12-11');
    assert.equal(vm.runInContext("Retiro.weekReport(data,Retiro.historyPeriod(today,'week'),today).eligible",win),0);
    assert.match(main.innerHTML,extra.weeklyGoal?/1\/3 dias/:/1 dia com registro/);
    assert.match(main.innerHTML,/Desmarcar/);
  }
});

test('quantity details use the original unit and never sum incompatible units', () => {
  const {win,main} = openWeek({name:'Água',type:'count',unit:'L',goal:3});
  vm.runInContext(`data=change(data,'demo','habit/h/2026-12-10',{name:'Água',type:'count',unit:'ml',goal:3000});render()`,win);
  assert.match(main.innerHTML,/0 \/ 3 L/);
  assert.match(main.innerHTML,/0 \/ 3.000 ml/);
  assert.doesNotMatch(main.innerHTML,/Total da semana/);
});

test('settings link to the shared sound controls and only offer widgets on supported launchers', () => {
  for (const canPin of [undefined, false, true]) {
    const android = canPin === undefined ? undefined : {canPinWidget: () => canPin, widgetTaps: () => '[]'};
    const {win, storage, main, tap} = openDiary({}, android);
    const panels = [];
    win.openMonkAppearance = panel => panels.push(panel);
    vm.runInContext("tab='settings';render()",win);
    assert.match(main.innerHTML,/data-act="feedback"/);
    assert.match(main.innerHTML,/Som desligado · Efeitos ligados/);
    assert.equal(main.innerHTML.includes('data-act="widgets"'), Boolean(canPin));
    tap('feedback');
    tap('appearance');
    if (canPin) tap('widgets');
    assert.deepEqual(panels,canPin ? ['feedback','appearance','widgets'] : ['feedback','appearance']);
    storage.set('monk.sound','on');
    storage.set('monk.volume','0');
    storage.set('monk.effects','off');
    vm.runInContext('render()',win);
    assert.match(main.innerHTML,/Volume 0% · Efeitos desligados/);
    assert.equal(storage.get('retiroData'),'{}');
  }
});

test('profile preview shows literal draft text and leaves the saved diary unchanged', () => {
  const {win,storage} = openDiary({});
  const title = {}, caption = {};
  const preview = {querySelector: name => name === 'strong' ? title : caption};
  const form = {elements:{spaceName:{value:'  Érica 林 👩🏽‍🚀 '},mantra:{value:' <b>Um dia de cada vez</b> '}},querySelector:()=>preview};
  win.updateSpacePreview(form);
  assert.equal(preview.hidden,false);
  assert.ok(title.textContent.endsWith(', Érica 林 👩🏽‍🚀'));
  assert.equal(caption.textContent,'<b>Um dia de cada vez</b>');
  form.elements.mantra.value = form.elements.spaceName.value = ' ';
  win.updateSpacePreview(form);
  assert.equal(preview.hidden,true);
  assert.equal(storage.get('retiroData'),'{}');
});

test('failed preference writes preserve saved values and show an error until retry succeeds', () => {
  const saved = new Map([['monk.style','prism'],['monk.effects','on']]);
  const error = {hidden:true,scrollIntoView(){}};
  let full = true;
  const win = {addEventListener(){}};
  vm.runInNewContext(read('web/theme.js'), {
    document: {readyState:'loading',documentElement:{dataset:{}},addEventListener(){},
      querySelector: s => s === '#preference-error' ? error : {open:true}},
    window:win, matchMedia:()=>({matches:false,addEventListener(){}}),
    localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>{if(full)throw Error('quota');saved.set(k,v)},removeItem:k=>saved.delete(k)}
  });
  assert.equal(win.saveMonkPreference('monk.effects','off'),false);
  assert.equal(saved.get('monk.effects'),'on');
  assert.equal(error.hidden,false);
  full=false;
  assert.equal(win.saveMonkPreference('monk.effects','off'),true);
  assert.equal(saved.get('monk.effects'),'off');
  assert.equal(error.hidden,true);
  assert.equal(win.saveMonkPreference('monk.effects',null),true);
  assert.equal(saved.has('monk.effects'),false);
});

test('synth preview schedules a chord without a sample and respects mute, zero volume and reduced motion', () => {
  const starts = [];
  class AudioContext {
    currentTime = 1;
    createGain() {
      return {connect() {},gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}};
    }
    createOscillator() {
      return {connect(){},frequency:{setValueAtTime(){}},start(t){starts.push(t)},stop(){}};
    }
  }
  const saved = new Map([['monk.soundPack','synth'],['monk.sound','on']]);
  const elements = new Map();
  const get = key => {
    if (!elements.has(key)) elements.set(key,{setAttribute(){},addEventListener(type,fn){this[type]=fn}});
    return elements.get(key);
  };
  let time = 0;
  vm.runInNewContext(read('web/feedback.js'), {
    document:{documentElement:{dataset:{}},querySelector:get,addEventListener(){}},
    window:{AudioContext},localStorage:{getItem:k=>saved.get(k)??null},
    matchMedia:()=>({matches:true,addEventListener(){}}),performance:{now:()=>time+=500}
  });
  const preview = get('#preview-sound');
  preview.click({currentTarget:preview});
  assert.deepEqual(starts,[1,1.04]);
  get('#feedback-sound').checked=false;
  preview.click({currentTarget:preview});
  get('#feedback-sound').checked=true;
  get('#feedback-volume').value=0;
  preview.click({currentTarget:preview});
  assert.equal(starts.length,2);
});

test('compact ring labels keep complete words and graphemes after removing routine prefixes', () => {
  const {win} = openDiary({});
  assert.equal(win.widgetShortLabel('Beber água'), 'Água');
  assert.equal(win.widgetShortLabel('Ir à academia'), 'Academia');
  assert.equal(win.widgetShortLabel('Escrever no diário'), 'Diário');
  for (const name of ['Caminhar no parque', 'Jogar bola 🏀 no parque', 'Caminhadas 👨‍👩‍👧‍👦 de manhã', 'Caminhada 🏔️ em família']) {
    assert.equal(win.widgetShortLabel(name), name);
  }
});

test('pause, archive and restore publish one diary including any scheduled unit change', () => {
  const model = require('../web/model.js');
  const today = model.day(), tomorrow = model.offset(today, 1);
  const key = 'habit/ler/', until = model.offset(today, 6);
  const reading = {name:'Ler', type:'count', mode:'target', goal:10, unit:'páginas', icon:'book'};
  for (const scheduled of [false,true]) {
    let initial = model.change({}, 'dev', key + today, reading);
    if (scheduled) initial = model.change(initial, 'dev', key + tomorrow, {...reading,goal:30,unit:'min'});
    const {win, storage} = openDiary(initial);
    const save = win.localStorage.setItem;
    const writes = [];
    win.localStorage.setItem = (k,v) => {
      if (k === 'retiroData') writes.push(JSON.parse(v));
      save(k,v);
    };
    for (const status of [{pausedUntil:until},null,{archived:true},null]) {
      const current = model.definition(JSON.parse(storage.get('retiroData')), 'ler', today);
      if (current.archived) current.id = 'ler';
      win.saveHabitStatus('ler', current, status);
      assert.equal(writes.length,1);
      const result = writes.pop();
      assert.deepEqual(result[key + today].value, {...reading,...status});
      if (scheduled) {
        assert.deepEqual(result[key + tomorrow].value, {...reading,goal:30,unit:'min',...status});
        assert.ok(result[key + tomorrow].n > result[key + today].n);
      } else assert.equal(result[key + tomorrow],undefined);
    }
  }
});

test('a refused status change leaves both dates unchanged and can be retried', () => {
  const model = require('../web/model.js');
  const today = model.day(), tomorrow = model.offset(today,1);
  const key = 'habit/ler/';
  const reading = {name:'Ler', type:'count', goal:10, unit:'páginas', icon:'book'};
  const initial = model.change(model.change({}, 'dev', key + today, reading),
    'dev', key + tomorrow, {...reading,unit:'min'});
  const {win,storage} = openDiary(initial);
  const old = storage.get('retiroData');
  const original = vm.runInContext('data',win);
  const save = win.localStorage.setItem;
  win.localStorage.setItem = () => { throw Error('quota'); };
  assert.throws(() => win.saveHabitStatus('ler',reading,{archived:true}), /Falha ao salvar/);
  assert.equal(storage.get('retiroData'),old);
  assert.equal(vm.runInContext('data',win),original);
  win.localStorage.setItem = save;
  win.saveHabitStatus('ler',reading,{archived:true});
  const stored = JSON.parse(storage.get('retiroData'));
  assert.ok(stored[key + today].value.archived && stored[key + tomorrow].value.archived);
});

test('month arrows skip unavailable dates and respect the configured start of the week', () => {
  const {win} = openDiary({});
  const days = Array.from({length:30}, (_,i) => ({
    dataset:{act:'monthDay:2026-11-' + String(i+1).padStart(2,'0') + ':ler'},
    disabled:[2,8,17].includes(i+1)
  }));
  const move = (day, key, start = 1) => win.monthKeyTarget(days,day-1,key,start);
  assert.equal(move(1,'ArrowRight'),days[2]);
  assert.equal(move(1,'ArrowDown'),days[14]);
  assert.equal(move(15,'ArrowUp'),days[0]);
  assert.equal(move(1,'ArrowLeft'),days[0]);
  assert.equal(move(20,'Home'),days[15]);
  assert.equal(move(20,'Home',0),days[14]);
  assert.equal(move(20,'End'),days[21]);
  assert.equal(move(20,'End',0),days[20]);
  assert.equal(move(1,'End'),days[0]);
  assert.equal(move(30,'End'),days[29]);
  assert.equal(move(20,'Tab'),null);
});

test('month calendar includes leap day, one focus stop and a read-only future', () => {
  const {win} = openDiary({});
  vm.runInContext("today='2024-02-28'",win);
  const dates = Array.from({length:29}, (_,i) => win.Retiro.offset('2024-02-01',i));
  const row = {id:'ler',name:'Ler & estudar',days:[...Array(28).fill('done'),'future']};
  const html = win.monthGrid(row,dates,'',3);
  assert.equal((html.match(/tabindex="0"/g)||[]).length,1);
  assert.match(html,/monthDay:2024-02-28:ler"[^>]*tabindex="0" aria-current="date"/);
  assert.match(html,/monthDay:2024-02-29:ler"[^>]* disabled>/);
  assert.match(html,/aria-label="Ler &amp; estudar/);
  assert.match(html,/month-rows-5/);
  assert.match(win.monthGrid({...row,days:row.days.slice(0,28)},dates.slice(0,28),'',0),/month-rows-4/);
  row.days.fill('inactive');
  assert.doesNotMatch(win.monthGrid(row,dates,'',3),/tabindex=/);
});

test('six-week months keep the last day reachable and the diary choice local', () => {
  const {win,storage} = openDiary({'habit/ler/2026-01-01':{n:1,device:'a',value:{name:'Ler',icon:'book',type:'check',unit:'vez',goal:1}}});
  const month = () => vm.runInContext("today='2026-12-14'; historyDate='2026-11-01'; historyMode='month'; historyScreen()",win);
  const html = month();
  assert.match(html,/month-rows-6/);
  assert.match(html,/(?:<span><\/span>){6}<button[^>]+monthDay:2026-11-01:ler/);
  assert.match(html,/monthDay:2026-11-30:ler"[^>]*tabindex="0"/);
  assert.doesNotMatch(html,/value="diary" selected/);
  storage.set('monk.monthAction','diary');
  assert.match(month(),/value="diary" selected/);
});

test('Settings shows the native version for each theme without embedding a release number in the page', () => {
  const {win,rootEl} = openDiary({}, {appVersion:()=>'1.23.456'});
  for (const style of ['prism','glass','studio']) {
    rootEl.dataset.style=style;
    const html = win.settingsScreen();
    assert.match(html,/Versão 1\.23\.456/);
    assert.ok(html.indexOf('data-act="pairing"') < html.indexOf('app-version'));
  }
  win.AndroidRetiro = undefined;
  win.MacRetiro = {appVersion:()=>'2.34.567'};
  assert.match(win.settingsScreen(),/Versão 2\.34\.567/);
});

test('Settings keeps its actions when version information is missing, invalid or unavailable', () => {
  const {win} = openDiary({});
  for (const bridge of [undefined, {}, {appVersion:()=>'<img onerror=1>'}, {appVersion:()=>{throw Error('unavailable')}}]) {
    win.AndroidRetiro = bridge;
    const html = win.settingsScreen();
    assert.doesNotMatch(html,/app-version|onerror/);
    assert.match(html,/data-act="pairing"/);
    assert.match(html,/data-act="appearance"/);
  }
});
