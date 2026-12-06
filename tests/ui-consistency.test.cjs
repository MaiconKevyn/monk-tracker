'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('Statistics keeps one unified header and tab switcher across Hoje, Semana, and Geral for every theme', () => {
  const app = read('web/app.js');
  const fnMatch = app.match(/function historyScreen\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(fnMatch, 'historyScreen() should exist in web/app.js');
  const body = fnMatch[1];
  // No theme should return early from historyScreen() bypassing the unified header + .history-mode switcher
  const returns = body.match(/\breturn\b/g) || [];
  assert.equal(returns.length, 1, 'historyScreen() must have a single unified return so Hoje/Semana/Geral never jump');
  assert.match(body, /return header\('Estatísticas'\)\s*\+\s*`<section class="history-view stats-view"><div class="history-mode"/);

  // weekHeader() must only render the period control, not duplicate h1 or .mw-tabs
  const weekJs = read('web/monk-week.js');
  const whMatch = weekJs.match(/function weekHeader\([^)]*\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(whMatch, 'weekHeader() should exist in web/monk-week.js');
  assert.doesNotMatch(whMatch[1], /<h1|mw-tabs/, 'weekHeader() must not duplicate the heading or tab switcher');
});

test('Shared layout shell avoids scrollbar shifts, sidebar hijacks, hover clobbering, and mobile overflows', () => {
  assert.match(read('web/style.css'), /scrollbar-gutter:\s*stable/);
  assert.doesNotMatch(read('web/monk-week.css'), /body:has\(\.mw/);
  assert.doesNotMatch(read('web/prism.css'), /body:has\(\.pr-week\)/);
  assert.doesNotMatch(read('web/glass.css'), /body:has\(\.gl-week\)/);
  assert.doesNotMatch(read('web/studio.css'), /body:has\(\.st-week\)/);

  const systemCss = read('web/system.css');
  assert.match(systemCss, /--page-max:\s*50rem/);
  assert.match(systemCss, /nav button:not\(\[aria-current="page"\]\)/);
  assert.doesNotMatch(systemCss, /\.agenda-head\s*\{[^}]*flex-wrap:\s*nowrap/);
  assert.doesNotMatch(systemCss, /\.monk-agenda-head\s*\{[^}]*flex-wrap:\s*nowrap/);
});
