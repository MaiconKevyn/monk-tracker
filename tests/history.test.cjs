const test = require('node:test');
const assert = require('node:assert/strict');
const {change, historyPeriod, habitHistory} = require('../web/model.js');

test('períodos completos incluem fevereiro bissexto e semana entre dois anos', () => {
  assert.deepEqual(historyPeriod('2024-02-29','month'), {
    start:'2024-02-01', end:'2024-02-29', previous:'2024-01-01', next:'2024-03-01'
  });
  assert.deepEqual(historyPeriod('2027-01-03','week'), {
    start:'2026-12-28', end:'2027-01-03', previous:'2026-12-21', next:'2027-01-04'
  });
});

test('cartões contam apenas dias ativos até hoje e aplicam a meta e a voz de cada dia', () => {
  const period = historyPeriod('2026-11-18', 'week');
  const habit = {name:'Leitura', type:'count', unit:'páginas', goal:10};
  let data = {};
  function write(key, value) { data = change(data, 'teste', key, value); }
  write('habit/livro/2026-11-17', habit);
  write('log/livro/2026-11-17', 10);
  write('habit/livro/2026-11-18', {...habit, goal:20});
  write('log/livro/2026-11-18', 10);
  write('voice/sessao/2026-11-19', {id:'livro',unit:'páginas',amount:20,cancelled:false});
  write('habit/livro/2026-11-21', null);
  const {rows} = habitHistory(data, period, '2026-11-21');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].done, 2);
  assert.equal(rows[0].eligible, 4);
  assert.deepEqual(rows[0].days, ['inactive','done','partial','done','empty','inactive','future']);
  assert.deepEqual(habitHistory(data,historyPeriod('2026-12-10','week'),'2026-12-10').rows, []);
});

test('totais gerais respeitam mudanças de meta, pausas, registros por voz e o dia em aberto', () => {
  const {overallStats} = require('../web/model.js');
  const water = {name:'Água', goal:2, type:'count', unit:'L'};
  let data = {};
  function write(key, value) { data = change(data, 'teste', key, value); }
  write('habit/agua/2026-11-01', water);
  write('log/agua/2026-11-01', 2);
  write('voice/copo/2026-11-02', {id:'agua', unit:'L', amount:2, cancelled:false});
  write('habit/agua/2026-11-03', {...water, goal:3});
  write('log/agua/2026-11-03', 2);
  write('habit/agua/2026-11-04', null);
  write('habit/agua/2026-11-07', water);
  write('habit/livro/2026-11-07', {name:'Livro', goal:1, type:'check', unit:'vez'});
  write('log/agua/2026-11-07', 2);
  write('log/livro/2026-11-07', 1);
  assert.deepEqual(overallStats(data, '2026-11-08'), {done:4, eligible:7, best:2, current:1});
  assert.deepEqual(overallStats(data, '2026-11-09'), {done:4, eligible:9, best:2, current:0});
  assert.deepEqual(overallStats(data, '2026-10-31'), {done:0, eligible:0, best:0, current:0});
});

test('progresso do desafio calcula dias conquistados, nível da chama e hábitos pendentes hoje', () => {
  const {challengeProgress} = require('../web/model.js');
  let data = {};
  const write = (key, value) => { data = change(data, 'teste', key, value); };
  assert.equal(challengeProgress(data, '2026-12-06').active, false);

  write('focus', {name:'10 Dias Modo Monge', start:'2026-12-01', end:'2026-12-10'});
  write('habit/agua/2026-12-01', {name:'Água', goal:3, type:'count', unit:'L'});
  write('habit/ler/2026-12-01', {name:'Ler', goal:1, type:'check', unit:'vez'});
  for (const d of ['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05']) {
    write('log/agua/' + d, 3);
    write('log/ler/' + d, 1);
  }
  write('log/ler/2026-12-06', 1);

  const mid = challengeProgress(data, '2026-12-06');
  assert.equal(mid.active, true);
  assert.equal(mid.totalDays, 10);
  assert.equal(mid.currentDay, 6);
  assert.equal(mid.conqueredDays, 5);
  assert.equal(mid.todayDone, false);
  assert.equal(mid.todayRemainingHabits, 1);
  assert.equal(mid.flameLevel, 2);

  write('log/agua/2026-12-06', 3);
  const ignited = challengeProgress(data, '2026-12-06');
  assert.equal(ignited.conqueredDays, 6);
  assert.equal(ignited.todayDone, true);
  assert.equal(ignited.todayRemainingHabits, 0);
  assert.equal(ignited.flameLevel, 3);
  assert.equal(ignited.remainingDays, 4);
});

test('semana ilustrada usa metas vigentes e só acende dias elegíveis completos', () => {
  const {weekReport} = require('../web/model.js');
  const period = historyPeriod('2026-12-04', 'week');
  let data = {};
  const write = (key, value) => { data = change(data, 'teste', key, value); };
  const water = {name:'Água', type:'count', unit:'L', goal:2};
  write('habit/agua/2026-12-01', water);
  write('log/agua/2026-12-01', 2);
  write('habit/agua/2026-12-02', {...water, goal:3});
  write('log/agua/2026-12-02', 1);
  const week = weekReport(data, period, '2026-12-03', true);
  assert.deepEqual(week.perfect, [false,true,false,false,false,false,false]);
  assert.equal(week.percent, 33);
  assert.equal(week.rows[0].details[1].goal, 2);
  assert.equal(week.rows[0].details[2].total, 1);
  assert.equal(week.rows[0].details[2].goal, 3);
  assert.equal(weekReport({}, period, '2026-12-03').percent, null);
});
