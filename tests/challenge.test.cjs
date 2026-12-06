const test = require('node:test');
const assert = require('node:assert/strict');
const {change, merge, challengeProgress} = require('../web/model.js');
require('../web/icons.js');
require('../web/challenge.js');

test('chama cresce progressivamente a cada dia conquistado até a Chama Mestre no Dia 10', () => {
  let data = {};
  const write = (k, v) => { data = change(data, 'mac', k, v); };
  write('habit/agua/2026-12-01', {name: 'Beber água', type: 'count', goal: 3, unit: 'L'});
  write('habit/ler/2026-12-01', {name: 'Ler', type: 'count', goal: 10, unit: 'páginas'});
  write('focus', {name: '10 Dias Modo Monge', start: '2026-12-01', end: '2026-12-10', rule: 'strict'});

  const scales = [];
  for (let i = 1; i <= 10; i++) {
    const d = '2026-12-' + String(i).padStart(2, '0');
    write('log/agua/' + d, 3);
    write('log/ler/' + d, 10);
    const ch = challengeProgress(data, d);
    assert.equal(ch.broken, false);
    assert.equal(ch.effectiveConquered, i);
    const head = ch.days.find(x => x.isFrontierHead);
    assert.ok(head, 'deve marcar a ponta da fronteira');
    assert.equal(head.dayNumber, i);
    scales.push(head.flameScale);
  }

  for (let i = 1; i < scales.length; i++) {
    assert.ok(scales[i] > scales[i - 1], `chama do dia ${i + 1} (${scales[i]}) deve ser maior que dia ${i} (${scales[i - 1]})`);
  }
  assert.equal(scales[scales.length - 1], 100);

  const finalState = challengeProgress(data, '2026-12-10');
  assert.equal(finalState.phase, 'conquered');
  assert.equal(finalState.flameLevel, 4);
  assert.equal(finalState.flameState, 'master');
  assert.equal(finalState.percent, 100);
});

test('Modo Raiz apaga a chama ao falhar um dia anterior e reacende se o registro for corrigido', () => {
  let data = {};
  const write = (k, v) => { data = change(data, 'phone', k, v); };
  write('habit/meditar/2026-12-01', {name: 'Meditar', type: 'check', goal: 1, unit: 'vez'});
  write('focus', {name: '7 Dias Modo Monge', start: '2026-12-01', end: '2026-12-07', rule: 'strict'});
  write('log/meditar/2026-12-01', 1);
  write('log/meditar/2026-12-02', 1);
  // Dia 3 (2026-12-03) ficou sem registro; hoje é 2026-12-04

  const broken = challengeProgress(data, '2026-12-04');
  assert.equal(broken.broken, true);
  assert.equal(broken.phase, 'broken');
  assert.equal(broken.failedOnDay, 3);
  assert.equal(broken.streakBeforeBreak, 2);
  assert.equal(broken.percent, 0);
  assert.equal(broken.flameState, 'extinguished');

  // Corrigir o Dia 3 restaura a chama imediatamente
  write('log/meditar/2026-12-03', 1);
  const restored = challengeProgress(data, '2026-12-04');
  assert.equal(restored.broken, false);
  assert.equal(restored.phase, 'active');
  assert.equal(restored.effectiveConquered, 3);
});

test('Modo Travessia congela sem apagar a chama quando um dia falha e avança nos dias 100%', () => {
  let data = {};
  const write = (k, v) => { data = change(data, 'mac', k, v); };
  write('habit/piano/2026-12-01', {name: 'Piano', type: 'check', goal: 1, unit: 'vez'});
  write('focus', {name: '10 Dias Travessia', start: '2026-12-01', end: '2026-12-10', rule: 'traverse'});
  write('log/piano/2026-12-01', 1);
  write('log/piano/2026-12-02', 1);
  // Falhou em 2026-12-03; hoje é 2026-12-04

  const paused = challengeProgress(data, '2026-12-04');
  assert.equal(paused.broken, false);
  assert.equal(paused.frozen, true);
  assert.equal(paused.flameState, 'frozen');
  assert.equal(paused.effectiveConquered, 2);
  assert.equal(paused.percent, 20);

  write('log/piano/2026-12-04', 1);
  const resumed = challengeProgress(data, '2026-12-04');
  assert.equal(resumed.frozen, false);
  assert.equal(resumed.effectiveConquered, 3);
  assert.equal(resumed.percent, 30);
});

test('pacto seletivo exige apenas os hábitos escolhidos e encerrar desafio sincroniza focus nulo', () => {
  let mac = {};
  mac = change(mac, 'mac', 'habit/agua/2026-12-01', {name: 'Água', type: 'count', goal: 3, unit: 'L'});
  mac = change(mac, 'mac', 'habit/extra/2026-12-01', {name: 'Extra opcional', type: 'check', goal: 1, unit: 'vez'});
  mac = change(mac, 'mac', 'focus', {
    name: 'Foco Água', start: '2026-12-01', end: '2026-12-07',
    rule: 'strict', habits: ['agua']
  });
  mac = change(mac, 'mac', 'log/agua/2026-12-01', 3);

  const ch = challengeProgress(mac, '2026-12-01');
  assert.equal(ch.todayDone, true);
  assert.equal(ch.todayTotalCount, 1);
  assert.equal(ch.effectiveConquered, 1);

  const endedOnPhone = change(mac, 'phone', 'focus', null);
  const synced = merge(mac, endedOnPhone);
  assert.equal(synced.focus.value, null);
  assert.equal(challengeProgress(synced, '2026-12-01').active, false);
});

test('renderizador gera as 3 propostas por tema sem estilos inline e com botão de calendário', () => {
  globalThis.document = {documentElement: {dataset: {style: 'pixel'}}};
  let data = {};
  data = change(data, 'mac', 'habit/agua/2026-12-01', {name: 'Água', type: 'count', goal: 3, unit: 'L'});
  data = change(data, 'mac', 'habit/ler/2026-12-01', {name: 'Ler', type: 'check', goal: 1, unit: 'vez'});
  data = change(data, 'mac', 'focus', {name: '10 Dias Modo Monge', start: '2026-12-01', end: '2026-12-10', rule: 'strict'});
  data = change(data, 'mac', 'log/agua/2026-12-01', 3);
  data = change(data, 'mac', 'log/ler/2026-12-01', 1);
  data = change(data, 'mac', 'log/agua/2026-12-02', 3);

  const px = globalThis.MonkChallenge.render(data, '2026-12-02', {style: 'pixel', calendarOpen: false});
  assert.match(px, /ch-pixel/);
  assert.match(px, /frontier-pixel\.jpg/);
  assert.match(px, /toggleCalendar/);
  assert.doesNotMatch(px, /\sstyle=/);

  for (const style of ['kintsugi', 'brisa']) {
    const map = globalThis.MonkChallenge.render(data, '2026-12-02', {style});
    assert.ok(map.includes('ch-map-' + style));
    assert.match(map, /Dia 10 · Cume/);
    assert.match(map, /Chama do Desafio/);
    assert.doesNotMatch(map, /\sstyle=/);
  }

  const orbit = globalThis.MonkChallenge.render(data, '2026-12-02', {style: 'orbit'});
  assert.ok(orbit.includes('ch-trail-orbit'));
  assert.match(orbit, /CONQUISTA/);
  assert.match(orbit, /DIA 2 DE 10/);
  assert.doesNotMatch(orbit, /\sstyle=/);

  const monk = globalThis.MonkChallenge.render(data, '2026-12-02', {style: 'monk'});
  assert.ok(monk.includes('ch-monk-card'));
  assert.match(monk, /CONQUISTA/);
  assert.match(monk, /DIA 2 DE 10/);
  assert.match(monk, /<animate\s/);
  assert.doesNotMatch(monk, /\sstyle=/);

  const glass = globalThis.MonkChallenge.render(data, '2026-12-02', {style: 'glass', calendarOpen: false});
  assert.ok(glass.includes('gl-challenge'));
  assert.match(glass, /Dia 2 de 10/);
  assert.match(glass, /toggleCalendar/);
  assert.doesNotMatch(glass, /\sstyle=/);
});

test('estado apagado no Modo Raiz exibe 0/N e pílula APAGADA em vez de progresso antigo', () => {
  let data = {};
  data = change(data, 'mac', 'habit/meditar/2026-12-01', {name: 'Meditar', type: 'check', goal: 1, unit: 'vez'});
  data = change(data, 'mac', 'focus', {name: '7 Dias Raiz', start: '2026-12-01', end: '2026-12-07', rule: 'strict'});
  data = change(data, 'mac', 'log/meditar/2026-12-01', 1);
  data = change(data, 'mac', 'log/meditar/2026-12-02', 1);
  // Dia 3 falhou; hoje é Dia 4
  const pxBroken = globalThis.MonkChallenge.render(data, '2026-12-04', {style: 'pixel'});
  assert.match(pxBroken, /APAGADA/);
  assert.doesNotMatch(pxBroken, /NÍVEL 1/);
  const mapBroken = globalThis.MonkChallenge.render(data, '2026-12-04', {style: 'kintsugi'});
  assert.match(mapBroken, /0\/7/);
  assert.match(mapBroken, /restartChallenge/);
  const glassBroken = globalThis.MonkChallenge.render(data, '2026-12-04', {style: 'glass'});
  assert.match(glassBroken, /Chama apagada/);
  assert.match(glassBroken, /0\/7/);
  assert.match(glassBroken, /restartChallenge/);
  assert.doesNotMatch(glassBroken, /\sstyle=/);
});
