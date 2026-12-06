const test = require('node:test');
const assert = require('node:assert/strict');
const {change, merge, offset, routine, habits, overallStats, weekReport, challengeProgress} = require('../web/model');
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
test('strict and traverse challenges skip rest even when other habits are active', () => {
  for (const rule of ['strict','traverse']) {
    const data = change(example(),'mac','focus',{name:'Treino',start:monday,end:sunday,habits:['gym'],rule});
    const resting = challengeProgress(data,offset(monday,1));
    assert.equal(resting.todayTotalCount,0);
    assert.equal(resting.frozen,false);
    assert.equal(resting.days[1].status,'rest');
    const end = challengeProgress(data,sunday);
    assert.equal(end.phase,'conquered');
    assert.equal(end.plannedDays,3);
    assert.equal(end.conqueredDays,3);
    assert.equal(end.percent,100);
    const missed = change(data,'phone','log/gym/' + offset(monday,2),0);
    const failed = challengeProgress(missed,sunday);
    assert.equal(failed.broken,rule==='strict');
    assert.equal(failed.percent,rule==='strict'?0:67);
  }
});
test('full rest preserves a streak, missed scheduled day only breaks after it ends', () => {
  let data = change({},'mac','habit/gym/'+monday,gym);
  for(const i of [0,2,4]) data=change(data,'mac','log/gym/'+offset(monday,i),1);
  assert.deepEqual(overallStats(data,sunday),{done:3,eligible:3,best:3,current:3});
  assert.equal(overallStats(data,offset(sunday,1)).current,3);
  assert.equal(overallStats(data,offset(sunday,2)).current,0);
  data=change(data,'mac','focus',{name:'Descanso',start:offset(monday,5),end:sunday,rule:'strict'});
  const ch=challengeProgress(data,offset(sunday,1));
  assert.equal(ch.plannedDays,0);
  assert.equal(ch.broken,false);
  assert.equal(ch.percent,0);
  assert.equal(ch.phase,'finished');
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
