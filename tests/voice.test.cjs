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

test('parser local em português registra doses, metas, checks e negações',()=>{
  const {parseText,prepare}=require('../web/voice-model.js');
  const list=[
    {id:'agua',name:'Beber água',type:'count',mode:'dose',goal:3,unit:'L',doseMl:500,total:1},
    {id:'academia',name:'Ir à academia',type:'check',goal:1,unit:'vez',total:0},
    {id:'leitura',name:'Ler um livro',type:'count',mode:'target',goal:10,unit:'páginas',total:0},
    {id:'meditar',name:'Meditar',type:'count',mode:'count',goal:10,unit:'min',total:0},
    {id:'jogos',name:'Dia sem videogame',type:'avoid',goal:1,unit:'dia',total:0},
    {id:'ingles',name:'Estudar inglês',type:'count',mode:'count',goal:30,unit:'min',total:0}
  ];
  const multi=parseText('Bebi 500 ml de água, fui à academia e li dez páginas',list);
  assert.equal(multi.status,'ok');
  const items=prepare(multi,list,list);
  assert.deepEqual(items.map(i=>i.habitId),['agua','academia','leitura']);
  assert.deepEqual(items.map(i=>i.event.amount),[0.5,1,10]);

  const checkCount=parseText('Dá check em meditar e estudei meia hora de inglês',list);
  assert.equal(checkCount.status,'ok');
  const countItems=prepare(checkCount,list,list);
  assert.equal(countItems[0].event.amount,10);
  assert.equal(countItems[0].event.floor,true);
  assert.equal(countItems[1].event.amount,30);

  const avoidConfirm=parseText('Não joguei videogame hoje e não fui à academia',list);
  assert.equal(avoidConfirm.status,'ok');
  assert.deepEqual(avoidConfirm.actions.map(a=>a.habitId),['jogos']);
});

test('modelo aceita ícone opcional nos hábitos e rejeita ícone inválido',()=>{
  const ok=change({},'mac','habit/meditar/'+date,{name:'Meditar',type:'check',goal:1,unit:'vez',icon:'meditate'});
  assert.equal(habits(ok,date)[0].icon,'meditate');
  assert.throws(()=>change({},'mac','habit/meditar/'+date,{name:'Meditar',type:'check',goal:1,unit:'vez',icon:'invalid-icon'}));
});

test('a transcrição da dieta marca uma vez e ignora uma negação', () => {
  const {parseText, prepare} = require('../web/voice-model.js');
  const diet = {id:'dieta', name:'Seguir a dieta', type:'check', goal:1, unit:'vez', total:0};
  const decision = parseText('Segui a dieta hoje', [diet]);
  assert.equal(prepare(decision, [diet], [diet])[0].event.id, 'dieta');
  assert.ok(!prepare(decision, [diet], [{...diet, total:1}])[0].event);
  assert.deepEqual(parseText('Não segui a dieta hoje', [diet]).actions, []);
});

test('spoken receipts report committed quantities and checks, and skip unchanged habits', () => {
  const {spokenReceipt} = require('../web/voice-model.js');
  const list = [{id:'agua',name:'Beber água'},{id:'gym',name:'Ir à academia'},{id:'ler',name:'Ler um livro'}];
  const items = [{event:{id:'agua',amount:0.5,unit:'L'}},{event:{id:'gym',floor:true}},{event:{id:'ler',floor:true}},{message:'Já estava feito'}];
  assert.equal(spokenReceipt(items,list),'Anotei 500 mililitros de água. Marquei a academia e a leitura.');
  assert.equal(spokenReceipt([{message:'Já estava feito'}],list),'');
});

test('an ambiguous clause keeps the whole voice command pending', () => {
  const {parseText} = require('../web/voice-model.js');
  const list = [gym, {id:'a',name:'Estudar inglês',type:'check',unit:'vez',goal:1},
    {id:'b',name:'Estudar francês',type:'check',unit:'vez',goal:1}];
  const decision = parseText('Fui à academia e estudar',list);
  assert.equal(decision.status,'clarify');
  assert.deepEqual(decision.actions,[]);
});

test('pearl voice orb is wired in index.html, Android assets, and degrades cleanly to 2D fallback', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const activity = fs.readFileSync(path.join(root, 'android/app/src/main/java/app/retiro/habitos/MainActivity.java'), 'utf8');
  const voiceCss = fs.readFileSync(path.join(root, 'web/voice.css'), 'utf8');

  assert.match(html, /<script defer src="voice-orb\.js"><\/script>/);
  assert.match(html, /<canvas id="voice-orb" class="voice-orb-canvas"/);
  assert.match(activity, /Map\.entry\("voice-orb\.js", "application\/javascript"\)/);
  assert.doesNotMatch(voiceCss, /background-attachment:\s*fixed/);

  const {createVoiceOrb} = require('../web/voice-orb.js');
  let cleared = 0;
  const fake2d = {
    setTransform() {},
    clearRect() { cleared++; },
    createRadialGradient() { return {addColorStop() {}}; },
    beginPath() {}, arc() {}, fill() {}, save() {}, restore() {}, clip() {},
    fillRect() {}, moveTo() {}, lineTo() {}, stroke() {}
  };
  const prevDoc = globalThis.document;
  globalThis.document = {documentElement: {dataset: {theme: 'light', effects: 'off'}}};
  try {
    const orb = createVoiceOrb({
      width: 0, height: 0, isConnected: true,
      getBoundingClientRect: () => ({width: 210, height: 210}),
      getContext: type => type === '2d' ? fake2d : null
    });
    assert.equal(orb.kind, '2d');
    orb.setPhase('recording');
    orb.setLevel(0.6);
    orb.setPhase('replying');
    orb.setPhase('done');
    orb.stop();
    assert.ok(cleared >= 3, '2D fallback should render static frames across phases');
  } finally {
    globalThis.document = prevDoc;
  }
});

const localVoice = require('../web/voice-model.js');
const commands = [
  {...water, total:0, mode:'dose', doseMl:400}, {...gym,total:0},
  {id:'ingles',name:'Estudar inglês',type:'count',mode:'count',unit:'min',goal:30,total:0},
  {id:'jogos',name:'Dia sem videogame',type:'avoid',unit:'dia',goal:1,total:0},
  {id:'leitura',name:'Ler um livro',type:'count',mode:'target',unit:'páginas',goal:10,total:0}
];
function interpret(text, list=commands) {
  const decision=localVoice.parseText(text,list);
  if(decision.status!=='ok')return {};
  const items=localVoice.prepare(decision,list,list);
  return Object.fromEntries(items.filter(item=>item.event).map(item=>[item.habitId,item.event.amount]));
}

test('preserva decimais e numerais compostos antes de separar ações',()=>{
  assert.deepEqual(interpret('Bebi 1,5 L de água, treinei e estudei inglês por vinte e cinco minutos'),
    {agua:1.5,academia:1,ingles:25});
  assert.deepEqual(interpret('0.75 L de água e 1,5 h de inglês'),{agua:.75,ingles:90});
  assert.deepEqual(interpret('Bebi quatrocentos e vinte e cinco ml de água'),{agua:.425});
  assert.deepEqual(interpret('Li vinte e duas páginas e tomei meio copo de água'),{leitura:10,agua:.2});
  assert.deepEqual(interpret('um litro e meio de água e uma hora e meia de inglês'),{agua:1.5,ingles:90});
});
test('distingue intenções, outras datas, negação e abstinência',()=>{
  for(const text of ['Ontem treinei e li um livro','Quero ir à academia','Amanhã vou ler e beber água',
    'Sem academia hoje','Joguei videogame','Não consegui evitar o videogame','Treinei?'])
    assert.deepEqual(interpret(text),{},text);
  assert.deepEqual(interpret('Não joguei e não fui à academia'),{jogos:1});
  assert.deepEqual(interpret('Passei o dia sem videogame'),{jogos:1});
  assert.deepEqual(interpret('Ontem treinei e hoje bebi água'),{agua:.4});
  assert.deepEqual(interpret('Não fui à academia, mas estudei meia hora de inglês'),{ingles:30});
});
test('não deduz água de outra bebida, nem de um verbo isolado',()=>{
  for(const text of ['Bebi um suco','Tomei o remédio','Bebi 200 ml de chá','um copo de leite'])
    assert.deepEqual(interpret(text),{},text);
  assert.deepEqual(interpret('Tomei 500 ml e fui à academia'),{agua:.5,academia:1});
  assert.deepEqual(interpret('Beber café',[{...commands[0],name:'Beber água'}]),{});
  const milk={...commands[0],id:'leite',name:'Beber leite'};
  assert.deepEqual(interpret('bebi 200 ml de leite',[...commands,milk]),{leite:.2});
  assert.equal(localVoice.parseText('500 ml',[...commands,milk]).status,'clarify');
});
test('soma doses distintas explicitamente e recusa duplicações ou valores duvidosos',()=>{
  assert.deepEqual(interpret('1 litro de água e mais 200 ml'),{agua:1.2});
  assert.deepEqual(interpret('dois copos de água e mais uma dose'),{agua:1.2});
  for(const text of ['Bebi 500 ml de água e bebi 500 ml de água','treinei e bebi 1 ou 2 copos de água',
    'bebi 1.500 ml de água','água -250 ml','água 2.1.0 L'])
    assert.equal(localVoice.parseText(text,commands).status,'clarify',text);
});
test('não mistura a quantidade de um hábito com outro que tem nome semelhante',()=>{
  const a={id:'meditar',name:'Meditar',type:'count',goal:5,unit:'min',mode:'count',total:0};
  const b={...a,id:'medir',name:'Medir pulso'};
  assert.deepEqual(interpret('Meditar 10 min',[a,b]),{meditar:10});
  assert.deepEqual(interpret('medicina',[a,b]),{});
});

test('pendências, hipóteses e outros períodos não viram registros de hoje', () => {
  const {parseText} = require('../web/voice-model.js');
  const list = [{...water, mode:'dose', doseMl:500}, gym];
  for (const text of [
    'Faltam 500 ml de água', 'Ainda falta ir à academia', 'Tenho que beber água e ir à academia',
    'Estou pensando em ir à academia', 'Talvez eu beba água', 'Se eu beber água, aviso',
    'Quase fui à academia', 'Será que bebi água', 'Há dois dias fui à academia',
    'Bebi água na semana passada', 'No mês passado fui à academia',
    'Minha intenção é beber água', 'Ainda restam 200 ml de água', 'Há duas semanas fui à academia'
  ]) {
    const result = parseText(text, list);
    assert.equal(result.status, 'ignore', text);
    assert.deepEqual(result.actions, [], text);
  }
});

test('registra apenas a realização nas frases mistas', () => {
  const {parseText, prepare} = require('../web/voice-model.js');
  const list = [{...water, mode:'dose', doseMl:500}, gym];
  for (const text of [
    'Bebi 250 ml de água e falta ir à academia',
    'Ainda tenho que ir à academia mas bebi 250 ml de água',
    'Semana passada fui à academia e hoje bebi 250 ml de água',
    'Quase fui à academia. Bebi 250 ml de água'
  ]) {
    const items = prepare(parseText(text, list), list, list);
    assert.deepEqual(items.map(i=>[i.habitId, i.event.amount]), [['agua', .25]], text);
  }
});

test('o tempo decorrido não substitui a quantidade realizada', () => {
  const {parseText, prepare} = require('../web/voice-model.js');
  const list = [{...water, mode:'dose', doseMl:500},
    {id:'meditar', name:'Meditar', type:'count', mode:'count', unit:'min', goal:20, total:0}];
  for (const [text, amount] of [
    ['Bebi água há dez minutos', .5],
    ['Há dez minutos bebi 250 ml de água', .25],
    ['Há 10 minutos meditei por cinco minutos', 5]
  ]) {
    const [item] = prepare(parseText(text, list), list, list);
    assert.equal(item.event.amount, amount, text);
  }
});

test('cancelamentos e correções deixam a frase disponível sem registrar uma quantidade', () => {
  for (const text of [
    'Cancele o registro de água', 'Desfaça o check da academia', 'Desmarca a academia',
    'Bebi água e apague a academia', 'Remova os 500 ml de água',
    'Estudei inglês 10 minutos, na verdade foram 20 minutos',
    'Bebi 400 ml de água, corrigindo, 250 ml', 'Bebi água, quer dizer, café'
  ]) {
    const decision = localVoice.parseText(text, commands);
    assert.equal(decision.status, 'clarify', text);
    assert.equal(decision.transcript, text);
    assert.deepEqual(decision.actions, []);
    assert.throws(() => localVoice.prepare(decision, commands, commands));
  }
});

test('distingue horários de quantidades e pede a duração de intervalos', () => {
  for (const text of [
    'Às 18h estudei inglês por 20 minutos', 'Às 08:30 estudei inglês por vinte minutos',
    'Estudei inglês 20 minutos à 1h', 'Hoje às 14h30 estudei inglês por 20 min'
  ]) assert.deepEqual(interpret(text), {ingles:20}, text);
  for (const text of ['Estudei inglês das 15h às 16h', 'Entre 10h e 11h estudei inglês'])
    assert.equal(localVoice.parseText(text, commands).status, 'clarify', text);
  assert.deepEqual(interpret('Bebi água às 9h'), {agua:.4});
  assert.deepEqual(interpret('Li as 10 páginas'), {leitura:10});
});

test('distingue a pessoa que realizou o hábito de quem a acompanhou', () => {
  for (const text of [
    'Meu irmão foi à academia', 'Ele foi à academia e bebeu água',
    'Hoje às 8h meu amigo foi à academia', 'Minha filha leu 20 páginas',
    'Meu objetivo é estudar inglês por 30 minutos', 'Esqueci de beber água',
    'A meta é ir à academia', 'Lembre-me de beber 200 ml de água'
  ]) assert.deepEqual(interpret(text), {}, text);
  assert.deepEqual(interpret('Fui à academia com meu irmão'), {academia:1});
  assert.deepEqual(interpret('Eu e meu irmão fomos à academia'), {academia:1});
  assert.deepEqual(interpret('Meu irmão foi à academia e eu bebi 300 ml de água'), {agua:.3});
  assert.deepEqual(interpret('Meta de leitura cumprida'), {leitura:10});
});

test('relatos de outras pessoas não criam registros nem confirmam abstinência', () => {
  for (const text of [
    'Ana foi à academia', 'O Bruno leu dez páginas', 'O João bebeu 400 ml de água',
    'Hoje às 8h Marta estudou inglês', 'Luiz e Clara foram à academia',
    'O Rafael não jogou videogame', 'A Isa fez academia e depois bebeu água',
    'Eu soube que Pedro treinou na academia'
  ]) {
    const result = localVoice.parseText(text, commands);
    assert.equal(result.status, 'ignore', text);
    assert.deepEqual(result.actions, [], text);
    assert.throws(() => localVoice.prepare(result, commands, commands), /ação sua/, text);
  }
});

test('cada oração pode mudar de pessoa sem perder a ação de quem fala', () => {
  for (const [text, expected] of [
    ['Ana foi à academia e eu bebi 250 ml de água', {agua:.25}],
    ['Ana foi à academia, depois estudei inglês por quinze minutos', {ingles:15}],
    ['Estudei inglês por 15 minutos e o Paulo bebeu água', {ingles:15}],
    ['Bebi 250 ml de água e João bebeu um litro de água', {agua:.25}],
    ['Minha prima leu um livro e nós fomos à academia', {academia:1}],
    ['Ana e eu fomos à academia', {academia:1}],
    ['Fui à academia com a Ana e li um livro', {academia:1, leitura:10}],
    ['Foi hoje que fui à academia', {academia:1}],
    ['Meu treino foi na academia', {academia:1}]
  ]) assert.deepEqual(interpret(text), expected, text);
});

test('o período permanece independente da pessoa e volta a hoje explicitamente', () => {
  for (const text of [
    'Na terça-feira passada fui à academia', 'Bebi água no último domingo',
    'Li um livro no sábado anterior', 'Na próxima segunda estudar inglês',
    'Academia daqui a pouco', 'Semana passada Ana treinou e eu li um livro'
  ]) assert.deepEqual(interpret(text), {}, text);
  assert.deepEqual(interpret('Ontem li um livro e hoje Ana treinou e eu bebi água'), {agua:.4});
});

test('planos futuros não se tornam ações quando a transcrição perde o acento de é', () => {
  for (const text of [
    'Ir à academia é minha meta de amanhã', 'Ir a academia e minha meta para amanha',
    'Beber água é a minha meta', 'Tenho a intenção de estudar inglês por 20 min'
  ]) assert.deepEqual(interpret(text), {}, text);
  assert.deepEqual(interpret('Fui à academia e meta de leitura cumprida'), {academia:1, leitura:10});
  assert.deepEqual(interpret('Minha meta de leitura foi cumprida'), {leitura:10});
  assert.deepEqual(interpret('Fui à academia e minha meta de hoje é beber água'), {academia:1});
  assert.deepEqual(interpret('Bebi 200 ml de água e a meta é um litro'), {agua:.2});
});

test('meta de doses sem volume pede esclarecimento antes de aplicar qualquer item', () => {
  for (const text of ['Cumpri a meta de água', 'Treinei e bati a meta de água']) {
    const decision = localVoice.parseText(text, commands);
    assert.equal(decision.status, 'clarify');
    assert.deepEqual(decision.actions, []);
    assert.throws(() => localVoice.prepare(decision, commands, commands), /quantidade/);
  }
  assert.deepEqual(interpret('Bebi um copo de água'), {agua:.4});
  assert.deepEqual(interpret('Bebi 250 ml de água'), {agua:.25});
});

test('relatos no presente e observações não completam hábitos de quem fala', () => {
  for (const text of [
    'O Marcos está na academia', 'Sofia está estudando inglês há 20 minutos',
    'Todo dia a minha mãe bebe um copo de água', 'Vi a Carla na academia',
    'Eu observei o Pedro beber 500 ml de água', 'Meu vizinho trabalha na academia',
    'A vizinha também bebe água', 'A diretora não joga videogame',
    'Ouvi o João falar inglês', 'Tô indo pra academia', 'Ana correu e depois academia'
  ]) {
    const result = localVoice.parseText(text, commands);
    assert.equal(result.status, 'ignore', text);
    assert.deepEqual(result.actions, [], text);
    assert.throws(() => localVoice.prepare(result, commands, commands), /ação sua/, text);
  }
});

const countedPages = commands.map(h => h.id === 'leitura' ? {...h, mode:'count'} : h);

test('a mudança de pessoa não soma uma quantidade nem apaga uma ação pessoal', () => {
  for (const [text, expected] of [
    ['A Lu está na academia mas eu bebi 250 ml de água', {agua:.25}],
    ['Bebi 100 ml de água e a Joana mais 400 ml de água', {agua:.1}],
    ['O guia lê um livro e eu já estudei inglês por 12 minutos', {ingles:12}],
    ['Li 8 páginas e minha amiga está na academia', {leitura:8}],
    ['A Bia bebe água e eu não joguei videogame', {jogos:1}],
    ['Eu e a Julia estamos na academia', {academia:1}],
    ['A gente bebeu 200 ml de água', {agua:.2}],
    ['Fui à academia com meu irmão e li oito páginas', {academia:1,leitura:8}]
  ]) assert.deepEqual(interpret(text, countedPages), expected, text);
});

test('a regra de autoria preserva pedidos e atalhos sem verbo', () => {
  for (const [text, expected] of [
    ['Por favor registra 350 ml de água', {agua:.35}],
    ['Dá check na academia', {academia:1}],
    ['Água 450ml', {agua:.45}],
    ['Um litro e meio de água', {agua:1.5}],
    ['Mais um copo', {agua:.4}],
    ['Inglês por meia hora', {ingles:30}],
    ['Minha leitura de hoje foi de oito páginas', {leitura:8}],
    ['Agora de manhã bebi um copo de água', {agua:.4}]
  ]) assert.deepEqual(interpret(text, countedPages), expected, text);
});

test('ouvir ou assistir pode ser a própria ação de um hábito personalizado', () => {
  const list = [
    {id:'musica', name:'Ouvir música', type:'check', unit:'vez', goal:1, total:0},
    {id:'filme', name:'Assistir filme', type:'check', unit:'vez', goal:1, total:0}
  ];
  assert.deepEqual(interpret('Ouvi música', list), {musica:1});
  assert.deepEqual(interpret('Assisti a um filme com a Ana', list), {filme:1});
  assert.deepEqual(interpret('Minha irmã ouviu música', list), {});
  assert.deepEqual(interpret('Vi a Ana assistir um filme', list), {});
});

test('a leitura abaixo da meta preserva a quantidade e respeita o modo de registro', () => {
  const text = 'Minha leitura de hoje foi de oito páginas';
  const result = localVoice.parseText(text, commands);
  assert.equal(result.actions[0].amount, 8);
  const [item] = localVoice.prepare(result, commands, commands);
  assert.match(item.message, /abaixo da meta/);
  assert.equal(item.event, undefined);
  assert.deepEqual(interpret(text, countedPages), {leitura:8});
});

test('o objeto de uma compra ou de uma orientação não confirma o hábito', () => {
  for (const text of [
    'Eu comprei uma garrafa de água de 500 ml', 'Tomei nota de que ela bebeu água',
    'Eu passei na frente da academia', 'Liguei para a academia', 'Recomendei ao Paulo fazer academia'
  ]) assert.deepEqual(interpret(text), {}, text);
  assert.deepEqual(interpret('Eu fui à academia e pedi para a Ana beber água'), {academia:1});
  const errands = [{id:'feira', name:'Comprar frutas', type:'check', unit:'vez', goal:1, total:0}];
  assert.deepEqual(interpret('Comprei frutas', errands), {feira:1});
});

test('a posição de uma expressão de cortesia não muda a autoria', () => {
  for (const text of ['Academia ok', 'Assinala a academia pra mim', 'Pra hoje marca academia'])
    assert.deepEqual(interpret(text), {academia:1}, text);
  assert.deepEqual(interpret('Registra pra mim 200 ml de água'), {agua:.2});
  assert.deepEqual(interpret('Registra pra mim que o Marcos foi à academia'), {});
});
