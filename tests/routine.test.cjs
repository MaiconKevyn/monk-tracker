const test = require('node:test');
const assert = require('node:assert/strict');
const {change, merge, offset, routine, habits, overallStats, weekReport} = require('../web/model');
const monday = '2026-11-23', sunday = offset(monday, 6);
const gym = {name:'Academia', type:'check', unit:'vez', goal:1, weekdays:[1,3,5]};
const water = {name:'Água', type:'count', unit:'L', goal:3};
function example() {
  let data = change({}, 'mac', 'habit/gym/' + monday, gym);
  data = change(data, 'mac', 'habit/water/' + monday, water);
  for (let i = 0; i < 7; i++) {
    const date = offset(monday, i);
    data = change(data, 'phone', 'log/water/' + date, 3);
    if ([0,2,4].includes(i)) data = change(data, 'phone', 'log/gym/' + date, 1);
  }
  return data;
}
test('daily and scheduled habits produce ten goals and seven perfect days', () => {
  const data = example();
  assert.deepEqual(overallStats(data, sunday), {done:10, eligible:10, best:7, current:7});
  const report = weekReport(data, {start:monday,end:sunday}, sunday, true);
  assert.equal(report.percent, 100);
  assert.equal(report.perfect.filter(Boolean).length,7);
  assert.deepEqual(report.rows.find(r=>r.id==='gym').days,['done','rest','done','rest','done','rest','rest']);
});
test('full rest preserves a streak, missed scheduled day only breaks after it ends', () => {
  let data = change({},'mac','habit/gym/'+monday,gym);
  for(const i of [0,2,4]) data=change(data,'mac','log/gym/'+offset(monday,i),1);
  assert.deepEqual(overallStats(data,sunday),{done:3,eligible:3,best:3,current:3});
  assert.equal(overallStats(data,offset(sunday,1)).current,3);
  assert.equal(overallStats(data,offset(sunday,2)).current,0);
});
test('order syncs without rewriting dated habits, new habits follow the chosen order', () => {
  const base=example();
  const sorted=change(base,'mac','routineOrder',['water','gym']);
  const edited=change(base,'phone','habit/gym/'+sunday,{...gym,weekdays:[0]});
  const data=merge(sorted,edited);
  assert.deepEqual(routine(data,monday).map(h=>h.id),['water','gym']);
  assert.deepEqual(habits(data,offset(monday,1)).map(h=>h.id),['water']);
  assert.deepEqual(habits(data,sunday).map(h=>h.id),['water','gym']);
  const extra=change(data,'mac','habit/aaa/'+sunday,{...water,name:'A'});
  assert.deepEqual(habits(extra,sunday).map(h=>h.id),['water','gym','aaa']);
  for(const invalid of [[],[1,1],[7],['1']]) assert.throws(()=>change(data,'mac','habit/gym/'+sunday,{...gym,weekdays:invalid}));
});

test('icon and color follow dated habits through offline sync, history and resets', () => {
  const base = change({}, 'mac', 'habit/gym/' + monday, {...gym, icon:'fitness'});
  const appearance = {icon:'music', color:'rose'};
  const edited = change(base, 'phone', 'habit/gym/' + offset(monday,1), {...gym, icon:'fitness', appearance});
  const checked = change(base, 'mac', 'log/gym/' + monday, 1);
  const journal = merge(checked, JSON.parse(JSON.stringify(edited)));
  assert.equal(habits(journal,monday)[0].total,1);
  assert.equal(routine(journal,monday)[0].appearance,undefined);
  assert.deepEqual(routine(journal,sunday)[0].appearance,appearance);
  assert.deepEqual(weekReport(journal,{start:monday,end:sunday},sunday).rows[0].appearance,appearance);
  const reset = change(journal,'mac','habit/gym/'+sunday,{...gym,icon:'fitness'});
  assert.equal(routine(reset,sunday)[0].appearance,undefined);
  assert.deepEqual(routine(reset,offset(sunday,-1))[0].appearance,appearance);
});

test('emoji/monogram badges, day periods, space profile and Sunday week start sync cleanly', () => {
  const {historyPeriod, spaceProfile, weekStart} = require('../web/model');
  let d = change({}, 'mac', 'habit/gym/' + monday, {...gym, period: 'morning', appearance: {badge: '🏋️', color: 'coral'}});
  d = change(d, 'phone', 'habit/water/' + monday, {...water, period: 'afternoon', appearance: {badge: 'AB', icon: 'water', color: 'sky'}});
  d = change(d, 'mac', 'space', {name: 'Maicon', mantra: 'Constância vence intensidade', perfectIcon: 'lotus', weekStart: 0});
  const merged = merge(d, JSON.parse(JSON.stringify(d)));
  assert.equal(routine(merged, monday).find(h => h.id === 'gym').period, 'morning');
  assert.equal(routine(merged, monday).find(h => h.id === 'gym').appearance.badge, '🏋️');
  assert.equal(routine(merged, monday).find(h => h.id === 'water').appearance.badge, 'AB');
  assert.deepEqual(spaceProfile(merged), {name: 'Maicon', mantra: 'Constância vence intensidade', perfectIcon: 'lotus', weekStart: 0});
  assert.deepEqual(spaceProfile({}), {name: '', mantra: '', perfectIcon: 'flame', weekStart: 1});

  // Sunday week start: 2026-11-23 is Monday, so Sunday start is 2026-11-22..2026-11-28.
  assert.equal(weekStart(monday, 0), '2026-11-22');
  assert.deepEqual(historyPeriod(monday, 'week', 0), {
    start: '2026-11-22', end: '2026-11-28', previous: '2026-11-15', next: '2026-11-29'
  });

  // Invalid badges, periods and space fields are rejected.
  for (const badBadge of ['', '   ', 'ABC', '<b>', '1234']) {
    assert.throws(() => change({}, 'mac', 'habit/gym/' + monday, {...gym, appearance: {badge: badBadge}}));
  }
  assert.throws(() => change({}, 'mac', 'habit/gym/' + monday, {...gym, period: 'midnight'}));
  assert.throws(() => change({}, 'mac', 'space', {perfectIcon: 'invalid'}));
  assert.throws(() => change({}, 'mac', 'space', {weekStart: 2}));
  assert.throws(() => change({}, 'mac', 'space', {unknown: true}));
});

test('reordering visible habits preserves hidden slots and archived history across sync', () => {
  const {reorderedRoutine, habitHistory} = require('../web/model');
  let base = example();
  base = change(base, 'mac', 'habit/archived/' + monday, {...gym, name:'Alongar'});
  base = change(base, 'mac', 'habit/archived/' + sunday, null);
  base = change(base, 'mac', 'routineOrder', ['gym', 'archived', 'water']);
  const ids = reorderedRoutine(base, ['water', 'gym']);
  assert.deepEqual(ids, ['water', 'archived', 'gym']);
  const synced = merge(base, change(base, 'phone', 'routineOrder', ids));
  const period = {start:monday, end:sunday};
  assert.deepEqual(habitHistory(synced, period, sunday).rows.map(h => h.id), ids);
  assert.deepEqual(weekReport(synced, period, sunday).rows.map(h => h.id), ids);
  assert.deepEqual(routine(synced, sunday).map(h => h.id), ['water','gym']);
  assert.deepEqual(overallStats(synced, sunday), overallStats(base, sunday));
});
