'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const M = require('../web/model.js');
const date = '2026-12-12', last = M.offset(date,-1);
const water={name:'Água',type:'count',unit:'L',goal:3,mode:'dose',doseMl:500};
const ml={...water,unit:'ml',goal:3000};
const gym={name:'Treino',type:'check',unit:'vez',goal:1};
const counter={name:'Inglês',type:'count',unit:'min',goal:30,mode:'count'};
const set=(d,v,when=date)=>M.change(d,'mac','habit/x/'+when,v);
const value=(d,when=date)=>M.routine(d,when)[0]?.total;
const event=(d,id,amount,unit='L',cancelled=false)=>M.change(d,'phone','voice/'+id+'/'+date,{id:'x',amount,unit,cancelled});
test('A01: volume conversion includes tracked events, seen contributions, cancellation and legacy corrections',()=>{
 let d=set({},water,last);
 d=M.change(d,'mac','log/x/'+last,2);
 d=event(event(d,'first',0.5),'second',0.5);
 d=M.applyWidgetTaps(d,'phone',[{key:'voice/third/'+date,day:date,id:'x',unit:'L',amount:.5}]);
 d=set(d,ml);
 assert.equal(value(d),1500);
 assert.equal(value(d,last),2);
 d=M.change(d,'mac','log/x/'+date,{total:1700,unit:'ml',seen:M.contributions(d,'x',date,'ml')});
 d=event(d,'first',.5,'L',true);
 assert.equal(value(d),1200);
 d=M.merge(JSON.parse(JSON.stringify(set(d,water))),d);
 assert.equal(value(d),1.2);
 assert.equal(value(set(M.change(set({},water),'phone','log/x/'+date,1.5),ml)),1500);
});
test('A02: add, subtract and correct concurrent totals across offline sessions',()=>{
 const initial=M.change(set({},counter),'phone','log/x/'+date,12);
 const a=event(initial,'mac',1,'min'),b=event(initial,'galaxy',1,'min');
 assert.equal(value(M.merge(a,b,a)),14);
 assert.equal(value(M.merge(b,a,b)),14);
 const less=event(initial,'subtract',-1,'min');
 assert.equal(value(M.merge(less,b)),12);
 const corrected=M.change(less,'mac','log/x/'+date,{total:20,seen:M.contributions(less,'x',date,'min')});
 assert.equal(value(M.merge(corrected,b,less)),21);
 assert.equal(value(event(set({},counter),'subtract',-1,'min')),0);
});
test('A13: pauses include the selected last day, survive reload, preserve the sequence and return automatically',()=>{
 const start='2026-12-01';
 let d=M.change(set({},gym,start),'mac','log/x/'+start,1);
 d=set(d,{...gym,pausedUntil:'2026-12-08'},'2026-12-02');
 d=M.merge(JSON.parse(JSON.stringify(d)));
 assert.equal(M.habits(d,'2026-12-08').length,0);
 assert.equal(M.habits(d,'2026-12-09').length,1);
 assert.deepEqual(M.overallStats(d,'2026-12-09'),{done:1,eligible:2,current:1,best:1});
 assert.equal(M.weekReport(d,M.historyPeriod('2026-12-07','week'),date).rows[0].days[1],'rest');
 d=set(d,{...gym,archived:true});
 assert.equal(M.habits(d,date).length,0);
 assert.equal(M.archived(d,date)[0].id,'x');
 assert.equal(M.habits(set(d,gym),date).length,1);
});
test('A14: flexible goals count distinct days and never change daily streaks',()=>{
 let d=set({},{...gym,weeklyGoal:3},'2026-12-07');
 for(const n of [7,10,12,12]) d=M.change(d,'phone','log/x/2026-12-'+String(n).padStart(2,'0'),1);
 const report=M.weekReport(d,M.historyPeriod(date,'week'),date,true);
 assert.equal(report.rows[0].weeklyDone,3);
 assert.equal(report.rows[0].weeklyGoal,3);
 assert.equal(report.percent,null);
 assert.equal(M.overallStats(d,date).eligible,0);
 assert.deepEqual(M.goalProgress(M.habits(d,date)),{done:0,total:0});
 assert.equal(M.habits(M.change(d,'mac','log/x/2026-12-10',0),date)[0].weeklyDone,2);
 for (const weeklyGoal of [0,8,1.5,'3']) assert.throws(()=>set(d,{...gym,weeklyGoal}));
});
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {createStore} = require('../desktop/sync.cjs');
test('A03: broken native diary blocks writes, offers last valid backup and preserves original',t=>{
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'monk-recovery-'));
 t.after(()=>fs.rmSync(dir,{recursive:true}));
 const raw='{"truncated":';
 fs.writeFileSync(path.join(dir,'diario.json'),raw);
 fs.mkdirSync(path.join(dir,'backups'));
 fs.writeFileSync(path.join(dir,'backups','2026-12-10.json'),JSON.stringify(set({},gym)));
 fs.writeFileSync(path.join(dir,'backups','2026-12-11.json'),raw);
 const store=createStore(dir);
 assert.ok(store.damaged());
 assert.throws(()=>store.exchange({},''));
 assert.throws(()=>store.restore({}));
 assert.equal(store.original(),raw);
 store.restore(JSON.parse(store.latestBackup()));
 assert.equal(value(createStore(dir).read()),0);
 const quarantined=fs.readdirSync(dir).find(s=>s.startsWith('diario-invalido-'));
 assert.equal(fs.readFileSync(path.join(dir,quarantined),'utf8'),raw);
});
test('A12: local revision checks return no snapshot until a remote mutation or server restart',t=>{
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'monk-sync-'));
 t.after(()=>fs.rmSync(dir,{recursive:true}));
 const store=createStore(dir);
 const a=store.exchange(set({},counter),'');
 assert.equal(store.exchange(null,a.revision).data,null);
 store.update(event(a.data,'offline',1,'min'));
 const b=store.exchange(null,a.revision);
 assert.equal(value(b.data),1);
 assert.notEqual(a.revision,b.revision);
 assert.equal(store.exchange({},b.revision).data,null);
 assert.equal(value(createStore(dir).exchange(null,b.revision).data),1);
});
const R=require('../web/reminders.js');
test('A02 + A15: completion is idempotent, later widget steps may exceed the target and can be removed',()=>{
 let map=M.change(set({},counter),'phone','log/x/'+date,12);
 const complete=R.complete(map,'phone','x',date,'notify');
 assert.equal(value(complete),30);
 assert.equal(R.complete(complete,'phone','x',date,'retry'),complete);
 const taps=[{key:'voice/tap/'+date,id:'x',day:date,unit:'min',amount:1}];
 map=M.applyWidgetTaps(complete,'phone',taps);
 assert.equal(value(M.applyWidgetTaps(map,'phone',taps)),31);
 assert.equal(value(event(complete,'minus',-1,'min')),29);
 const concurrent=event(complete,'another',1,'min');
 assert.equal(value(M.merge(map,concurrent)),32);
 assert.equal(value(M.merge(complete,event(set({},counter),'other',2,'min'))),30);
});
test('A02: concurrent decrements never charge the next increment for a hidden negative balance',()=>{
 const initial=M.change(set({},counter),'mac','log/x/'+date,1);
 const map=M.merge(event(initial,'one',-1,'min'),event(initial,'two',-1,'min'));
 assert.equal(value(map),0);
 assert.equal(value(event(map,'three',1,'min')),1);
});
test('A15: calendar requests are local, respect rest days, completed goals, pauses and time changes',()=>{
 const now=new Date(2026,11,12,9,0);
 const initial=set({},{...gym,weekdays:[6]});
 const jobs=R.calendar(initial,now,()=> '10:00',4);
 assert.equal(jobs[0].day,date);
 assert.equal(jobs[1].day,'2026-12-19');
 assert.equal(R.calendar(initial,now,()=> '08:59')[0].day,'2026-12-19');
 assert.equal(R.calendar(initial,now,()=> '').length,0);
 assert.equal(R.calendar(R.complete(initial,'mac','x',date,'click'),now,()=> '10:00')[0].day,'2026-12-19');
 const paused=set(initial,{...gym,pausedUntil:'2026-12-19'});
 assert.equal(R.calendar(paused,now,()=> '10:00')[0].day,'2026-12-20');
 assert.equal(R.complete(paused,'mac','x',date,'stale'),paused);
 assert.deepEqual(R.calendar(set(initial,{...gym,archived:true}),now,()=> '10:00'),[]);
});
test('A04, A05, A08: chart proportions and equal comparison windows across Sunday and Monday weeks',()=>{
 const vm=require('node:vm');
 const wed='2026-12-09',data=set({},gym,'2026-11-01');
 const context={Retiro:M,today:wed,data};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(require.resolve('../web/monk-week.js'),'utf8'),context);
 for(const n of [null,0,0.01,0.5,1]) assert.equal(context.barHeight(n,74),(n||0)*74);
 for (const start of [0,1]){
   const current=context.comparableWeeks(M.historyPeriod(wed,'week',start),start);
   assert.equal(current.report.eligible,4-start);
   assert.equal(current.previous.eligible,4-start);
   const past=context.comparableWeeks(M.historyPeriod(M.offset(wed,-7),'week',start),start);
   assert.equal(past.report.eligible,7);
   assert.equal(past.previous.eligible,7);
 }
});
test('A07: spoken quantities are cumulative, a binary goal still toggles in full',()=>{
 const V=require('../web/voice-model.js');
 for(const [phrase,n] of [['li quatro páginas',4],['li seis páginas',6],['li quinze páginas',15]]){
  const list=[{...counter,name:'Ler 10 páginas',goal:10,unit:'páginas',id:'read',total:0}];
  const result=V.prepare(V.parseText(phrase,list),list,list);
  assert.equal(result[0].event.amount,n);
  assert.ok(V.spokenReceipt(result,list).includes(n+' páginas'));
  list[0].mode='target';
  const binary=V.prepare(V.parseText(phrase,list),list,list);
  assert.equal(binary[0].event?.amount,n>=10?10:undefined);
 }
});
test('A01 + A02: converted corrections only consume doses seen when the editor opened',()=>{
 const original=event(set({},water),'one',.5);
 const remote=event(original,'two',.5);
 const edited=set(M.change(original,'phone','log/x/'+date,{total:1.1,unit:'L',seen:M.contributions(original,'x',date,'L')}),ml);
 for (const map of [M.merge(edited,remote),M.merge(remote,edited,remote)]) {
   assert.equal(value(map),1600);
   assert.equal(value(set(map,water)),1.6);
 }
 assert.equal(M.convert(1,'km','ml'),null);
});
test('A03: reject malformed backups including dates that roll over, keep old archives reversible',()=>{
 const old=set(set({},gym,last),null);
 assert.equal(M.archived(M.merge(JSON.parse(JSON.stringify(old))),date)[0].name,gym.name);
 assert.throws(()=>M.merge({'habit/x/2026-02-29':{n:1,device:'dev',value:gym}}));
 assert.throws(()=>set(old,{...gym,pausedUntil:'2026-12-32'}));
 assert.throws(()=>set(old,{...gym,archived:1}));
 assert.throws(()=>M.merge({schema:{n:1,device:'dev',value:9}}));
});
test('A13 + A14: pauses, same-day replay, week boundary changes, daily denominators and ordering',()=>{
 let d=set({},{...gym,weeklyGoal:3,appearance:{icon:'fitness',color:'blue'}},'2026-12-01');
 for (const n of ['06','07','10']) d=M.change(d,'mac','log/x/2026-12-'+n,1);
 d=M.change(d,'mac','habit/y/'+date,{...gym,name:'Alongar'});
 d=M.change(d,'mac','routineOrder',['x','y']);
 assert.equal(M.habits(d,date)[0].weeklyDone,2);
 d=M.change(d,'phone','space',{weekStart:0});
 assert.equal(M.habits(d,date)[0].weeklyDone,3);
 assert.deepEqual(M.goalProgress(M.habits(d,date)),{done:0,total:1});
 assert.equal(M.overallStats(d,date).eligible,1);
 d=set(d,{...M.definition(d,'x',date),pausedUntil:M.offset(date,6)});
 assert.deepEqual(M.habits(d,date).map(h=>h.id),['y']);
 const next=M.habits(M.merge(JSON.parse(JSON.stringify(d))),M.offset(date,7));
 assert.deepEqual(next.map(h=>h.id),['x','y']);
 assert.equal(next[0].weeklyDone,0);
 assert.equal(next[0].appearance.color,'blue');
 assert.equal(d.schema.value,2);
});
test('A11: cached lifetime stats stay equivalent to a full recomputation after retroactive changes',()=>{
 let d=set({},gym,'2026-11-28');
 for(let i=0;i<15;i++) {
  M.overallStats(d,date);
  const when=M.offset(date,-i);
  d=M.change(d,'mac','log/x/'+when,1);
  assert.deepEqual(M.overallStats(d,date),M.overallStats(M.merge(d),date));
 }
 assert.equal(M.overallStats(d,date).current,15);
});
test('A12: unchanged cloud revisions avoid a second full merge and upload',async t=>{
 const {open}=require('../web/cloud.js');
 let writes=0,merges=0;
 t.mock.method(global,'fetch',async (_,opts)=>{
   const req=JSON.parse(opts.body);
   if(req.p_ciphertext) writes++;
   return Response.json({revision:writes,saved:!!req.p_ciphertext});
 });
 const c=await open(require('node:crypto').randomBytes(32).toString('base64url'),(...maps)=>{merges++;return M.merge(...maps)});
 const d=set({},counter);
 await c.sync(d);
 const before=merges;
 for(let i=0;i<3;i++)assert.equal(await c.sync(d),d);
 assert.equal(writes,1);
 assert.equal(merges,before);
 assert.ok(c.stats.sent<200);
});
