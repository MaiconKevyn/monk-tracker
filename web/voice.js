'use strict';
const voiceDialog=$('#voice-dialog'), voiceStatus=$('#voice-status'), recordButton=$('#voice-submit');
const undoButton=$('#voice-undo');
let voiceSession, quickVoice=false;
const disclosure='O Gemini recebe sua gravação e os nomes, metas, doses, tipos e unidades dos hábitos ativos. Na faixa gratuita, o Google pode usar esse conteúdo para melhorar seus produtos.';

function voiceScreen(message,button='',undo=false,phase='idle') {
  voiceStatus.dataset.phase=phase;
  voiceStatus.textContent=message;
  recordButton.textContent=button;
  recordButton.hidden=!button;
  undoButton.hidden=!undo;
}
function releaseCapture(s) {
  clearTimeout(s.timer);
  if(s.processor) {s.processor.onaudioprocess=null;s.processor.disconnect();}
  s.source?.disconnect();
  s.stream?.getTracks().forEach(t=>t.stop());
  if(s.context && s.context.state!=='closed') void s.context.close().catch(()=>{});
}
function stopSession(){
  if(voiceSession) releaseCapture(voiceSession);
  voiceSession=null;
}
function openVoice(quick=false) {
  if(voiceDialog.open) return;
  quickVoice=quick;
  if(quick) document.body.classList.add('quick-voice');
  voiceDialog.showModal();
  const list=habits(data,day());
  if(!list.length) {voiceScreen('Adicione ao menos um hábito ao diário para começar.');return;}
  if(window.AndroidRetiro && !AndroidRetiro.voiceReady()){
    voiceScreen('Sincronize uma vez com o Monk Habit Tracker do Mac para habilitar a voz neste Galaxy.');return;
  }
  if(localStorage.monkVoiceConsent==='1') void recordVoice();
  else voiceScreen(localStorage.monkVoiceConsent==='1'?'Diga o hábito que realizou hoje.':disclosure,
    localStorage.monkVoiceConsent==='1'?'Gravar':'Permitir e gravar');
}
// PCM WAV mono, 16 kHz. Average input samples when downsampling.
function encodeVoice(samples,rate) {
  const size=samples.reduce((n,x)=>n+x.length,0);
  const input=new Float32Array(size);
  let offset=0;
  for(const chunk of samples){input.set(chunk,offset);offset+=chunk.length;}
  const length=Math.floor(size*16000/rate);
  const out=new Uint8Array(44+length*2), view=new DataView(out.buffer);
  const tag=(pos,str)=>out.set(new TextEncoder().encode(str),pos);
  tag(0,'RIFF');view.setUint32(4,out.length-8,true);tag(8,'WAVE');tag(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
  tag(36,'data');view.setUint32(40,length*2,true);
  for(let i=0;i<length;i++){
    const first=Math.floor(i*rate/16000),end=Math.max(first+1,Math.floor((i+1)*rate/16000));
    let sum=0;
    for(let j=first;j<end;j++) sum+=input[j];
    view.setInt16(44+i*2,Math.max(-1,Math.min(1,sum/(end-first)))*32767,true);
  }
  let binary='';
  for(let i=0;i<out.length;i+=8192) binary+=String.fromCharCode(...out.subarray(i,i+8192));
  return btoa(binary);
}
async function recordVoice() {
  stopSession();
  const s={id:newId(),date:day(),chunks:[],lastSpeech:0};
  voiceSession=s;
  s.list=habits(data,s.date);
  localStorage.monkVoiceConsent='1';
  voiceScreen('Preparando o microfone…','',false,'busy');
  try {
    const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true}});
    if(voiceSession!==s){stream.getTracks().forEach(t=>t.stop());return;}
    s.stream=stream;
    s.context=new AudioContext();
    await s.context.resume();
    if(voiceSession!==s) return;
    s.rate=s.context.sampleRate;
    s.source=s.context.createMediaStreamSource(stream);
    s.processor=s.context.createScriptProcessor(4096,1,1);
    s.processor.onaudioprocess=e=>{
      const chunk=e.inputBuffer.getChannelData(0).slice();
      s.chunks.push(chunk);
      let energy=0;for(const sample of chunk) energy+=sample*sample;
      if(Math.sqrt(energy/chunk.length)>0.012) s.lastSpeech=performance.now();
      else if(s.lastSpeech && performance.now()-s.lastSpeech>1800) void submitVoice(s);
    };
    s.source.connect(s.processor);s.processor.connect(s.context.destination);
    s.recording=true;
    voiceScreen('Ouvindo…','Concluir fala',false,'recording');
    s.timer=setTimeout(()=>void submitVoice(s),15000);
  } catch(error) {
    if(voiceSession===s){
      stopSession();
      voiceScreen(error.name==='NotAllowedError'?'Confira a permissão de microfone nas configurações do sistema.':
        'Não foi possível iniciar o microfone. Confira o dispositivo de áudio e tente novamente.','Tentar novamente');
    }
  }
}
const androidRequests=new Map();
window.finishAndroidVoice=(id,response)=>androidRequests.get(id)?.(response);
function sendVoice(id,payload) {
  if(window.MacRetiro) return MacRetiro.voice(payload);
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{androidRequests.delete(id);reject(Error('O Gemini demorou para responder. Tente novamente.'));},42000);
    androidRequests.set(id,r=>{clearTimeout(timeout);androidRequests.delete(id);resolve(r);});
    AndroidRetiro.voice(id,payload);
  });
}
async function submitVoice(s) {
  if(voiceSession!==s || !s.recording) return;
  s.recording=false;releaseCapture(s);
  voiceScreen('Interpretando sua fala…','',false,'busy');
  try {
    if(!s.chunks.length || !s.lastSpeech) throw Error('Não ouvi a frase. Aproxime o microfone e tente novamente.');
    const audio=encodeVoice(s.chunks,s.rate);
    s.chunks=[];
    const response=await sendVoice(s.id,JSON.stringify(MonkVoice.request(audio,s.list)));
    if(voiceSession!==s) return;
    if(response.error) throw Error(response.error);
    if(response.status!==200) throw Error(response.status===429?'Cota de voz atingida. Tente mais tarde.':
      [401,403].includes(response.status)?'A credencial do Gemini foi recusada. Confira a configuração de voz.':'O serviço de voz está indisponível. Tente novamente.');
    const decision=MonkVoice.result(response.body);
    const previous=habits(data,s.date);
    const items=MonkVoice.prepare(decision,s.list,previous);
    let next=data;
    s.keys=[];
    items.forEach(({event},index)=>{
      if(!event) return;
      const key='voice/'+s.id+'-'+index+'/'+s.date;
      if(!next[key]) next=change(next,device,key,{...event,cancelled:false});
      s.keys.push(key);
    });
    if(next!==data){store(next);render();void sync();}
    const updated=habits(next,s.date);
    const crossed=updated.some(h=>h.total>=h.goal && previous.find(p=>p.id===h.id)?.total<h.goal);
    if(crossed) window.MonkFeedback?.complete(voiceStatus);
    voiceScreen(items.map(item=>item.message).join('\n'),'Gravar outra',s.keys.length>0);
  } catch(err) {if(voiceSession===s) voiceScreen(err.message || 'Não consegui registrar a frase.','Gravar novamente');}
}
recordButton.onclick=()=>voiceSession?.recording?void submitVoice(voiceSession):void recordVoice();
undoButton.onclick=()=>{
  let next=data;
  for(const key of voiceSession?.keys || []){
    if(next[key]) next=change(next,device,key,{...next[key].value,cancelled:true});
  }
  if(next!==data){store(next);render();void sync();}
  voiceScreen('Registro desfeito.','Gravar outra');
};
$('#voice-close').onclick=()=>voiceDialog.close();
voiceDialog.addEventListener('close',()=>{
  stopSession();
  document.body.classList.remove('quick-voice');
  if(quickVoice) window.AndroidRetiro?.finishQuick();
  quickVoice=false;
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && voiceSession?.recording){stopSession();voiceScreen('Gravação interrompida.','Gravar novamente');}
});
