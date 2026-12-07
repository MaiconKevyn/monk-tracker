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

test('today, weekly detail and lifetime totals isolate voice events by day, habit and unit', () => {
  const {routine, weekReport, overallStats} = require('../web/model.js');
  const date = '2026-12-02', previous = '2026-12-01';
  let data = {};
  const write = (key, value) => { data = change(data, 'test', key, value); };
  const voice = (session,id,amount,unit,extra={}) => write('voice/'+session+'/'+date,{id,amount,unit,cancelled:false,...extra});
  write('habit/water/'+date,{name:'Água',type:'count',unit:'L',goal:2});
  write('habit/gym/'+date,{name:'Academia',type:'check',unit:'vez',goal:1});
  write('voice/old/'+previous,{id:'water',amount:3,unit:'L',cancelled:false});
  voice('saved','water',0.5,'L');
  write('log/water/'+date,{total:1.5,seen:{saved:0.5}});
  voice('wrong-unit','water',500,'ml');
  voice('cancelled','water',1,'L',{cancelled:true});
  voice('new','water',0.5,'L');
  voice('check','gym',1,'vez',{floor:true});
  const period = historyPeriod(date,'week');
  assert.deepEqual(routine(data,date).map(h=>h.total),[1,2]);
  const report = weekReport(data,period,date,true);
  assert.deepEqual(report.rows.map(r=>r.details[2].total),[1,2]);
  assert.equal(overallStats(data,date).done,2);
  voice('new','water',0.5,'L',{cancelled:true});
  assert.deepEqual(routine(data,date).map(h=>h.total),[1,1.5]);
  assert.equal(weekReport(data,period,date).done,1);
  assert.equal(overallStats(data,date).done,1);
});

test('registros sem meta preservam o histórico e ficam fora de metas e sequências', () => {
  const {merge, habits, goalProgress, weekReport, overallStats} = require('../web/model.js');
  const period = historyPeriod('2026-12-07', 'week');
  const goal = {name:'Caminhar', type:'check', unit:'vez', goal:1};
  const tracking = {...goal, trackingOnly:true};
  let data = change({}, 'mac', 'habit/walk/2026-12-07', goal);
  const write = (key, value) => { data = change(data, 'phone', key, value); };
  write('log/walk/2026-12-07', 1);
  write('habit/walk/2026-12-08', tracking);
  write('voice/walked/2026-12-09', {id:'walk', unit:'vez', amount:1, floor:true, cancelled:false});
  write('habit/walk/2026-12-10', goal);
  write('log/walk/2026-12-10', 1);
  const report = weekReport(merge({}, data), period, '2026-12-10');
  assert.deepEqual(report.rows[0].days.slice(0,4), ['done','optional','recorded','done']);
  assert.deepEqual(report.perfect.slice(0,4), [true,false,false,true]);
  assert.equal(report.rows[0].recorded, 1);
  assert.equal(report.percent, 100);
  assert.deepEqual(overallStats(data, '2026-12-10'), {done:2, eligible:2, current:2, best:2});
  assert.equal(habits(data, '2026-12-09')[0].total, 1);
  assert.deepEqual(goalProgress(habits(data, '2026-12-09')), {done:0,total:0});
  write('habit/optional/2026-12-07', tracking);
  write('log/optional/2026-12-07', 1);
  assert.deepEqual(goalProgress(habits(data, '2026-12-07')), {done:1,total:1});
  assert.deepEqual(overallStats(data, '2026-12-10'), {done:2,eligible:2,current:2,best:2});
});
