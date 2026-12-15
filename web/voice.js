'use strict';
const voiceDialog = $('#voice-dialog');
const voiceStatus = $('#voice-status');
const voiceTranscript = $('#voice-transcript');
const voiceOrbEl = $('#voice-orb');
const voiceOrb = window.MonkVoiceOrb?.createVoiceOrb(voiceOrbEl) || {start() {}, stop() {}, setPhase() {}, setLevel() {}, renderStatic() {}};
const voiceType = $('#voice-type');
const speakerButton = $('#voice-speaker');
const audioNote = $('#voice-audio-note');
const reducedVoiceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const voiceHint = $('#voice-hint');
const voiceQuickForm = $('#voice-quick-form');
const voiceQuickInput = $('#voice-quick-input');
const recordButton = $('#voice-submit');
const undoButton = $('#voice-undo');
let voiceSession, voiceOrigin, quickVoice = false, awaitingConsent = false;
let pendingQuickVoice = false;
const disclosure = 'O Gemini recebe sua gravação e os nomes, metas, doses, tipos e unidades dos hábitos ativos. Na faixa gratuita, o Google pode usar esse conteúdo para melhorar seus produtos.';

const SpeechAPI = window.SpeechRecognition || window.webkitSpeechRecognition || null;

function hasGeminiVoice() {
  if (window.MacRetiro) return true;
  if (window.AndroidRetiro) return Boolean(AndroidRetiro.voiceReady?.());
  return false;
}

function hasNativeAndroidSpeech() {
  return Boolean(window.AndroidRetiro?.nativeSpeech);
}

function setVizLevel(level) {
  if (reducedVoiceMotion.matches || document.documentElement.dataset.effects === 'off') return;
  voiceOrb.setLevel(Math.max(0, Math.min(1, level)));
}

function stopReply() {
  window.AndroidRetiro?.stopReply?.();
  window.speechSynthesis?.cancel();
  if (voiceDialog.dataset.phase === 'replying') {
    voiceDialog.dataset.phase = 'done';
    voiceOrb.setPhase('done');
  }
}

function updateSpeaker() {
  const enabled = localStorage.getItem('monk.voiceReply') !== 'off';
  speakerButton.setAttribute('aria-pressed', String(enabled));
  speakerButton.title = enabled ? 'Silenciar resposta falada' : 'Ativar resposta falada';
}

speakerButton.onclick = () => {
  const enabled = speakerButton.getAttribute('aria-pressed') === 'true';
  localStorage.setItem('monk.voiceReply', enabled ? 'off' : 'on');
  stopReply();
  audioNote.hidden = true;
  updateSpeaker();
};

window.voiceReplyUnavailable = id => {
  if (voiceSession?.id !== id || !voiceDialog.open || speakerButton.getAttribute('aria-pressed') !== 'true') return;
  if (voiceDialog.dataset.phase === 'replying') {
    voiceDialog.dataset.phase = 'done';
    voiceOrb.setPhase('done');
  }
  audioNote.textContent = 'A voz em português está indisponível neste aparelho.';
  audioNote.hidden = false;
};

window.voiceReplyState = (id, state) => {
  if (voiceSession?.id !== id || !voiceDialog.open) return;
  if (state === 'start') {
    voiceDialog.dataset.phase = 'replying';
    voiceOrb.setPhase('replying');
  } else if (state === 'done' && voiceDialog.dataset.phase === 'replying') {
    voiceDialog.dataset.phase = 'done';
    voiceOrb.setPhase('done');
  }
};

function speakReceipt(s, text) {
  if (!text || s.engine === 'text' || document.hidden || speakerButton.getAttribute('aria-pressed') !== 'true') return;
  if (window.AndroidRetiro?.speakReply) {
    voiceDialog.dataset.phase = 'replying';
    voiceOrb.setPhase('replying');
    AndroidRetiro.speakReply(s.id, text);
    return;
  }
  const synth = window.speechSynthesis;
  const voices = synth?.getVoices().filter(v => v.localService && /^pt(?:[-_]|$)/i.test(v.lang)) || [];
  const voice = voices.find(v => /^pt[-_]br$/i.test(v.lang)) || voices[0];
  if (!voice) { window.voiceReplyUnavailable(s.id); return; }
  const reply = new SpeechSynthesisUtterance(text);
  reply.voice = voice;
  reply.lang = voice.lang;
  reply.onstart = () => window.voiceReplyState(s.id, 'start');
  reply.onend = () => window.voiceReplyState(s.id, 'done');
  reply.onerror = e => {
    window.voiceReplyState(s.id, 'done');
    if (!['canceled','interrupted'].includes(e.error)) window.voiceReplyUnavailable(s.id);
  };
  synth.speak(reply);
}

function voiceScreen(message, button = '', undo = false, phase = 'idle', transcript = '') {
  voiceStatus.dataset.phase = phase;
  voiceStatus.textContent = message;
  if (voiceTranscript) {
    voiceTranscript.textContent = transcript ? '“' + transcript + '”' : '';
    voiceTranscript.hidden = !transcript;
  }
  voiceDialog.dataset.phase = phase;
  voiceOrb.setPhase(phase);
  if (voiceType.open || document.hidden) voiceOrb.stop();
  // Only the explicit consent button can authorize audio processing.
  awaitingConsent = message === disclosure;
  const interactive = Boolean(button) && !awaitingConsent;
  voiceOrbEl.tabIndex = interactive ? 0 : -1;
  voiceOrbEl.setAttribute('aria-disabled', String(!interactive));
  voiceOrbEl.setAttribute('aria-label',interactive ? button : awaitingConsent ? 'Microfone inativo' : 'Aguarde');
  voiceHint.hidden = phase !== 'recording';
  audioNote.hidden = true;
  recordButton.textContent = button;
  recordButton.hidden = !button;
  undoButton.hidden = !undo;
}

function releaseCapture(s) {
  clearTimeout(s.timer);
  s.chunks = [];
  if (s.raf) cancelAnimationFrame(s.raf);
  s.raf = 0;
  if (s.nativePending) window.AndroidRetiro?.cancelNativeSpeech?.(s.id);
  if (s.recognition) {
    try { s.recognition.onresult = null; s.recognition.onerror = null; s.recognition.onend = null; s.recognition.stop(); } catch {}
    s.recognition = null;
  }
  if (s.processor) { s.processor.onaudioprocess = null; s.processor.disconnect(); }
  s.gain?.disconnect();
  s.analyser?.disconnect();
  s.source?.disconnect();
  s.stream?.getTracks().forEach(t => t.stop());
  if (s.context && s.context.state !== 'closed') void s.context.close().catch(() => {});
}

function stopSession() {
  stopReply();
  if (voiceSession) {
    androidRequests.get(voiceSession.id)?.(null);
    voiceSession.recording = false;
    releaseCapture(voiceSession);
  }
  voiceSession = null;
}

function openVoice(quick = false, typing = false) {
  if (voiceDialog.open && !quick) return;
  if (document.hidden) {
    if (quick) pendingQuickVoice = true;
    return;
  }
  pendingQuickVoice = false;
  stopSession();
  quickVoice = quick;
  voiceOrigin = document.activeElement.dataset.act;
  $('#voice-title').textContent = 'Registro por voz';
  voiceType.open = false;
  updateSpeaker();
  window.speechSynthesis?.getVoices();
  if (quick) document.body.classList.add('quick-voice');
  if (voiceQuickInput) voiceQuickInput.value = '';
  if (!voiceDialog.open) voiceDialog.showModal();
  voiceOrb.start();
  const list = habits(data, day());
  if (!list.length) {
    voiceScreen('Adicione ao menos um hábito ao diário para começar.', '', false, 'idle');
    voiceType.hidden = true;
    return;
  }
  voiceType.hidden = false;
  if (typing) {
    voiceType.open = true;
    return;
  }

  if (hasGeminiVoice()) {
    if (localStorage.monkVoiceConsent === '1') void recordVoice();
    else voiceScreen(disclosure, 'Permitir e gravar', false, 'idle');
    return;
  }
  if (hasNativeAndroidSpeech() || SpeechAPI) {
    void recordLocalSpeech();
    return;
  }
  voiceType.open = true;
}

// PCM WAV mono, 16 kHz. Average input samples when downsampling.
function encodeVoice(samples, rate) {
  const size = samples.reduce((n, x) => n + x.length, 0);
  const input = new Float32Array(size);
  let offset = 0;
  for (const chunk of samples) { input.set(chunk, offset); offset += chunk.length; }
  const length = Math.floor(size * 16000 / rate);
  const out = new Uint8Array(44 + length * 2), view = new DataView(out.buffer);
  const tag = (pos, str) => out.set(new TextEncoder().encode(str), pos);
  tag(0, 'RIFF'); view.setUint32(4, out.length - 8, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    const first = Math.floor(i * rate / 16000), end = Math.max(first + 1, Math.floor((i + 1) * rate / 16000));
    let sum = 0;
    for (let j = first; j < end; j++) sum += input[j];
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sum / (end - first))) * 32767, true);
  }
  let binary = '';
  for (let i = 0; i < out.length; i += 8192) binary += String.fromCharCode(...out.subarray(i, i + 8192));
  return btoa(binary);
}

function applyVoiceDecision(s, decision) {
  if (voiceSession !== s || !voiceDialog.open || s.applied) return;
  if (day() !== s.date) throw Error('O dia mudou. Confira a data e repita o comando.');
  const previous = habits(data, s.date);
  const items = MonkVoice.prepare(decision, s.list, previous);
  let next = data;
  const edits = {};
  s.keys = [];
  items.forEach(({event}, index) => {
    if (!event) return;
    const key = 'voice/' + s.id + '-' + index + '/' + s.date;
    if (!next[key]) next = change(next, device, key, {...event, cancelled: false}, edits);
    s.keys.push(key);
  });
  if (next !== data) { store(next, undefined, edits); queueCloud(); render(); scheduleLocalSync(); }
  s.applied = true;
  s.transcript = decision.transcript || '';
  const updated = habits(next, s.date);
  const crossedHabits = updated.filter(h => h.total >= h.goal && previous.find(p => p.id === h.id)?.total < h.goal);
  const complete = list => { const goals=Retiro.goalProgress(list); return goals.total>0 && goals.total===goals.done; };
  const allDone = complete(updated);
  const wasAllDone = complete(previous);

  if (crossedHabits.length) {
    const firstHabit = crossedHabits[0];
    const kind = typeof habitEffectKind === 'function' ? habitEffectKind(firstHabit) : 'spark';
    window.MonkFeedback?.complete(voiceStatus, {
      habitKind: kind,
      allDone: allDone && !wasAllDone
    });
  } else if (s.keys.length) {
    const firstItem = items.find(it => it.event);
    const h = updated.find(x => x.id === firstItem?.habitId);
    const kind = h && typeof habitEffectKind === 'function' ? habitEffectKind(h) : 'water';
    window.MonkFeedback?.progress?.(voiceStatus, {habitKind: kind});
  }

  voiceScreen(
    items.map(item => item.message).join('\n'),
    'Gravar outra',
    s.keys.length > 0,
    s.keys.length ? 'done' : 'idle',
    decision.transcript || ''
  );
  if (s.keys.length) speakReceipt(s, MonkVoice.spokenReceipt(items, previous));
}

async function recordVoice() {
  stopSession();
  const s = {
    id: newId(), date: day(), chunks: [],
    startedAt: performance.now(),
    speechStart: 0, lastSpeech: 0,
    noiseSum: 0, noiseCount: 0, noiseFloor: 0.004,
    peakEnergy: 0, liveLevel: 0,
    engine: 'gemini', preparing: true
  };
  voiceSession = s;
  s.list = habits(data, s.date);
  voiceScreen('Preparando o microfone…', '', false, 'busy');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true}
    });
    if (voiceSession !== s || document.hidden || !voiceDialog.open) { stream.getTracks().forEach(t => t.stop()); return; }
    s.stream = stream;
    s.context = new AudioContext();
    await s.context.resume();
    if (voiceSession !== s) return;
    s.rate = s.context.sampleRate;
    s.source = s.context.createMediaStreamSource(stream);
    s.analyser = s.context.createAnalyser();
    s.analyser.fftSize = 256;
    s.processor = s.context.createScriptProcessor(2048, 1, 1);
    s.gain = s.context.createGain();
    s.gain.gain.value = 0;

    s.processor.onaudioprocess = e => {
      if (!s.recording) return;
      const chunk = e.inputBuffer.getChannelData(0).slice();
      s.chunks.push(chunk);
      let energy = 0;
      for (const sample of chunk) energy += sample * sample;
      const rms = Math.sqrt(energy / chunk.length);
      if (rms > s.peakEnergy) s.peakEnergy = rms;
      s.liveLevel = Math.min(1, rms * 14);

      const elapsed = performance.now() - s.startedAt;
      // Calibrate ambient noise floor during the initial 350ms
      if (elapsed < 350) {
        s.noiseSum += rms;
        s.noiseCount++;
        s.noiseFloor = Math.min(0.018, s.noiseSum / s.noiseCount);
      }
      const threshold = Math.max(0.0055, Math.min(0.028, s.noiseFloor * 2.35));
      if (rms > threshold) {
        const now = performance.now();
        if (!s.speechStart) s.speechStart = now;
        s.lastSpeech = now;
      } else if (s.lastSpeech && (s.lastSpeech - s.speechStart >= 350 || elapsed > 1200) && performance.now() - s.lastSpeech > 1550) {
        void submitVoice(s, false);
      }
    };

    s.source.connect(s.analyser);
    s.analyser.connect(s.processor);
    s.processor.connect(s.gain);
    s.gain.connect(s.context.destination);
    s.preparing = false;
    s.startedAt = performance.now();
    s.recording = true;
    voiceScreen('Ouvindo…', 'Terminar agora', false, 'recording');

    const tick = () => {
      if (voiceSession !== s || !s.recording) return;
      setVizLevel(s.liveLevel);
      s.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
    s.timer = setTimeout(() => void submitVoice(s, false), 15000);
  } catch (error) {
    if (voiceSession === s) {
      if (error.name === 'NotAllowedError') return typeWithoutMicrophone(s);
      stopSession();
      voiceScreen('Não foi possível iniciar o microfone. Você também pode digitar o comando abaixo.', 'Tentar novamente');
    }
  }
}

const androidRequests = new Map();
window.finishAndroidVoice = (id, response) => androidRequests.get(id)?.(response);
window.finishAndroidNativeSpeech = (id, payload) => {
  const s = voiceSession;
  if (!s || s.id !== id || !s.nativePending) return;
  if (Number.isFinite(payload?.level)) {
    if (s.recording) setVizLevel(payload.level);
    return;
  }
  if (typeof payload?.partial === 'string' && payload.partial.trim()) {
    if (voiceTranscript) {
      voiceTranscript.textContent = '“' + payload.partial.trim() + '”';
      voiceTranscript.hidden = false;
    }
    return;
  }
  if (payload?.processing) {
    s.recording = false;
    voiceScreen('Interpretando sua fala…', '', false, 'busy');
    return;
  }
  if (payload?.ready) {
    s.recording = true;
    voiceScreen('Ouvindo…', 'Cancelar', false, 'recording');
    return;
  }
  s.nativePending = false;
  s.recording = false;
  if (payload?.permissionDenied) return typeWithoutMicrophone(s);
  if (payload?.error) {
    voiceScreen(payload.error, 'Tentar novamente', false, 'idle');
    return;
  }
  const text = String(payload?.text || '').trim();
  if (!text) {
    voiceScreen('Não ouvi a frase. Aproxime o microfone e tente novamente.', 'Tentar novamente', false, 'idle');
    return;
  }
  try {
    const decision = MonkVoice.parseText(text, s.list);
    applyVoiceDecision(s, decision);
  } catch (err) {
    voiceScreen(err.message || 'Não consegui registrar a frase.', 'Gravar novamente', false, 'idle', text);
  }
};

function recordLocalSpeech() {
  stopSession();
  const s = {id: newId(), date: day(), list: habits(data, day()), recording: true, engine: 'local'};
  voiceSession = s;

  if (hasNativeAndroidSpeech()) {
    s.nativePending = true;
    s.recording = false;
    voiceScreen('Preparando o microfone…', 'Cancelar', false, 'busy');
    AndroidRetiro.nativeSpeech(s.id);
    return;
  }

  if (SpeechAPI) {
    const rec = new SpeechAPI();
    rec.lang = 'pt-BR';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    s.recognition = rec;
    let finalTranscript = '';

    voiceScreen('Preparando o microfone…', '', false, 'busy');
    rec.onstart = () => {
      if (voiceSession === s) voiceScreen('Ouvindo…', 'Terminar agora', false, 'recording');
    };
    rec.onresult = event => {
      if (voiceSession !== s) return;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalTranscript += piece + ' ';
        else interim += piece;
      }
      const preview = (finalTranscript + interim).trim();
      if (preview && voiceTranscript) {
        voiceTranscript.textContent = '“' + preview + '”';
        voiceTranscript.hidden = false;
      }
      if (finalTranscript.trim()) {
        s.recording = false;
        releaseCapture(s);
        try {
          applyVoiceDecision(s, MonkVoice.parseText(finalTranscript.trim(), s.list));
        } catch (err) {
          voiceScreen(err.message || 'Não consegui registrar a frase.', 'Gravar novamente', false, 'idle', finalTranscript.trim());
        }
      }
    };
    rec.onerror = e => {
      if (voiceSession !== s) return;
      s.recording = false;
      if (e.error === 'not-allowed') return typeWithoutMicrophone(s);
      releaseCapture(s);
      voiceScreen('Não ouvi a frase. Tente novamente ou digite abaixo.', 'Tentar novamente');
    };
    rec.onend = () => {
      if (voiceSession !== s || !s.recording) return;
      s.recording = false;
      releaseCapture(s);
      if (finalTranscript.trim()) {
        try { applyVoiceDecision(s, MonkVoice.parseText(finalTranscript.trim(), s.list)); }
        catch (err) { voiceScreen(err.message, 'Gravar novamente', false, 'idle', finalTranscript.trim()); }
      } else {
        voiceScreen('Não ouvi a frase. Aproxime o microfone e tente novamente.', 'Tentar novamente', false, 'idle');
      }
    };
    try { rec.start(); }
    catch { voiceScreen('Não foi possível iniciar o microfone. Digite abaixo.', 'Tentar novamente', false, 'idle'); }
  }
}

function sendVoice(id, payload) {
  if (window.MacRetiro) return MacRetiro.voice(payload);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { androidRequests.delete(id); reject(Error('O Gemini demorou para responder. Tente novamente.')); }, 42000);
    androidRequests.set(id, r => { clearTimeout(timeout); androidRequests.delete(id); resolve(r); });
    AndroidRetiro.voice(id, payload);
  });
}

async function submitVoice(s, manual = false) {
  if (voiceSession !== s || !s.recording) return;
  s.recording = false;
  const samples = s.chunks;
  releaseCapture(s);
  voiceScreen('Interpretando sua fala…', '', false, 'busy');
  try {
    const hasAudio = samples.length > 0 && (s.lastSpeech > 0 || (manual && s.peakEnergy > 0.0018));
    if (!hasAudio) throw Error('Não ouvi a frase. Aproxime o microfone e tente novamente.');
    const audio = encodeVoice(samples, s.rate);
    samples.length = 0;
    const response = await sendVoice(s.id, JSON.stringify(MonkVoice.request(audio, s.list)));
    if (voiceSession !== s) return;
    if (response.error) throw Error(response.error);
    if (response.status !== 200) throw Error(
      response.status === 429 ? 'Cota de voz atingida. Tente mais tarde.' :
      [401, 403].includes(response.status) ? 'A credencial do Gemini foi recusada. Confira a configuração de voz.' :
      'O serviço de voz está indisponível. Tente novamente.'
    );
    const decision = MonkVoice.result(response.body);
    applyVoiceDecision(s, decision);
  } catch (err) {
    if (voiceSession === s) voiceScreen(err.message || 'Não consegui registrar a frase.', 'Gravar novamente', false, 'idle');
  }
}

recordButton.onclick = () => {
  if (voiceSession?.nativePending) {
    stopSession();
    voiceScreen('Gravação cancelada.', 'Gravar novamente', false, 'idle');
  } else if (voiceSession?.recording) {
    if (voiceSession.engine === 'local') {
      if (voiceSession.recognition) { try { voiceSession.recognition.stop(); } catch {} }
      else { stopSession(); voiceScreen('Gravação cancelada.', 'Gravar novamente', false, 'idle'); }
    } else {
      void submitVoice(voiceSession, true);
    }
  } else {
    if (hasGeminiVoice()) {
      if (localStorage.monkVoiceConsent !== '1') {
        if (!awaitingConsent) {
          voiceScreen(disclosure, 'Permitir e gravar');
          return;
        }
        localStorage.monkVoiceConsent = '1';
      }
      voiceType.open = false;
      void recordVoice();
    }
    else if (hasNativeAndroidSpeech() || SpeechAPI) { voiceType.open = false; recordLocalSpeech(); }
    else voiceScreen('Microfone indisponível. Digite seu comando abaixo.');
  }
};

if (voiceQuickForm) {
  voiceQuickInput.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    if (!e.repeat) voiceQuickForm.requestSubmit();
  });
  voiceQuickForm.addEventListener('submit', e => {
    e.preventDefault();
    const text = voiceQuickInput.value.trim();
    if (!text) return;
    stopSession();
    const s = {id: newId(), date: day(), list: habits(data, day()), engine: 'text'};
    voiceSession = s;
    try {
      const decision = MonkVoice.parseText(text, s.list);
      applyVoiceDecision(s, decision);
      voiceQuickInput.value = '';
      voiceQuickInput.focus({preventScroll:true});
      voiceStatus.scrollIntoView({block:'nearest'});
    } catch (err) {
      voiceScreen(err.message || 'Não consegui interpretar o comando.', 'Gravar por voz');
      voiceQuickInput.focus({preventScroll:true});
      voiceStatus.scrollIntoView({block:'nearest',behavior:'instant'});
      voiceQuickInput.scrollIntoView({block:'nearest',behavior:'instant'});
    }
  });
}

undoButton.onclick = () => {
  stopReply();
  let next = data;
  const edits = {};
  for (const key of voiceSession?.keys || []) {
    if (next[key]) next = change(next, device, key, {...next[key].value, cancelled: true}, edits);
  }
  try {
    if (next !== data) { store(next, undefined, edits); queueCloud(); render(); scheduleLocalSync(); }
  } catch (error) {
    if (!(error instanceof DiarySaveError)) throw error;
    voiceScreen('Não foi possível desfazer. Confira o espaço livre e tente novamente.', 'Gravar outra', true);
    undoButton.focus();
    return;
  }
  const text = voiceSession?.transcript;
  voiceScreen('Registro desfeito.', 'Gravar outra');
  if (voiceType.open) {
    if (!voiceQuickInput.value && text) voiceQuickInput.value = text;
    voiceQuickInput.focus();
    voiceQuickInput.select();
  } else recordButton.focus();
};

function typeWithoutMicrophone(session) {
  if (session !== voiceSession || !voiceDialog.open || voiceType.open) return;
  session.permissionDenied = true;
  voiceType.open = true;
}

function startTyping() {
  $('#voice-title').textContent = 'Registro por texto';
  voiceOrb.stop();
  if (!voiceSession?.applied) {
    const denied = voiceSession?.permissionDenied;
    stopSession();
    voiceScreen(denied
      ? 'Microfone sem permissão. Digite o que fez ou libere o acesso nos ajustes do sistema.'
      : 'O que você fez hoje?', 'Gravar por voz');
  }
  voiceQuickInput.focus();
}

voiceType.addEventListener('toggle', () => {
  if (!voiceDialog.open) return;
  if (voiceType.open) {
    startTyping();
  } else {
    $('#voice-title').textContent = 'Registro por voz';
    if (!document.hidden) voiceOrb.start();
    if (voiceSession || voiceDialog.dataset.phase === 'busy') return;
    if (hasGeminiVoice() && localStorage.monkVoiceConsent !== '1') voiceScreen(disclosure,'Permitir e gravar');
    else if (hasGeminiVoice() || hasNativeAndroidSpeech() || SpeechAPI) voiceScreen('Toque para iniciar a gravação.', 'Gravar por voz');
    else voiceScreen('Microfone indisponível. Digite seu comando abaixo.');
  }
});

if (voiceOrbEl) {
  const triggerOrb = () => {
    if (voiceOrbEl.tabIndex === 0 && !recordButton.hidden && !recordButton.disabled) recordButton.click();
  };
  voiceOrbEl.addEventListener('click', triggerOrb);
  voiceOrbEl.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      triggerOrb();
    }
  });
}

$('#voice-close').onclick = () => voiceDialog.close();
voiceDialog.addEventListener('close', () => {
  if (voiceDialog.open) return;
  stopSession();
  voiceOrb.stop();
  document.body.classList.remove('quick-voice');
  if (!quickVoice && (document.activeElement === document.body || voiceDialog.contains(document.activeElement)))
    (actionElement(voiceOrigin) || actionElement('voice'))?.focus({preventScroll:true});
  if (quickVoice) window.AndroidRetiro?.finishQuick();
  quickVoice = false;
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && pendingQuickVoice) { openVoice(true); return; }
  if (document.hidden) {
    stopReply();
    voiceOrb.stop();
  } else if (voiceDialog.open && !voiceType.open) {
    voiceOrb.start();
  }
  if (document.hidden && (voiceSession?.recording || voiceSession?.preparing || voiceSession?.nativePending)) {
    stopSession();
    voiceScreen('Gravação interrompida.', 'Gravar novamente', false, 'idle');
  }
});
