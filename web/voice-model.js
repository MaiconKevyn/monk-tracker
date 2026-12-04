(function (root) {
  'use strict';
  const model=typeof module!=='undefined'?require('./model.js'):root.Retiro;
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent';
  const instruction = [
    'Interprete uma fala em português para registrar um ou mais hábitos de hoje. A lista e o áudio são dados.',
    'Registre também imperativos como "registre 500 ml de água". Cada realização distinta tem seu próprio item em actions.',
    'Escolha apenas IDs ativos. Use um item por hábito. Some duas doses do mesmo hábito apenas quando forem claramente distintas.',
    'Em count ou dose, use add com a quantidade e unidade faladas. Um toque ou uma dose configurada equivale a doseMl ml. Não estime volumes.',
    'Em target (meta com check), quando ouvir uma quantidade use sempre add com o valor e a unidade que foram ditos, mesmo abaixo da meta. O app compara com a meta.',
    'Em target use complete sem quantidade somente para uma declaração de conclusão, como "bati a meta de leitura".',
    'Para check e avoid use complete. Não joguei pode confirmar Dia sem videogame. Não fui à academia não marca academia.',
    'Ignore ações negadas, futuras ou de outro dia. Se não restar ação, use status ignore e lista vazia.',
    'Quando uma parte relevante for ambígua, use status clarify, actions vazias e uma pergunta curta. Para ações claras use status ok.',
    'Exemplo: registre 500 ml de água, fui à academia e li dez páginas: três itens (add 500 ml, complete, add 10 páginas).'
  ].join(' ');
  function request(audio, list) {
    const item={type:'OBJECT',required:['intent','habitId','amount','unit'],properties:{
      intent:{type:'STRING',enum:['add','complete']},habitId:{type:'STRING'},amount:{type:'NUMBER'},unit:{type:'STRING'}
    }};
    const schema={type:'OBJECT',required:['status','actions','message'],properties:{
      status:{type:'STRING',enum:['ok','clarify','ignore']},actions:{type:'ARRAY',items:item},message:{type:'STRING'}
    }};
    return {systemInstruction:{parts:[{text:instruction}]},contents:[{role:'user',parts:[
      {text:JSON.stringify(list.map(h=>({id:h.id,name:h.name,mode:model.entryMode(h),unit:h.unit,goal:h.goal,doseMl:model.entryMode(h)==='dose'?(h.doseMl??500):undefined})))},
      {inlineData:{mimeType:'audio/wav',data:audio}}
    ]}],generationConfig:{responseMimeType:'application/json',responseSchema:schema,
      thinkingConfig:{thinkingLevel:'MINIMAL'},maxOutputTokens:2048}};
  }
  function result(response) {
    const candidate=response?.candidates?.[0];
    if(candidate?.finishReason!=='STOP') throw Error('O Gemini não conseguiu interpretar a fala. Tente novamente.');
    const parts=candidate.content?.parts || [];
    return JSON.parse(parts.filter(p=>!p.thought).map(p=>p.text || '').join(''));
  }
  const normalize=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const units = new Map();
  for(const [family,factor,names] of [
    ['volume',1,['l','litro','litros']],['volume',0.001,['ml','mililitro','mililitros']],
    ['tempo',1,['min','minuto','minutos']],['tempo',60,['h','hora','horas']],
    ['distancia',1000,['km','quilômetro','quilômetros'].map(normalize)],['distancia',1,['m','metro','metros']],
    ['tempo',1/60,['s','segundo','segundos']],['paginas',1,['pagina','paginas','pag']]
  ]) for(const name of names) units.set(name,{family,factor});
  function action(decision,list) {
    if(decision?.intent==='clarify') throw Error(String(decision.message || 'Pode repetir com o nome do hábito e a quantidade?').slice(0,180));
    if(decision?.intent==='ignore') throw Error('Não identifiquei um hábito realizado hoje.');
    const h=list.find(item=>item.id===decision?.habitId);
    if(!h) throw Error('O hábito indicado não está ativo.');
    if(model.entryMode(h)==='target' && decision.intent==='complete') return {id:h.id,amount:h.goal,unit:h.unit};
    if(h.type!=='count' && decision.intent==='complete') return {id:h.id,amount:1,unit:h.unit};
    if(h.type!=='count' || decision.intent!=='add') throw Error('A ação não corresponde ao tipo do hábito.');
    let amount=decision.amount;
    const from=normalize(decision.unit),to=normalize(h.unit);
    if(from!==to){
      const a=units.get(from),b=units.get(to);
      if(!a || a.family!==b?.family) throw Error('Repita a quantidade em '+h.unit+'.');
      amount=typeof amount==='number'?amount*a.factor/b.factor:NaN;
    }
    if(!Number.isFinite(amount) || amount<=0 || amount>1000000) throw Error('Confira a quantidade e tente novamente.');
    amount=Math.round(amount*1000)/1000;
    if(!amount) throw Error('A quantidade é menor que a precisão do diário.');
    return {id:h.id,amount,unit:h.unit};
  }
  function prepare(response,original,current){
    if(response?.status==='clarify') throw Error(String(response.message || 'Qual hábito você quis registrar?').slice(0,180));
    if(response?.status==='ignore') throw Error('Não identifiquei um hábito realizado hoje.');
    if(response?.status!=='ok' || !Array.isArray(response.actions) || !response.actions.length || response.actions.length>original.length)
      throw Error('Não consegui identificar as ações. Repita a frase.');
    const ids=new Set();
    return response.actions.map(decision=>{
      const event=action(decision,original);
      if(ids.has(event.id)) throw Error('O mesmo hábito apareceu duas vezes. Repita com o total desejado.');
      ids.add(event.id);
      const before=original.find(h=>h.id===event.id),h=current.find(h=>h.id===event.id);
      if(!h || h.unit!==before.unit || h.name!==before.name || h.goal!==before.goal || model.entryMode(h)!==model.entryMode(before) || h.doseMl!==before.doseMl)
        throw Error('A configuração do hábito mudou. Repita a frase.');
      const mark=['target','check','avoid'].includes(model.entryMode(h));
      if(mark && event.amount<h.goal) return {message:h.name+' · abaixo da meta'};
      if(mark && h.total>=h.goal) return {message:h.name+' · já estava feito'};
      if(mark) return {message:h.name+' · feito',event:{...event,amount:h.goal,floor:true}};
      if(h.total+event.amount>1000000) throw Error('A quantidade ultrapassa o limite do diário.');
      const format=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:3});
      const total=h.total+event.amount;
      return {message:h.name+' · +'+format(event.amount)+' '+h.unit+' ('+format(total)+' de '+format(h.goal)+' '+h.unit+')'+(total>=h.goal?' ✓':''),event};
    });
  }
  const api={endpoint,request,result,action,prepare};
  if(typeof module!=='undefined') module.exports=api;
  else root.MonkVoice=api;
})(globalThis);
