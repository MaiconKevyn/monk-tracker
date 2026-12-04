'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = v => v.toLocaleString('pt-BR',{maximumFractionDigits:3});
const fmt = (d,options) => new Date(d+'T12:00:00').toLocaleDateString('pt-BR',options);
const {merge,change,day,offset,habits,streak} = Retiro;
const presets = [
  ['leitura','Ler um livro','count',10,'páginas','book'],
  ['agua','Beber água','count',3,'L','water'],
  ['academia','Ir à academia','check',1,'vez','leaf'],
  ['caminhada','Caminhar','count',30,'min','sun'],
  ['jogos','Dia sem videogame','avoid',1,'dia','pause'],
  ['ingles','Estudar inglês','count',30,'min','book'],
  ['meditar','Meditar','count',10,'min','leaf'],
  ['escrever','Escrever no diário','check',1,'vez','journal']
];
const nav = [['diary','Diário','journal'],['habits','Hábitos','habits'],['history','Histórico','calendar'],['sync','Sincronizar','sync']];
const newId = () => crypto.randomUUID();
const device = localStorage.retiroDevice || (localStorage.retiroDevice = newId());
let data = merge(JSON.parse(localStorage.retiroData || '{}'));
let pair = JSON.parse(localStorage.retiroPair || 'null');
let today = day(), selected = today, tab = 'diary', timer, syncJob, androidCallback;
let historyMode = localStorage.getItem('monk.historyMode') === 'week' ? 'week' : 'month';
let historyDate = today;
let syncStatus = '', pairingInfo;
const dialog = $('#dialog');
const isMac = Boolean(window.MacRetiro);
document.documentElement.dataset.platform = isMac ? 'mac' : window.AndroidRetiro ? 'android' : 'web';
let modalOrigin;
function toast(message) {
  $('#notice').textContent = message;
  clearTimeout(timer); timer = setTimeout(()=>$('#notice').textContent='',3300);
}
function store(next) {
  localStorage.setItem('retiroData',JSON.stringify(next));
  data = next;
  updateWaterWidget();
}
function updateWaterWidget(accepted=[]) {
  if(!window.AndroidRetiro?.waterSnapshot) return;
  const date=day();
  const doses=habits(data,date).filter(h=>Retiro.entryMode(h)==='dose');
  const h=doses.find(h=>h.id==='agua') || doses[0];
  const snapshot=h?{id:h.id,unit:h.unit,name:h.name,date,total:h.total,goal:h.goal,
    doseMl:h.doseMl??500,amount:Retiro.doseAmount(h)}:{};
  AndroidRetiro.waterSnapshot(JSON.stringify(snapshot),JSON.stringify(accepted));
}
function importWaterTaps(refreshSnapshot){
  if(!window.AndroidRetiro?.waterTaps) return;
  const taps=JSON.parse(AndroidRetiro.waterTaps());
  if (!taps.length && !refreshSnapshot) return;
  let next=data;
  for(const {key,id,amount,unit} of taps){
    if(!next[key]) next=change(next,device,key,{id,unit,amount,cancelled:false});
  }
  if(next!==data){
    localStorage.setItem('retiroData',JSON.stringify(next));
    data=next;render();
  }
  updateWaterWidget(taps.map(t=>t.key));
}
function write(key,value) {
  const [kind,id,date] = key.split('/');
  const habitId = kind === 'voice' ? value.id : id;
  const habit = ['log','voice'].includes(kind) ? habits(data,date).find(h => h.id === habitId) : null;
  let storedValue=value;
  if(habit && kind === 'log'){
    const seen=editingSeen ?? Retiro.contributions(data,id,date,habit.unit);
    storedValue=Object.keys(seen).length ? {total:value,seen} : value;
    editingSeen=undefined;
  }
  store(change(data,device,key,storedValue)); render(); void sync();
  if (habit && habit.total < habit.goal && habits(data,date).find(h=>h.id===habitId)?.total >= habit.goal) {
    const target = $('#voice-dialog').open ? $('#voice-status') : $('[data-habit="'+habitId+'"] .symbol');
    MonkFeedback.complete(target);
    if (kind === 'log') toast('Meta atingida · ' + habit.name);
  }
}
function detail(h) {
  if (h.type === 'avoid') return 'Evitar durante o dia';
  return h.type === 'check' ? 'Uma vez ao dia' : number(h.goal)+' '+esc(h.unit)+' por dia';
}
function symbol(h) {
  return presets.find(p=>p[0]===h.id)?.[5] || (h.type==='avoid'?'pause':'leaf');
}
function btn(action,label,css='secondary',glyph='',accessibleName='') {
  return '<button type="button" class="'+css+'" data-act="'+esc(action)+'"'+(accessibleName?' aria-label="'+esc(accessibleName)+'"':'')+'>'+ (glyph?icon(glyph):'')+label+'</button>';
}
function iconBtn(action,label,glyph,css='iconbtn') {
  return '<button type="button" class="'+css+'" data-act="'+esc(action)+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon(glyph)+'</button>';
}
function header(title,action='') {
  return '<div class="top"><h1 tabindex="-1">'+title+'</h1>'+action+'</div>';
}
function habitRows(list,manage) {
  return '<div class="list">'+list.map(h=>{
    const checked = h.total >= h.goal;
    const mode=Retiro.entryMode(h);
    let info = manage || mode==='target' ? detail(h) : h.type==='count' ? number(h.total)+' / '+number(h.goal)+' '+esc(h.unit) : detail(h);
    if(!manage && mode==='dose'){
      const label='Corrigir o total de '+h.name;
      info=btn('log:'+h.id,info,'water-total','',label);
    }
    let action;
    if (manage) action = iconBtn('edit:'+h.id,'Editar '+h.name,'pen');
    else if(mode==='dose') action=btn('dose:'+h.id,'+'+number(h.doseMl??500)+' ml',checked?'secondary done':'secondary',checked?'check':'','Adicionar '+number(h.doseMl??500)+' ml a '+h.name);
    else if (mode==='count') action = btn('log:'+h.id,checked?'Registrado':'Registrar',checked?'secondary done':'secondary',checked?'check':'plus','Registrar total de '+h.name);
    else action = '<button class="secondary '+(checked?'done':'')+'" data-act="toggle:'+h.id+'" aria-label="Marcar '+esc(h.name)+'" aria-pressed="'+checked+'">'+icon(checked?'check':'plus')+(checked?'Feito':'Marcar')+'</button>';
    return '<div class="row" data-habit="'+h.id+'"><div class="symbol '+(h.type==='avoid'?'warm':'')+'">'+icon(symbol(h))+'</div><div class="detail"><strong>'+esc(h.name)+'</strong><small>'+info+'</small>'+
      (!manage && (mode==='count' || mode==='dose')?'<progress class="progressLine" aria-label="Progresso" max="'+h.goal+'" value="'+Math.min(h.total,h.goal)+'"></progress>':'')+'</div>'+action+'</div>';
  }).join('')+'</div>';
}
function suggestions() {
  const existing = new Set(habits(data,today).map(h=>h.id));
  const remaining = presets.filter(p=>!existing.has(p[0]));
  if (!remaining.length) return '';
  return '<div class="section-head"><h2>Explorar hábitos</h2></div><div class="library">'+remaining.map(([id,name,type,goal,unit,glyph])=>
    '<button class="suggestion" data-act="preset:'+id+'">'+icon(glyph)+'<span><strong>'+esc(name)+'</strong><small>'+detail({type,goal,unit})+'</small></span>'+icon('plus')+'</button>'
  ).join('')+'</div>';
}
function week() {
  const monday = Retiro.weekStart(selected);
  const buttons = Array.from({length:7},(_,i)=>{
    const d=offset(monday,i);
    return '<button class="day" aria-pressed="'+(d===selected)+'" data-act="day:'+d+'" '+(d>today?'disabled':'')+' aria-label="'+fmt(d,{dateStyle:'full'})+'"><small>'+fmt(d,{weekday:'short'}).replace('.','')+'</small><b>'+Number(d.slice(-2))+'</b></button>';
  }).join('');
  return '<div class="week"><div class="week-tools"><strong>'+fmt(monday,{day:'numeric',month:'short'})+' – '+fmt(offset(monday,6),{day:'numeric',month:'short'})+'</strong>'+iconBtn('week:-7','Semana anterior','left')+
    (offset(monday,7)>today?'<button class="iconbtn" disabled aria-label="Próxima semana">'+icon('right')+'</button>':iconBtn('week:7','Próxima semana','right'))+'</div><div class="days">'+buttons+'</div></div>';
}
function hero(list) {
  const f=data.focus?.value, completed=list.filter(h=>h.total>=h.goal).length;
  const progress=list.length ? Math.round(100*completed/list.length) : 0;
  const short = d=>fmt(d,{day:'numeric',month:'short'});
  const phase = !f?'Período de foco':selected<f.start?'Próximo ciclo':selected>f.end?'Ciclo concluído':'Ciclo em andamento';
  const diff = (a,b)=>Math.round((Date.parse(b+'T12:00Z')-Date.parse(a+'T12:00Z'))/86400000);
  const dates = f ? ((selected>=f.start && selected<=f.end)?'Dia '+(diff(f.start,selected)+1)+' de '+(diff(f.start,f.end)+1)+' · ':'')+short(f.start)+' a '+short(f.end) : 'Escolha uma intenção e por quantos dias quer mantê-la.';
  return `<section class="hero">
    <div class="cycle">
      <p class="eyebrow">${esc(phase)}</p>
      <h2>${esc(f?.name || 'Modo monge')}</h2>
      <p class="cycle-dates">${esc(dates)}</p>
      ${btn('focus', f ? 'Editar ciclo' : 'Definir meu ciclo', 'cycle-button', 'pen')}
    </div>
    <div class="scene" aria-hidden="true"></div>
    <div class="metric"><label for="daily-progress">Progresso do dia</label>
      <progress id="daily-progress" max="100" value="${progress}"></progress><b>${progress}%</b>
    </div>
  </section>`;
}
function diary() {
  const list=habits(data,selected);
  const run=streak(data,selected);
  const finished=list.length && list.every(h=>h.total>=h.goal);
  const achievement=run?'<p class="streak">'+icon('sun')+(finished?'Rotina concluída · ':'')+run+(run===1?' dia de sequência':' dias de sequência')+'</p>':'';
  return header('Diário de foco','<label class="date-control">'+icon('calendar')+'<span>'+fmt(selected,{day:'2-digit',month:'2-digit',year:'numeric'})+'</span><input type="date" id="history-date" aria-label="Data do diário" max="'+today+'" value="'+selected+'"></label>')+
    '<div class="diary-layout'+(!list.length && selected===today?' first-use':'')+'"><section class="diary-cycle" aria-label="Ciclo e calendário">'+hero(list)+week()+achievement+'</section>'+
    '<section class="diary-routine"><div class="section-head"><div><p class="eyebrow">'+fmt(selected,{weekday:'long',day:'numeric',month:'long'})+'</p><h2>Hábitos do dia</h2></div><small>'+list.filter(h=>h.total>=h.goal).length+' de '+list.length+' feitos</small></div>'+
    (list.length && selected===today ? btn('voice','Registrar por voz','secondary voice-action','mic') : '')+
    (list.length?habitRows(list,false):'<p class="empty">'+(selected===today?'Escolha um hábito abaixo ou crie sua própria meta.':'Nenhum hábito programado para esta data.')+'</p>')+
    (selected===today?'<div class="routine-actions">'+btn('new','Criar hábito',list.length?'text-button':'primary','plus')+'</div>':'')+
    (!list.length && selected===today?suggestions():'')+'</section></div>';
}
function manage() {
  const list=habits(data,today);
  return header('Meus hábitos',btn('new','Criar hábito','primary','plus'))+
    '<div class="manage-layout"><section><div class="section-head"><h2>Minha rotina</h2><small>'+list.length+' ativos</small></div>'+
    (list.length?habitRows(list,true):'<p class="empty">Adicione uma sugestão abaixo ou crie seu próprio hábito.</p>')+'</section><section>'+suggestions()+'</section></div>';
}
const historyLabels = {
  done:'Meta atingida', empty:'Sem registro', partial:'Meta parcial',
  inactive:'Hábito inativo', future:'Dia futuro'
};
function historyScreen() {
  const period = Retiro.historyPeriod(historyDate, historyMode);
  const {dates, rows} = Retiro.habitHistory(data, period, today);
  const shortDate = d => fmt(d,{day:'numeric',month:'short'}).replace(' de ',' ').replace('.','');
  const monthTitle = fmt(period.start,{month:'long',year:'numeric'});
  const title = historyMode === 'month' ? monthTitle[0].toUpperCase() + monthTitle.slice(1)
    : shortDate(period.start) + ' – ' + shortDate(period.end) + ' · ' + period.end.slice(0,4);
  const switcher = [['week','Semana'],['month','Mês']].map(([mode,label]) =>
    `<button data-act="historyMode:${mode}" aria-pressed="${mode === historyMode}">${label}</button>`).join('');
  const states = new Set(['done','empty']);
  const cards = rows.map(row => {
    const cells = row.days.map((state,i) => {
      states.add(state);
      const label = shortDate(dates[i]) + ' · ' + historyLabels[state];
      return `<span class="history-cell ${state}" role="img" aria-label="${label}" title="${label}"></span>`;
    }).join('');
    return `<article class="history-card"><div class="history-card-head">
      ${icon(symbol(row))}<h2>${esc(row.name)}</h2>
      <strong aria-label="${row.done} de ${row.eligible} dias ativos com meta atingida"
        title="Dias com meta atingida / dias ativos até hoje">${row.done}/${row.eligible}</strong></div>
      <div class="history-strip">${cells}</div>
      <div class="history-dates"><span>${shortDate(period.start)}</span><span>${shortDate(period.end)}</span></div></article>`;
  }).join('');
  const legend = Object.entries(historyLabels).filter(([state]) => states.has(state)).map(([state,label]) =>
    `<span><i class="history-cell ${state}" aria-hidden="true"></i>${label}</span>`).join('');
  return header('Histórico') + `<section class="history-view" aria-label="Histórico de hábitos">
    <div class="history-tools"><div class="history-mode" role="group" aria-label="Período">${switcher}</div>
    <div class="history-period">${iconBtn('historyStep:previous','Período anterior','left')}
      <strong aria-live="polite">${title}</strong>
      <button class="iconbtn" data-act="historyStep:next" aria-label="Próximo período" ${period.next > today ? 'disabled' : ''}>${icon('right')}</button></div></div>
    ${cards ? `<div class="history-cards">${cards}</div><div class="history-legend">${legend}</div>`
      : '<p class="empty">Nenhum hábito ativo neste período.</p>'}</section>`;
}
function connection() {
  const state='<p id="sync-state" class="status" role="status">'+esc(syncStatus)+'</p>';
  if (isMac) {
    const info=pairingInfo;
    const ips=(info?.addresses||[]).filter(ip=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));
    return header('Sincronizar')+`<section class="config"><h2>Conectar seu Galaxy</h2>
      <p>Conecte os aparelhos ao mesmo Wi-Fi. No Galaxy, abra Sincronizar e informe os dados deste Mac.</p>
      <dl class="pair-values"><dt>Endereço do Mac</dt><dd><code>${esc(info ? ips.join(' ou ') || 'Conecte o Mac ao Wi-Fi' : 'Buscando endereço…')}</code></dd>
      <dt>Código de pareamento</dt><dd><code>${esc(info?.secret || 'Aguardando código…')}</code></dd></dl>
      <p class="sub">Mantenha o Monk aberto no Mac durante a sincronização.</p>
      ${info?.error ? '<p class="status" role="alert">'+esc(info.error)+'</p>' : ''}${state}</section>`;
  }
  return header('Sincronizar')+'<section class="config"><h2>Conectar ao Mac</h2><p>Na mesma rede Wi-Fi, abra Sincronizar no Mac e insira os dados abaixo.</p><form id="pair-form"><label>Endereço do Mac<input name="host" placeholder="192.168.1.10" autocomplete="off" spellcheck="false" maxlength="15" required value="'+esc(pair?.host||'')+'"></label><label>Código de pareamento<input name="code" type="password" autocomplete="off" required maxlength="32" value="'+esc(pair?.code||'')+'"></label><div class="pair-actions"><button class="primary">Sincronizar agora</button></div></form>'+state+'</section>';
}
function actionElement(action) {
  return action ? document.querySelector('[data-act="'+CSS.escape(action)+'"]') : null;
}
function render() {
  const focused = document.activeElement;
  const restore = $('#main').contains(focused) ? focused.dataset.act : null;
  const wasHeading=focused.matches('h1');
  if (!$('nav').childElementCount) {
    $('nav').innerHTML=nav.map(([id,name,glyph],i)=>
      `<button data-act="nav:${id}" title="${name}${isMac?' · ⌘'+(i+1):''}">${icon(glyph)}<span>${name}</span></button>`
    ).join('');
  }
  for (const item of $('nav').children) {
    if (item.dataset.act === 'nav:'+tab) item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  }
  $('#main').innerHTML=tab==='diary'?diary():tab==='habits'?manage():tab==='history'?historyScreen():connection();
  if (restore) {
    const replacement=actionElement(restore);
    (replacement && !replacement.disabled ? replacement : $('nav [aria-current]')).focus({preventScroll:true});
  }
  if (wasHeading) $('#main h1').focus({preventScroll:true});
  if (focused.id==='history-date') $('#history-date')?.focus({preventScroll:true});
}
function fieldError(input, message) {
  input.setCustomValidity(message);
  input.reportValidity();
  input.focus();
}
dialog.addEventListener('input',e=>{
  for (const field of e.target.form?.elements || []) field.setCustomValidity?.('');
});
function modal(title,form,body) {
  if (!dialog.open) modalOrigin = document.activeElement.dataset.act;
  $('#panel').innerHTML='<div class="modal-head"><h2 id="modal-title">'+esc(title)+'</h2>'+iconBtn('close','Fechar','close')+'</div><form id="'+form+'">'+body+'</form>';
  if (!dialog.open) dialog.showModal();
  if (form==='archive-form') dialog.querySelector('form [data-act="close"]').focus();
}
dialog.addEventListener('close',()=>{
  const target=actionElement(modalOrigin) || $('nav [aria-current]');
  target?.focus({preventScroll:true});
});
const save = '<button class="primary" type="submit">Salvar</button>';
let editingId, editingSeen;
function edit(h) {
  editingId=h?.id || newId();
  const types=[['target','Marcar a meta como feita'],['dose','Somar uma dose de água'],['count','Informar quantidade'],['check','Fazer uma vez ao dia'],['avoid','Evitar durante o dia']];
  modal(h?'Editar hábito':'Criar hábito','habit-form','<label>Nome<input autofocus required maxlength="80" name="name" value="'+esc(h?.name||'')+'" placeholder="Ex. Caminhar no parque"></label><label>Como registrar<select name="type">'+types.map(([v,label])=>'<option value="'+v+'" '+(v===(h?Retiro.entryMode(h):'target')?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label data-count>Meta diária<input type="number" min="0.001" max="1000000" step="0.001" name="goal" required value="'+(h?.goal||1)+'"></label><label data-count>Unidade<input maxlength="24" name="unit" required value="'+esc(h?.unit||'')+'" placeholder="páginas, L, min…"></label><label data-dose>Volume por toque (ml)<input type="number" name="doseMl" min="1" max="1000000" step="1" required value="'+(h?.doseMl??500)+'"></label>'+save+(h?btn('archive:'+h.id,'Arquivar hábito','text-button'):''));
  typeFields();
}
function typeFields(){
  const form=$('#habit-form'); if (!form) return;
  const dose=form.elements.type.value==='dose';
  const show=['count','target','dose'].includes(form.elements.type.value);
  const doseLabel=form.querySelector('[data-dose]');
  doseLabel.hidden=!dose; doseLabel.style.display=dose?'':'none';form.elements.doseMl.disabled=!dose;
  if(dose && !form.elements.unit.value) form.elements.unit.value='L';
  form.querySelectorAll('[data-count]').forEach(label=>{label.style.display=show?'':'none'; label.querySelector('input').disabled=!show;});
}
function focusModal(){
  const f=data.focus?.value;
  modal('Período de foco','focus-form','<label>Intenção do ciclo<input name="name" maxlength="80" required autofocus value="'+esc(f?.name||'Modo monge')+'"></label><label>Primeiro dia<input type="date" name="start" required value="'+(f?.start||today)+'"></label><label>Último dia<input type="date" name="end" required value="'+(f?.end||offset(today,29))+'"></label>'+save);
}
async function navigate(id) {
  const changed=tab!==id;
  tab=id; render(); window.scrollTo(0,0);
  if (changed) {
    const title=$('#main h1');
    title.tabIndex=-1; title.focus({preventScroll:true});
    MonkFeedback.enter($('#main'));
  }
  if (id==='sync' && window.MacRetiro) {
    try { pairingInfo=await MacRetiro.pairing(); }
    catch { pairingInfo={error:'Não foi possível obter os dados. Abra Sincronizar novamente.'}; }
    if (tab==='sync') render();
  }
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-act]'); if(!button) return;
  const [action,id]=button.dataset.act.split(':');
  const current=['log','toggle','dose'].includes(action) ? habits(data,selected).find(h=>h.id===id) : null;
  if(action==='historyMode' || action==='historyStep') {
    if (action==='historyMode') {
      historyMode=id;
      localStorage.setItem('monk.historyMode',id);
    } else {
      const period=Retiro.historyPeriod(historyDate,historyMode);
      historyDate=period[id];
      if (today >= historyDate && today <= Retiro.historyPeriod(historyDate,historyMode).end) historyDate=today;
    }
    render();
    const replacement = document.querySelector('[data-act="'+button.dataset.act+'"]');
    (replacement.disabled ? document.querySelector('[data-act="historyStep:previous"]') : replacement).focus({preventScroll:true});
    return;
  }
  if(action==='voice') void openVoice();
  if(action==='nav') void navigate(id);
  if(action==='day'||action==='week') {selected=action==='day'?id:offset(selected,Number(id)); if(selected>today) selected=today; render();}
  if(action==='new') edit();
  if(action==='edit') edit(habits(data,today).find(h=>h.id===id));
  if(action==='close') dialog.close();
  if(action==='focus') focusModal();
  if(action==='preset') {
    const [,name,type,goal,unit]=presets.find(p=>p[0]===id);
    write('habit/'+id+'/'+today,{name,type,goal,unit}); toast('Hábito adicionado à rotina');
  }
  if(action==='toggle') editingSeen=undefined;
  if(action==='toggle' && current) write('log/'+id+'/'+selected,current.total>=current.goal?0:current.goal);
  if(action==='dose' && current && Retiro.entryMode(current)==='dose'){
    const amount=Retiro.doseAmount(current);
    if(amount+current.total>1000000){toast('Limite diário atingido.');return;}
    write('voice/'+newId()+'/'+selected,{id,unit:current.unit,amount,cancelled:false});
    toast(current.name+' · '+number(current.total+amount)+' de '+number(current.goal)+' '+current.unit+(current.total+amount>=current.goal?' · Meta atingida':''));
  }
  if(action==='log' && current) {
    editingId=id; editingSeen=Retiro.contributions(data,id,selected,current.unit);
    modal(current.name,'log-form','<label>Total do dia em '+esc(current.unit)+'<input type="number" name="total" min="0" max="1000000" step="0.001" autofocus required value="'+current.total+'"></label><p class="sub">Meta de '+number(current.goal)+' '+esc(current.unit)+' em '+fmt(selected,{day:'numeric',month:'long'})+'.</p>'+save);
    $('#log-form input').select();
  }
  if(action==='archive') {
    modal('Arquivar hábito?','archive-form','<p>O hábito sairá da rotina de hoje em diante. Os registros de dias anteriores continuam no diário.</p><button class="primary">Arquivar</button>'+btn('close','Cancelar'));
  }
});
document.addEventListener('change',e=>{
  if(e.target.id==='history-date' && e.target.value && e.target.value<=today){selected=e.target.value;render();}
  if (e.target.name==='type') typeFields();
});
document.addEventListener('submit',async e=>{
  e.preventDefault();
  const f=e.target, v=Object.fromEntries(new FormData(f));
  if (f.id==='pair-form') {
    const candidate={host:v.host.trim(),code:v.code.toLowerCase().replace(/[-\s]/g,'')};
    if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(candidate.host) || candidate.host.split('.').some(x=>Number(x)>255)){
      status('Informe um endereço IPv4 válido.'); f.elements.host.focus(); return;
    }
    if(!/^[0-9a-f]{24}$/.test(candidate.code)){
      status('Informe os 24 caracteres do código exibido no Mac.'); f.elements.code.focus(); return;
    }
    const submit=f.querySelector('button');
    if (submit.disabled) return;
    submit.disabled=true;submit.textContent='Sincronizando…';f.setAttribute('aria-busy','true');
    if(syncJob) await syncJob;
    status('Conectando ao Mac…');
    if(await sync(candidate)){pair=candidate;localStorage.retiroPair=JSON.stringify(pair);toast('Galaxy e Mac sincronizados');}
    submit.disabled=false;submit.textContent='Sincronizar agora';f.removeAttribute('aria-busy');
    return;
  }
  if (v.name!==undefined && !v.name.trim()) {fieldError(f.elements.name,'Escreva um nome.');return;}
  if(f.id==='focus-form' && v.end<v.start){fieldError(f.elements.end,'Escolha um fim igual ou posterior ao início.');return;}
  if(f.id==='habit-form') {
    const measured=['target','count','dose'].includes(v.type);
    if(measured && !v.unit.trim()){fieldError(f.elements.unit,'Informe a unidade da meta.');return;}
    if(v.type==='dose' && !Retiro.volumeScale(v.unit)){fieldError(f.elements.unit,'Para água, use L ou ml como unidade da meta.');return;}
    const habit={name:v.name.trim(),type:measured?'count':v.type,goal:measured?Number(v.goal):1,unit:measured?v.unit.trim():v.type==='avoid'?'dia':'vez'};
    if(measured) habit.mode=v.type;
    if(v.type==='dose') habit.doseMl=Number(v.doseMl);
    write('habit/'+editingId+'/'+today,habit);
  }
  if(f.id==='log-form') write('log/'+editingId+'/'+selected,Number(v.total));
  if(f.id==='focus-form') write('focus',{name:v.name.trim(),start:v.start,end:v.end});
  if(f.id==='archive-form') write('habit/'+editingId+'/'+today,null);
  dialog.close();
});
window.dismissRetiro=()=>{
  if($('#voice-dialog').open){$('#voice-dialog').close();return true;}
  if ($('#appearance').open) { $('#appearance').close(); return true; }
  if(dialog.open){dialog.close();return true;}
  if(tab!=='diary'){void navigate('diary');return true;}
  return false;
};
window.finishAndroidSync=value=>{if(androidCallback) androidCallback(value);};
function runAndroid(candidate) {
  return new Promise((resolve,reject)=>{
    androidCallback=value=>{
      androidCallback=null;
      try { if(!value) throw Error(); resolve(JSON.parse(value)); } catch(e){reject(e);}
    };
    AndroidRetiro.sync(candidate.host,candidate.code,JSON.stringify(data));
  });
}
function status(s) {
  syncStatus=s;
  const el=$('#sync-state'); if(el && el.textContent!==s) el.textContent=s;
}
function sync(candidate=pair) {
  if(syncJob) return syncJob;
  if(!window.MacRetiro && (!window.AndroidRetiro || !candidate)) return Promise.resolve(false);
  syncJob=(async()=>{
    try {
      const received=window.MacRetiro?await MacRetiro.sync(data):await runAndroid(candidate);
      const next=merge(data,received);
      if(JSON.stringify(next)!==JSON.stringify(data)){store(next);if(tab!=='sync')render();}
      const time=new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
      status((window.MacRetiro?'Diário salvo no Mac às ':'Última sincronização às ')+time+'.');
      return true;
    } catch {
      status(window.MacRetiro?'Falha ao salvar a cópia do Mac. Tentaremos novamente.':'Salvo no celular. Confira a rede, o código e se o Monk Habit Tracker está aberto no Mac.');
      return false;
    } finally {syncJob=null;}
  })();
  return syncJob;
}
function refresh() {
  if(document.hidden) return;
  const next=day();
  importWaterTaps(next!==today || !widgetInitialized);
  widgetInitialized=true;
  if(next!==today){if(selected===today) selected=next;if(historyDate===today) historyDate=next;today=next;if(!dialog.open)render();}
  void sync();
}
window.MacRetiro?.onNavigate?.(destination => {
  if (document.querySelector('dialog[open]')) return;
  if (destination==='appearance') $('#open-appearance').click();
  else if (nav.some(([id])=>id===destination)) void navigate(destination);
});
let widgetInitialized=false;
render(); refresh();
setInterval(refresh,5000);
document.addEventListener('visibilitychange',refresh);
