'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('Studio theme is registered across shared web assets and Android shell', () => {
  assert.match(read('web/theme.js'), /['"]studio['"]/);
  const html = read('web/index.html');
  assert.match(html, /href="studio\.css"[\s\S]*href="habit-appearance\.css"/);
  assert.match(html, /src="studio\.js"[\s\S]*src="app\.js"/);
  assert.match(html, /name="style" value="studio"/);
  const app = read('web/app.js');
  assert.match(app, /dataset\.style === 'studio'\)\s*return studioDiary\(list\)/);
  assert.match(app, /style === 'studio'\)\s*content = studioWeek\(/);
  assert.match(app, /action === 'studioLayout'/);
  assert.match(read('web/habit-appearance.css'), /--st-tone:\s*var\(--habit-accent\)/);
  assert.doesNotMatch(read('web/monk-week.css'), /body:has\(\.mw/);
  assert.match(read('web/feedback.js'), /studio:\s*['"]orbit\.wav['"]/);
  assert.match(read('web/feedback.js'), /\.st-habit/);
  assert.match(read('web/feedback.css'), /data-style="studio"/);
  assert.match(read('web/feedback.css'), /\.fx-sweep-studio/);
  const activity = read('android/app/src/main/java/app/retiro/habitos/MainActivity.java');
  assert.match(activity, /Map\.entry\("studio\.js",\s*"application\/javascript"\)/);
  assert.match(activity, /Map\.entry\("studio\.css",\s*"text\/css"\)/);
});

test('Studio CSS defines solid 6-digit hex colors for native Android and theme-color tokens', () => {
  const css = read('web/studio.css');
  const lightBlock = css.match(/:root\[data-style="studio"\]\s*\{([\s\S]*?)\n\}/)?.[1];
  const darkBlock = css.match(/:root\[data-style="studio"\]\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(lightBlock, 'Missing light mode Studio token block');
  assert.ok(darkBlock, 'Missing dark mode Studio token block');
  for (const [label, block] of [['light', lightBlock], ['dark', darkBlock]]) {
    for (const token of ['--paper', '--surface', '--accent', '--ink']) {
      const m = block.match(new RegExp(token + ':\\s*(#[0-9a-fA-F]{6})\\s*;'));
      assert.ok(m, `Expected solid #RRGGBB hex for ${token} in Studio ${label} mode`);
    }
  }
});

test('Studio diary and weekly stats expose full feature parity across all states', () => {
  const Retiro = require('../web/model.js');
  const today = '2026-12-06';
  let data = Retiro.change({}, 'dev', 'habit/agua/2026-12-01', {
    name: 'Beber água', type: 'count', goal: 3, unit: 'L', icon: 'water', mode: 'dose', doseMl: 500,
    appearance: {icon: 'water', color: 'blue'}
  });
  data = Retiro.change(data, 'dev', 'habit/leitura/2026-12-01', {
    name: 'Ler livro', type: 'count', goal: 10, unit: 'páginas', icon: 'book', mode: 'target',
    appearance: {icon: 'book', color: 'violet'}
  });
  data = Retiro.change(data, 'dev', 'habit/academia/2026-12-01', {
    name: 'Ir à academia', type: 'check', goal: 1, unit: 'vez', icon: 'fitness', weekdays: [1, 2, 3, 4, 5, 6]
  });
  data = Retiro.change(data, 'dev', 'log/agua/2026-12-06', 1.5);
  data = Retiro.change(data, 'dev', 'log/leitura/2026-12-06', 10);

  const storage = new Map();
  const ctx = {
    Retiro,
    data,
    today,
    selected: today,
    calendarOpen: false,
    weekStartDay: () => 1,
    perfectMark: () => "<span></span>",
    diaryWeekNavigation: () => '<button data-act="week:-7"></button>',
    layoutButtons: action => ['list', 'grid', 'compact'].map(layout => `<button data-act="${action}:${layout}"></button>`).join(''),
    weekdays: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'],
    historyLabels: {done: 'Meta atingida', empty: 'Sem registro', partial: 'Meta parcial', rest: 'Descanso', inactive: 'Inativo', future: 'Futuro'},
    localStorage: {getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v)},
    document: {querySelector: () => null},
    esc: v => String(v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c])),
    number: v => v.toLocaleString('pt-BR', {maximumFractionDigits: 3}),
    fmt: (d, opts) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', opts),
    shortDate: d => d.slice(5),
    icon: name => `<svg data-icon="${name}"></svg>`,
    iconBtn: (act, label, glyph) => `<button data-act="${act}" aria-label="${label}">${glyph}</button>`,
    btn: (act, label, css = 'secondary') => `<button class="${css}" data-act="${act}">${label}</button>`,
    periodControl: (period, title) => `<div class="history-period">${title}</div>`,
    symbol: h => h.appearance?.icon || h.icon || 'spark',
    appearanceAttributes: (h, glyph) => `data-cat="${glyph}"` + (h?.appearance?.color ? ` data-habit-color="${h.appearance.color}"` : ''),
    detail: h => h.type === 'check' ? 'Uma vez ao dia' : `${h.goal} ${h.unit} por dia`,
    correctable: h => ['count', 'dose'].includes(Retiro.entryMode(h)),
    streak: Retiro.streak
  };
  vm.createContext(ctx);
  vm.runInContext(read('web/monk-week.js'), ctx);
  vm.runInContext(read('web/studio.js'), ctx);

  // List view on today
  const list = Retiro.habits(data, today);
  const diaryHtml = ctx.studioDiary(list);
  for (const required of [
    'data-act="pick"', 'data-act="voice"', 'data-act="routine"', 'data-act="totals"',
    'data-act="diaryWeek"', 'aria-expanded="false"',
    'data-act="studioLayout:list"', 'data-act="studioLayout:grid"',
    'data-act="dose:agua"', 'data-act="prismLess:agua"', 'data-act="toggle:leitura"',
    'data-habit-color="blue"', 'data-habit-color="violet"', 'st-hero-ring'
  ]) {
    assert.ok(diaryHtml.includes(required), `Studio diary missing ${required}`);
  }

  vm.runInContext(read('web/glass.js'), ctx);
  for (const renderDiary of [ctx.studioDiary, ctx.glassDiary]) {
    assert.doesNotMatch(renderDiary(list), /data-act="week:-7"/);
    ctx.calendarOpen = true;
    const open = renderDiary(list);
    for (const action of ['calendar', 'week:-7', 'day:2026-12-06']) {
      assert.ok(open.includes(`data-act="${action}"`));
    }
    assert.match(open, /aria-expanded="true"/);
    ctx.calendarOpen = false;
  }

  // Grid view
  storage.set('monk.studioLayout', 'grid');
  assert.ok(ctx.studioDiary(list).includes('st-list is-grid'));

  // Past day view includes return-to-today CTA
  ctx.selected = '2026-12-05';
  assert.ok(ctx.studioDiary(Retiro.habits(data, '2026-12-05')).includes('data-act="day:2026-12-06"'));

  // Weekly stats screen with comparison enabled
  ctx.selected = today;
  const period = Retiro.historyPeriod(today, 'week');
  const switcher = '<button data-act="historyMode:week" aria-pressed="true">Semana</button>';
  const weekHtml = ctx.studioWeek(period, switcher, 'agua', true);
  for (const required of [
    'st-week', 'st-bars-svg', 'data-act="compareWeeks"',
    'orbit-comparison', 'data-act="weekHabit:agua"', 'week-detail-agua'
  ]) {
    assert.ok(weekHtml.includes(required), `Studio weekly stats missing ${required}`);
  }
});

test('the Studio gradient keeps small white ring and metric labels readable', () => {
  const studio = read('web/studio.css');
  const gradients = [...studio.matchAll(/--st-aura-bg:\s*linear-gradient\(([^;]+)\);/g)];
  assert.ok(gradients.length);
  for (const [, gradient] of gradients) {
    const stops = gradient.match(/#[0-9a-f]{6}/gi);
    assert.ok(stops?.length >= 2);
    for (const stop of stops) {
      const [r, g, b] = stop.slice(1).match(/../g).map(hex => {
        const c = parseInt(hex, 16) / 255;
        return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
      });
      const contrast = 1.05 / (.2126 * r + .7152 * g + .0722 * b + .05);
      assert.ok(contrast >= 4.5, stop + ' against white has contrast ' + contrast);
    }
  }
  assert.match(studio, /\.stats-metrics div:nth-child\(2\) dt\s*\{color: inherit\}/);
});
