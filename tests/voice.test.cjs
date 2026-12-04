const {test}=require('node:test');
const assert=require('node:assert/strict');
const {change,merge,habits,contributions}=require('../web/model.js');
const {action,result,request}=require('../web/voice-model.js');
const date='2026-12-03';
const water={id:'agua',name:'Água',goal:3,type:'count',unit:'L'};
const gym={id:'academia',name:'Academia',goal:1,type:'check',unit:'vez'};
const total=map=>habits(map,date)[0].total;
const base=change(change({},'mac','habit/agua/'+date,water),'mac','log/agua/'+date,1);
const event=(map,device,id,amount,cancelled=false)=>change(map,device,'voice/'+id+'/'+date,{id:'agua',unit:'L',amount,cancelled});

test('edições concorrentes, reenvio e desfazer convergem preservando totais antigos',()=>{
  const phone=event(base,'phone','copo',0.5);
  const mac=event(base,'mac','cha',0.25);
  assert.equal(total(merge(phone,mac,phone)),1.75);
  assert.equal(total(merge(mac,event(phone,'phone','copo',0.5,true),phone)),1.25);
  const adjusted=change(base,'mac','log/agua/'+date,1.2);
  assert.equal(total(merge(adjusted,phone)),1.7);
  const seen=contributions(phone,'agua',date,'L');
  const edited=change(phone,'mac','log/agua/'+date,{total:2,seen});
  assert.equal(total(merge(edited,mac)),2.25);
  assert.equal(total(merge(edited,mac,event(phone,'phone','copo',.5,true))),1.75);
});
test('valida os dados do modelo antes de escrever no diário',()=>{
  const add={intent:'add',habitId:'agua',amount:500,unit:'ml'};
  assert.deepEqual(action(add,[water]),{id:'agua',amount:.5,unit:'L'});
  for(const override of [{unit:'kg'},{amount:-1},{amount:'500'},{intent:'complete'},{intent:'ignore'},{habitId:'x'},{intent:'clarify'}]){
    assert.throws(()=>action({...add,...override},[water]));
  }
  assert.deepEqual(action({intent:'complete',habitId:'academia'},[gym]),{id:'academia',amount:1,unit:'vez'});
  assert.throws(()=>result({candidates:[{finishReason:'MAX_TOKENS'}]}));
  const shared=JSON.parse(request('sample',[water]).contents[0].parts[0].text)[0];
  assert.equal(shared.goal,3); assert.equal(shared.doseMl,500); assert.equal(shared.total,undefined);
});

test('uma fala atualiza três hábitos e preserva checks existentes e metas incompletas',()=>{
  const {prepare}=require('../web/voice-model.js');
  const reading={id:'leitura',name:'Ler',type:'count',goal:10,unit:'páginas',total:0};
  const list=[{...water,total:2.5},{...gym,total:0},reading];
  const response={status:'ok',actions:[
    {intent:'add',habitId:'agua',amount:500,unit:'ml'},
    {intent:'complete',habitId:'academia'},
    {intent:'add',habitId:'leitura',amount:12,unit:'páginas'}]};
  const items=prepare(response,list,list);
  assert.deepEqual(items.map(i=>i.event.amount),[0.5,1,10]);
  assert.deepEqual(items.map(i=>!!i.event.floor),[false,true,true]);
  const already=prepare(response,list,[list[0],{...list[1],total:1},reading]);
  assert.equal(already[1].event,undefined);
  const partial=prepare({status:'ok',actions:[{intent:'add',habitId:'leitura',amount:5,unit:'páginas'}]},list,list);
  assert.equal(partial[0].event,undefined);
  const broken={status:'ok',actions:[response.actions[0],{...response.actions[2],unit:'kg'}]};
  assert.throws(()=>prepare(broken,list,list));
});
test('conclusões simultâneas da meta só contam uma vez e aceitam desmarcação',()=>{
  const def={name:'Ler',type:'count',goal:10,unit:'páginas'};
  let map=change({},'mac','habit/leitura/'+date,def);
  map=change(map,'mac','log/leitura/'+date,3);
  const floor={id:'leitura',amount:10,unit:'páginas',floor:true,cancelled:false};
  const a=change(map,'phone','voice/fala1/'+date,floor), b=change(map,'mac','voice/fala2/'+date,floor);
  const both=merge(a,b);assert.equal(total(both),10);
  const reverted=change(both,'mac','voice/fala1/'+date,{...floor,cancelled:true});
  assert.equal(total(reverted),10);
  assert.equal(total(change(reverted,'mac','voice/fala2/'+date,{...floor,cancelled:true})),3);
  const seen=contributions(both,'leitura',date,def.unit);
  assert.equal(total(change(both,'mac','log/leitura/'+date,{total:0,seen})),0);
});
