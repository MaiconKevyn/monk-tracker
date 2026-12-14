const test = require('node:test');
const assert = require('node:assert/strict');
const {applyWidgetTaps, change, habits} = require('../web/model.js');

test('widget taps preserve their order and can be replayed after a save before acknowledgment', () => {
  const day = '2026-12-06';
  let data = change({}, 'phone', 'habit/agua/' + day, {name:'Água', type:'count', unit:'L', goal:2});
  data = change(data, 'phone', 'habit/treino/' + day, {name:'Treino', type:'check', unit:'vez', goal:1});
  const event = (key, id, amount, unit, flags = {}) => ({key:key + '/' + day, day, id, amount, unit, ...flags});
  const taps = [
    event('voice/agua1', 'agua', 0.3, 'L'),
    event('voice/check1', 'treino', 1, 'vez', {floor:true}),
    event('uncheck/undo1', 'treino', 0, 'vez', {uncheck:true}),
    event('voice/agua2', 'agua', 0.3, 'L'),
    event('voice/check2', 'treino', 1, 'vez', {floor:true})
  ];
  const saved = applyWidgetTaps(data, 'phone', taps);
  assert.deepEqual(habits(saved, day).map(h => h.total), [0.6, 1]);
  assert.deepEqual(applyWidgetTaps(saved, 'phone', taps), saved);
  const cleared = applyWidgetTaps(saved, 'phone', [event('uncheck/undo2', 'treino', 0, 'vez', {uncheck:true})]);
  assert.deepEqual(habits(cleared, day).map(h => h.total), [0.6, 0]);
});

test('water widget keeps the saved serving unit when replaying a batch after an upgrade', () => {
  const day = '2026-12-14';
  for (const [unit, goal, amount] of [['L', 3, 0.5], ['litros', 3, 0.5], ['ml', 3000, 500], ['mililitros', 3000, 500]]) {
    const diary = change({}, 'phone', 'habit/agua/' + day, {
      name: 'Beber água', type: 'count', mode: 'dose', doseMl: 500, unit, goal
    });
    const taps = Array.from({length: 10}, (_, i) => ({
      key: 'voice/water' + i + '/' + day, day, id: 'agua', amount, unit
    }));
    const saved = applyWidgetTaps(diary, 'phone', taps);
    const [water] = habits(saved, day);
    assert.equal(water.total, 10 * amount);
    assert.equal(water.unit, unit);
    assert.deepEqual(applyWidgetTaps(saved, 'phone', taps), saved);
  }
});

test('a quick panel batch can undo a check and an occurrence while keeping both water servings', () => {
  const day = '2026-12-14';
  const phone = 'phone';
  let diary = change({}, phone, 'habit/agua/' + day, {name:'Água', type:'count', unit:'L', goal:3});
  diary = change(diary, phone, 'habit/alongar/' + day, {name:'Alongar', type:'check', unit:'vez', goal:1});
  diary = change(diary, phone, 'habit/cafe/' + day, {name:'Café', type:'check', unit:'vez', goal:1, trackingOnly:true});
  const toggle = (id, undo) => ({
    id, day, unit: 'vez', amount: undo ? 0 : 1,
    key: (undo ? 'uncheck/' : 'voice/') + id + '/' + day,
    ...(undo ? {uncheck:true} : {floor:true})
  });
  const dose = i => ({id:'agua', day, unit:'L', amount:0.5, key:'voice/dose' + i + '/' + day});
  const taps = [toggle('alongar', false), toggle('alongar', true),
    toggle('cafe', false), toggle('cafe', true), dose(1), dose(2)];
  const saved = applyWidgetTaps(diary, phone, taps);
  assert.deepEqual(Object.fromEntries(habits(saved, day).map(h => [h.id, h.total])), {agua:1, alongar:0, cafe:0});
  assert.deepEqual(applyWidgetTaps(saved, phone, taps), saved);
});

test('an avoid goal can be checked and undone from the same widget batch', () => {
  const day = '2026-12-14';
  const goal = {name:'Dia sem videogame', type:'avoid', unit:'dia', goal:1};
  const diary = change({}, 'phone', 'habit/jogos/' + day, goal);
  const item = {id:'jogos', day, unit:'dia'};
  const taps = [
    {...item, key:'voice/mark/' + day, amount:1, floor:true},
    {...item, key:'uncheck/revert/' + day, amount:0, uncheck:true}
  ];
  const saved = applyWidgetTaps(diary, 'phone', taps);
  assert.equal(habits(saved, day)[0].total, 0);
  assert.deepEqual(applyWidgetTaps(saved, 'phone', taps), saved);
});
