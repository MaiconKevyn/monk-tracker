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
