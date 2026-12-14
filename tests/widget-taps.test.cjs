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
