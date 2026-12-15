'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('Priority 1 CSS optimizations avoid fixed backgrounds, per-cell shadows, and mobile per-card blur', () => {
  for (const file of fs.readdirSync(path.join(root, 'web')).filter(f => f.endsWith('.css'))) {
    assert.doesNotMatch(read('web/' + file), /background-attachment:\s*fixed/, `${file} must not use background-attachment: fixed`);
  }

  const glass = read('web/glass.css');
  assert.match(glass, /:root\[data-style="glass"\] body\s*\{[^}]*isolation:\s*isolate/);
  assert.match(glass, /:root\[data-platform="android"\]\[data-style="glass"\] \.gl-panel[\s\S]*backdrop-filter:\s*none/);
  assert.match(glass, /:root\[data-platform="android"\]\[data-style="glass"\] \.stats-metrics div\s*\{[^}]*backdrop-filter:\s*none/);
  assert.doesNotMatch(glass, /:root\[data-platform="android"\]\[data-style="glass"\] \.stats-metrics div\s*\{[^}]*background:/,
    'Android Glass KPI override must preserve tinted KPI card backgrounds');
  assert.doesNotMatch(glass, /\.stats-view \.history-cell\.done\s*\{[^}]*box-shadow:/);

  const studio = read('web/studio.css');
  assert.match(studio, /:root\[data-style="studio"\] body\s*\{[^}]*isolation:\s*isolate/);
  assert.match(studio, /:root\[data-platform="android"\]\[data-style="studio"\] \.st-clay/);
  assert.doesNotMatch(studio, /\.stats-view \.history-cell\.done\s*\{[^}]*box-shadow:/);

  const system = read('web/system.css');
  assert.match(system, /\.stats-card\s*\{[^}]*contain:\s*layout style/);
  assert.match(system, /\.stats-map\s*\{[^}]*content-visibility:\s*auto/);
  assert.match(system, /\.heat-svg\s*\{[^}]*width:\s*100%/);
});

test('Priority 2 WeakMap memoization caches immutable reports and invalidates cleanly on change', () => {
  const Retiro = require('../web/model.js');
  const today = '2026-12-06';
  let data = Retiro.change({}, 'dev', 'habit/agua/2026-09-01', {
    name: 'Beber água', type: 'count', goal: 3, unit: 'L', icon: 'water', mode: 'dose', doseMl: 500
  });
  data = Retiro.change(data, 'dev', 'habit/leitura/2026-09-01', {
    name: 'Ler livro', type: 'count', goal: 10, unit: 'páginas', icon: 'book'
  });
  data = Retiro.change(data, 'dev', 'log/agua/2026-12-06', 3);
  data = Retiro.change(data, 'dev', 'log/leitura/2026-12-06', 5);

  const period = Retiro.historyPeriod(today, 'week');
  const firstOverall = Retiro.overallStats(data, today);
  const secondOverall = Retiro.overallStats(data, today);
  assert.strictEqual(firstOverall, secondOverall, 'overallStats should return cached object for same immutable map');

  const firstWeek = Retiro.weekReport(data, period, today, true);
  const secondWeek = Retiro.weekReport(data, period, today, true);
  assert.strictEqual(firstWeek, secondWeek, 'weekReport should return cached object for same immutable map');

  const firstHabits = Retiro.habits(data, today);
  const secondHabits = Retiro.habits(data, today);
  assert.strictEqual(firstHabits, secondHabits, 'habits should return cached array for same immutable map');

  const updated = Retiro.change(data, 'dev', 'log/leitura/2026-12-06', 10);
  const nextOverall = Retiro.overallStats(updated, today);
  const nextWeek = Retiro.weekReport(updated, period, today, true);
  assert.notStrictEqual(nextOverall, firstOverall);
  assert.equal(nextOverall.done, firstOverall.done + 1);
  assert.equal(nextWeek.done, firstWeek.done + 1);
});

test('Priority 2 SVG 12-week heatmap, formatter cache, and Statistics parity work across all three themes on Android and macOS', () => {
  const Retiro = require('../web/model.js');
  const today = '2026-12-06';
  let data = Retiro.change({}, 'dev', 'space', {name: 'Maicon', perfectIcon: 'flame', weekStart: 1});
  for (let i = 0; i < 10; i++) {
    const id = 'hab' + i;
    data = Retiro.change(data, 'dev', `habit/${id}/2026-09-01`, {
      name: `Hábito ${i + 1}`, type: i % 2 === 0 ? 'count' : 'check', goal: i % 2 === 0 ? 4 : 1,
      unit: i % 2 === 0 ? 'doses' : 'vez', icon: 'water',
      weekdays: i === 9 ? [1, 2, 3, 4, 5] : undefined,
      appearance: {color: i % 2 === 0 ? 'blue' : 'violet'}
    });
  }
  for (let d = 0; d < 84; d++) {
    const date = Retiro.offset(today, -d);
    for (let i = 0; i < 10; i++) {
      if ((d + i) % 3 === 0) data = Retiro.change(data, 'dev', `log/hab${i}/${date}`, i % 2 === 0 ? 4 : 1);
      else if ((d + i) % 3 === 1 && i % 2 === 0) data = Retiro.change(data, 'dev', `log/hab${i}/${date}`, 2);
    }
  }

  for (const platform of ['android', 'mac']) {
    const storage = new Map();
    const elements = new Map();
    const rootEl = {dataset: {style: 'glass', theme: 'light', platform}};
    const stubEl = () => ({
      innerHTML: '', textContent: '', value: '', open: false, hidden: false,
      children: [], childElementCount: 0, dataset: {},
      addEventListener() {}, setAttribute() {}, removeAttribute() {},
      querySelector: () => null, querySelectorAll: () => [], contains: () => false,
      focus() {}, close() {}, showModal() {}
    });
    const doc = {
      documentElement: rootEl,
      activeElement: {matches: () => false, dataset: {}, id: ''},
      hidden: false,
      querySelector(sel) {
        if (!elements.has(sel)) elements.set(sel, stubEl());
        return elements.get(sel);
      },
      querySelectorAll: () => [],
      addEventListener() {}
    };
    const win = {
      Retiro,
      document: doc,
      localStorage: {
        retiroData: JSON.stringify(data),
        retiroDevice: 'test-dev',
        getItem: k => storage.get(k) ?? null,
        setItem: (k, v) => storage.set(k, v),
        removeItem: k => storage.delete(k)
      },
      AndroidRetiro: platform === 'android' ? {} : undefined,
      MacRetiro: platform === 'mac' ? {} : undefined,
      getMonkLayout: () => 'list',
      setMonkLayout() {},
      getMonkCompletedBottom: () => false,
      MonkFeedback: {enter() {}, progress() {}, complete() {}, preview() {}},
      crypto: {randomUUID: () => 'uuid-1'},
      getComputedStyle: () => ({getPropertyValue: () => ''}),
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
    vm.runInContext(`today = '${today}'; selected = '${today}'; historyDate = '${today}';`, win);

    const allStyles = ['prism', 'glass', 'studio'];
    const circularStyles = new Set(['prism', 'glass', 'studio']);

    for (const style of allStyles) {
      rootEl.dataset.style = style;
      for (const mode of ['today', 'week', 'overall']) {
        vm.runInContext(`historyMode = '${mode}'; showMonth = false;`, win);
        const html = vm.runInContext('historyScreen()', win);
        assert.ok(html.includes('Estatísticas'), `${platform}/${style}/${mode} missing heading`);
        assert.ok(html.includes('data-act="historyMode:today"'), `${platform}/${style}/${mode} missing switcher`);
        if (mode === 'today') {
          assert.ok(html.includes('stats-ring') && html.includes('stats-list'), `${platform}/${style}/today missing ring/list`);
        } else if (mode === 'week') {
          assert.ok(html.includes('historyStep:previous'), `${platform}/${style}/week missing period control`);
        } else if (mode === 'overall') {
          assert.ok(html.includes('stats-metrics'), `${platform}/${style}/overall missing KPI metrics`);
          assert.ok(html.includes('class="heat-svg"'), `${platform}/${style}/overall should render compact SVG heatmap`);
          assert.doesNotMatch(html, /class="heat-grid"/, `${platform}/${style}/overall must not emit 840 HTML spans`);
          const expectedRx = circularStyles.has(style) ? 'rx="7"' : 'rx="2"';
          assert.ok(html.includes(expectedRx), `${platform}/${style}/overall expected ${expectedRx}`);
          assert.ok(html.includes('history-legend'), `${platform}/${style}/overall missing legend`);

          // Month drill-down still works cleanly
          vm.runInContext('showMonth = true;', win);
          const monthHtml = vm.runInContext('historyScreen()', win);
          assert.ok(monthHtml.includes('history-strip'), `${platform}/${style}/month missing strip`);
        }
      }
    }
  }
});

test('Priority 2 surgical weekHabit toggle updates only the expanded row cleanly', () => {
  const Retiro = require('../web/model.js');
  const today = '2026-12-06';
  let data = Retiro.change({}, 'dev', 'habit/agua/2026-12-01', {
    name: 'Beber água', type: 'count', goal: 3, unit: 'L', icon: 'water'
  });
  data = Retiro.change(data, 'dev', 'habit/ler/2026-12-01', {
    name: 'Ler livro', type: 'count', goal: 10, unit: 'páginas', icon: 'book'
  });
  data = Retiro.change(data, 'dev', 'log/agua/2026-12-06', 2);

  const rows = new Map();
  for (const id of ['agua', 'ler']) {
    let detailHtml = '';
    const attrs = {'aria-expanded': 'false'};
    const rowEl = {
      querySelector(sel) {
        if (sel === '.mw-detail' && detailHtml) return {remove() { detailHtml = ''; }};
        return null;
      },
      insertAdjacentHTML(pos, html) {
        assert.equal(pos, 'beforeend');
        detailHtml = html;
      },
      get detailHtml() { return detailHtml; }
    };
    const btnEl = {
      attrs,
      setAttribute(k, v) { attrs[k] = String(v); },
      removeAttribute(k) { delete attrs[k]; },
      closest(sel) { return sel === '.mw-row' ? rowEl : null; }
    };
    rows.set(id, {btnEl, rowEl, attrs});
  }

  const rootEl = {dataset: {style: 'glass', theme: 'light'}};
  const stubEl = () => ({
    innerHTML: '', textContent: '', value: '', open: false, hidden: false,
    children: [], childElementCount: 0, dataset: {},
    addEventListener() {}, setAttribute() {}, removeAttribute() {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
    focus() {}, close() {}, showModal() {}
  });
  const doc = {
    documentElement: rootEl,
    activeElement: {matches: () => false, dataset: {}, id: ''},
    hidden: false,
    querySelector(sel) {
      const m = sel.match(/\[data-act="weekHabit:(agua|ler)"\]/);
      if (m) return rows.get(m[1]).btnEl;
      return stubEl();
    },
    querySelectorAll: () => [],
    addEventListener() {}
  };
  const win = {
    Retiro,
    CSS: {escape: s => s},
    document: doc,
    localStorage: {retiroData: JSON.stringify(data), retiroDevice: 'd', getItem: () => null, setItem() {}, removeItem() {}},
    getMonkLayout: () => 'list',
    setMonkLayout() {},
    getMonkCompletedBottom: () => false,
    MonkFeedback: {enter() {}, progress() {}, complete() {}, preview() {}},
    crypto: {randomUUID: () => 'u1'},
    getComputedStyle: () => ({getPropertyValue: () => ''}),
    addEventListener() {}, scrollTo() {}, setInterval: () => 0, setTimeout: () => 0, clearTimeout() {}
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
  vm.runInContext(`today = '${today}'; selected = '${today}'; historyDate = '${today}';`, win);

  assert.equal(vm.runInContext(`toggleWeekHabitRow(null, 'agua')`, win), true);
  assert.equal(rows.get('agua').attrs['aria-expanded'], 'true');
  assert.equal(rows.get('agua').attrs['aria-controls'], 'week-detail-agua');
  assert.ok(rows.get('agua').rowEl.detailHtml.includes('id="week-detail-agua"'));

  assert.equal(vm.runInContext(`toggleWeekHabitRow('agua', 'ler')`, win), true);
  assert.equal(rows.get('agua').attrs['aria-expanded'], 'false');
  assert.equal(rows.get('agua').rowEl.detailHtml, '');
  assert.equal(rows.get('ler').attrs['aria-expanded'], 'true');
  assert.ok(rows.get('ler').rowEl.detailHtml.includes('id="week-detail-ler"'));

  assert.equal(vm.runInContext(`toggleWeekHabitRow('ler', null)`, win), true);
  assert.equal(rows.get('ler').attrs['aria-expanded'], 'false');
  assert.equal(rows.get('ler').rowEl.detailHtml, '');
});

test('Priority 3 gates inactive theme stylesheets while preserving all appearance previews and async Android widget IPC', () => {
  const html = read('web/index.html');
  for (const sheet of ['prism', 'glass', 'studio']) {
    assert.match(html, new RegExp(`<link[^>]*href="${sheet}\\.css"[^>]*data-theme-sheet="${sheet}"`));
  }

  const themesCss = read('web/themes.css');
  for (const cls of ['.sample-prism', '.sample-glass', '.sample-studio', '.sw-prism-1', '.sw-glass-1', '.sw-studio-1']) {
    assert.ok(themesCss.includes(cls), `themes.css missing always-on preview rule ${cls}`);
  }

  const themeJs = read('web/theme.js');
  assert.match(themeJs, /function syncThemeSheets\(activeStyle\)/);
  assert.match(themeJs, /syncThemeSheets\(root\.dataset\.style\);\s*\n\s*const computed = getComputedStyle\(root\);/,
    'theme.js must enable the active theme sheet before calling getComputedStyle(root)');

  // Execute theme.js in VM to verify CSSStyleSheet.disabled toggling (synchronous re-enable with zero FOUC)
  const links = ['prism', 'glass', 'studio'].map(name => ({dataset: {themeSheet: name}, sheet: {disabled: false}}));
  const rootEl = {dataset: {}};
  const storage = new Map([['monk.style', 'studio']]);
  let onDomReady;
  const ctx = {
    localStorage: {getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k)},
    matchMedia: () => ({matches: false, addEventListener() {}}),
    document: {
      readyState: 'interactive',
      documentElement: rootEl,
      querySelector(sel) {
        if (sel === 'meta[name="theme-color"]') return {content: ''};
        if (sel === '#appearance') return {addEventListener() {}, querySelector: () => null, showModal() {}, close() {}};
        return null;
      },
      querySelectorAll(sel) {
        if (sel === 'link[data-theme-sheet]') return links;
        return [];
      },
      addEventListener(evt, fn) { if (evt === 'DOMContentLoaded') onDomReady = fn; }
    },
    getComputedStyle: () => ({getPropertyValue: () => '#f3f0e8'}),
    CustomEvent: class { constructor(name, init) { this.name = name; this.detail = init?.detail; } },
    addEventListener() {},
    dispatchEvent() {}
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(themeJs, ctx);
  assert.equal(links.find(l => l.dataset.themeSheet === 'studio').sheet.disabled, false);
  assert.equal(links.find(l => l.dataset.themeSheet === 'glass').sheet.disabled, true);
  assert.equal(links.find(l => l.dataset.themeSheet === 'prism').sheet.disabled, true);

  // Android MainActivity offloads widget publishes & theme refreshes off the WebView bridge thread
  const activity = read('android/app/src/main/java/app/retiro/habitos/MainActivity.java');
  assert.match(activity, /widgetWorker = Executors\.newSingleThreadExecutor\(\)/);
  assert.match(activity, /runWidgetTask\(\(\) -> WidgetStore\.publish/);
  assert.match(activity, /runWidgetTask\(\(\) -> \{\s*if \(!WidgetTheme\.save/);
  assert.match(activity, /web\.setOverScrollMode\(View\.OVER_SCROLL_NEVER\)/);
});

test('mapa de 12 semanas conserva as 84 datas, inclusive na virada de ano e em mapas adiados', () => {
  const {offset} = require('../web/model.js');
  const dates = Array.from({length:84}, (_, i) => offset('2026-11-16', i));
  const states = ['partial','empty','done','weekly','optional','recorded','inactive','rest','weeklyPartial','future'];
  const row = {name:'Leitura', days:dates.map((_,i) => states[i % states.length])};
  const context = vm.createContext({
    IntersectionObserver: function() {}, esc:String, shortDate:String, historyRowSummary:()=>'resumo',
    historyLabels:Object.fromEntries(states.map(s=>[s,s]))
  });
  vm.runInContext(read('web/statistics.js'),context);
  const svg = context.heatSvg(row,0,dates);
  assert.ok(svg.includes(context.heatCells(row,dates)));
  const lines = [...svg.matchAll(/<svg y="([^"]+)%"[^>]+>(.*?)<\/svg>/g)];
  assert.equal(lines.length,7);
  lines.forEach(([,y,html], weekday) => {
    assert.equal(Number(y),100 * weekday / 7);
    const cells = [...html.matchAll(/<rect x="(\d+)"[^>]+class="heat-cell (\w+)"><title>(.*?)<\/title>/g)];
    assert.equal(cells.length,12);
    cells.forEach(([,x,state,label],week) => {
      const i = week * 7 + weekday;
      assert.equal(Number(x),week * 24 + 5);
      assert.equal(state,row.days[i]);
      assert.equal(label, dates[i] + ' · ' + row.days[i]);
    });
    assert.equal((html.match(/class="heat-partial"/g)||[]).length,cells.filter(c=>c[2]==='partial').length);
  });
  const delayed = context.heatSvg(row,4,dates);
  assert.match(delayed,/data-map-index="4"/);
  assert.doesNotMatch(delayed,/<rect/);
  assert.match(delayed,/aria-label="Leitura · resumo"/);
});

test('mapa direciona o toque à semana escolhida e o teclado à semana atual', () => {
  const context = vm.createContext({});
  vm.runInContext(read('web/statistics.js'),context);
  const left = 37.2;
  for (const width of [157.4,288,437]) {
    for (let i = 0; i < 12; i++) {
      assert.equal(context.mapWeekIndex(left + (i+.5)*width/12,left,width),i);
    }
    assert.equal(context.mapWeekIndex(left,left,width),0);
    assert.equal(context.mapWeekIndex(left+width,left,width),11);
    assert.equal(context.mapWeekIndex(null,left,width),11);
    assert.equal(context.mapWeekIndex(left-10,left,width),11);
  }
});
