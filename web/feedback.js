(() => {
  'use strict';

  const root = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const samples = {
    pixel: 'pixel.wav',
    prism: 'orbit.wav',
    glass: 'orbit.wav',
    studio: 'orbit.wav',
    orbit: 'orbit.wav',
    brisa: 'brisa.wav',
    kintsugi: 'kintsugi.wav',
    monk: 'aurora.wav'
  };
  const sound = document.querySelector('#feedback-sound');
  const soundPack = document.querySelector('#feedback-sound-pack');
  const effects = document.querySelector('#feedback-effects');
  const haptics = document.querySelector('#feedback-haptics');
  const volume = document.querySelector('#feedback-volume');
  const validPacks = ['auto', 'pixel', 'orbit', 'brisa', 'kintsugi', 'monk', 'synth'];
  const activeMotions = new Map();
  let audio;
  let audioCtx;
  let lastSound = -Infinity;
  let fxLayer;
  const particles = new Set();
  let progressId, progressTime;

  function ensureLayer() {
    if (fxLayer && fxLayer.isConnected) return fxLayer;
    fxLayer = document.createElement('div');
    fxLayer.id = 'fx-layer';
    fxLayer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(fxLayer);
    return fxLayer;
  }

  function clearLayer() {
    progressId = null;
    for (const animation of particles) animation.cancel();
    particles.clear();
    if (fxLayer?.childElementCount) fxLayer.replaceChildren();
  }

  function stopSound() {
    if (audio) audio.pause();
  }

  function canAudio() {
    const level = Number(volume.value) / 100;
    if (!sound.checked || !level || document.hidden) return 0;
    if (window.AndroidRetiro && !AndroidRetiro.canPlayFeedback?.()) return 0;
    return level;
  }

  // Subtle Web Audio harmonic accent tailored to the habit category or micro-progress
  function playHabitAccent(habitKind, level, mode = 'complete') {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || level <= 0) return;
    try {
      if (!audioCtx || audioCtx.state === 'closed') audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') void audioCtx.resume();
      const now = audioCtx.currentTime;
      const master = audioCtx.createGain();
      master.gain.value = level * (mode === 'progress' ? 0.22 : 0.16);
      master.connect(audioCtx.destination);

      const tone = (freq, start, dur, type = 'sine', endFreq = null, gainPeak = 0.7) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + start);
        if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + start + dur);
        g.gain.setValueAtTime(0.0001, now + start);
        g.gain.linearRampToValueAtTime(gainPeak, now + start + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        osc.connect(g);
        g.connect(master);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.02);
      };

      if (mode === 'progress') {
        if (habitKind === 'water') {
          tone(460, 0, 0.11, 'sine', 780, 0.85);
          tone(780, 0.05, 0.09, 'sine', 1040, 0.45);
        } else {
          tone(520, 0, 0.09, 'triangle', 660, 0.65);
        }
        return;
      }

      if (mode === 'allDone') {
        tone(523.25, 0.05, 0.22, 'sine', null, 0.6);
        tone(659.25, 0.13, 0.24, 'sine', null, 0.6);
        tone(783.99, 0.21, 0.28, 'sine', null, 0.65);
        tone(1046.5, 0.30, 0.42, 'triangle', null, 0.55);
        return;
      }

      if (habitKind === 'water') tone(580, 0.04, 0.14, 'sine', 960, 0.6);
      else if (habitKind === 'fitness') tone(330, 0.02, 0.14, 'sine', 660, 0.55);
      else if (habitKind === 'meditate' || habitKind === 'leaf') tone(432, 0.05, 0.34, 'sine', null, 0.5);
      else if (habitKind === 'book' || habitKind === 'study') tone(698.46, 0.05, 0.18, 'triangle', 880, 0.5);
      else if (habitKind === 'sun') tone(587.33, 0.04, 0.22, 'sine', 880, 0.55);
      else if (habitKind === 'pause') tone(493.88, 0.03, 0.20, 'triangle', null, 0.48);
      else if (activeSoundPack() === 'synth') {
        // The preview and custom icons have no category tone or recorded sample.
        tone(523.25, 0, 0.25, 'sine', null, 0.42);
        tone(659.25, 0.04, 0.24, 'sine', null, 0.35);
      }
    } catch {
      // Ignore Web Audio failures on restricted platforms.
    }
  }

  function activeSoundPack() {
    const chosen = soundPack?.value || localStorage.getItem('monk.soundPack') || 'auto';
    return validPacks.includes(chosen) ? chosen : 'auto';
  }

  function playSample(habitKind = 'spark', allDone = false) {
    const level = canAudio();
    if (!level) return;
    const now = performance.now();
    if (now - lastSound < 220) return;
    lastSound = now;
    stopSound();
    const pack = activeSoundPack();
    if (pack !== 'synth') {
      const key = pack === 'auto' ? root.dataset.style : pack;
      const sample = samples[key] || samples.prism;
      audio = new Audio('assets/feedback/' + sample);
      audio.volume = level;
      // Native media output supplies the device's routing, mute and master volume.
      void audio.play().catch(() => {});
    }
    if (allDone) playHabitAccent(habitKind, level, 'allDone');
    else if (pack === 'synth' || (habitKind && habitKind !== 'spark')) playHabitAccent(habitKind || 'sun', level, 'complete');
  }

  function cancelMotion() {
    for (const animation of activeMotions.values()) animation.cancel();
    activeMotions.clear();
    clearLayer();
  }

  function canAnimate() {
    return effects.checked && !reducedMotion.matches && !document.hidden;
  }

  function animate(element, kind) {
    if (!element?.isConnected || !canAnimate()) return;
    const styles = getComputedStyle(root);
    const duration = parseFloat(styles.getPropertyValue('--motion-' + kind));
    if (!Number.isFinite(duration) || duration <= 0) return;
    const curve = styles.getPropertyValue('--motion-curve').trim() || 'ease-out';
    const tall = kind === 'enter' && element.scrollHeight > window.innerHeight * 1.6;
    const first = kind === 'enter'
      ? (tall ? {opacity: 0.84} : {transform: 'translateY(4px)', opacity: 0.72})
      : {opacity: 0.92};
    if (kind === 'complete') {
      first.transform = styles.getPropertyValue('--motion-confirm-from').trim() || 'scale(.94)';
    }
    const last = kind === 'enter'
      ? (tall ? {opacity: 1} : {transform: 'none', opacity: 1})
      : {transform: 'none', opacity: 1};
    for (const [target, motion] of activeMotions) {
      if (!target.isConnected || target === element) motion.cancel();
    }
    const animation = element.animate([first, last], {duration, easing: curve});
    activeMotions.set(element, animation);
    const clear = () => {
      if (activeMotions.get(element) === animation) activeMotions.delete(element);
    };
    animation.onfinish = clear;
    animation.oncancel = clear;
  }

  function resolveHabitColor(element, explicitColor) {
    if (explicitColor) return explicitColor;
    const colored = element?.closest?.('[data-habit-color]');
    if (!colored) return '';
    return getComputedStyle(colored).getPropertyValue('--habit-accent').trim() || '';
  }

  // Theme-tailored color palettes for particles & waves (honoring custom habit color when set)
  function themePalette(style, habitKind, customColor = '') {
    const habitTints = {
      water: ['#38bdf8', '#7dd3fc', '#0ea5e9'],
      book: ['#f59e0b', '#fcd34d', '#d97706'],
      study: ['#818cf8', '#a5b4fc', '#6366f1'],
      fitness: ['#f97316', '#fb923c', '#ef4444'],
      sun: ['#facc15', '#fbbf24', '#f59e0b'],
      meditate: ['#34d399', '#6ee7b7', '#10b981'],
      leaf: ['#4ade80', '#86efac', '#22c55e'],
      pause: ['#a78bfa', '#c4b5fd', '#8b5cf6'],
      journal: ['#fb7185', '#fda4af', '#f43f5e'],
      moon: ['#93c5fd', '#c4b5fd', '#60a5fa']
    };
    const styleTints = {
      prism: ['#a991ff', '#34c6d0', '#ed77a1', '#b69aff'],
      glass: ['#6ec4ff', '#5eead4', '#a5b4fc', '#e0f2fe'],
      studio: ['#3b82f6', '#8b6ef6', '#f4b4c4', '#f5f1e8'],
    };
    const base = styleTints[style] || styleTints.prism;
    if (customColor) {
      return [
        customColor,
        `color-mix(in srgb, ${customColor} 72%, white)`,
        `color-mix(in srgb, ${customColor} 84%, ${base[0]})`,
        customColor
      ];
    }
    const habit = habitTints[habitKind];
    if (!habit) return base;
    return [habit[0], base[0], habit[1], base[1]];
  }

  function themeParticleClass(habitKind) {
    if (habitKind === 'water') return 'fx-drop';
    if (habitKind === 'meditate' || habitKind === 'leaf') return 'fx-leaf';
    if (habitKind === 'moon') return 'fx-star';
    return 'fx-dot';
  }

  function spawnNode(cls, x, y, color) {
    const el = document.createElement('span');
    el.className = 'fx-item ' + cls;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    if (color) el.style.setProperty('--fx-color', color);
    ensureLayer().appendChild(el);
    return el;
  }

  function runAnim(el, keyframes, options) {
    const a = el.animate(keyframes, options);
    particles.add(a);
    a.onfinish = a.oncancel = () => {
      particles.delete(a);
      el.remove();
    };
  }

  function spawnRowSweep(row, style, habitKind, customColor = '') {
    if (!row?.isConnected) return;
    const rect = row.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const palette = themePalette(style, habitKind, customColor);
    const sweep = document.createElement('span');
    sweep.className = 'fx-sweep fx-sweep-' + style;
    sweep.style.left = rect.left + 'px';
    sweep.style.top = rect.top + 'px';
    sweep.style.width = rect.width + 'px';
    sweep.style.height = rect.height + 'px';
    sweep.style.setProperty('--fx-color', palette[0]);
    sweep.style.setProperty('--fx-color-2', palette[1]);
    ensureLayer().appendChild(sweep);
    runAnim(sweep, [
      {opacity: 0, transform: 'translateX(-35%) skewX(-12deg)'},
      {opacity: 0.55, offset: 0.35},
      {opacity: 0, transform: 'translateX(45%) skewX(-12deg)'}
    ], {
      duration: 480,
      easing: 'cubic-bezier(.2,.8,.2,1)'
    });
  }

  function spawnHabitBurst(element, habitKind = 'spark', intensity = 'complete', explicitColor = '') {
    if (!canAnimate()) return;
    const style = root.dataset.style || 'prism';
    const anchor = element;
    if (!anchor?.isConnected) return;
    const rect = anchor.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight ||
        rect.right <= 0 || rect.left >= innerWidth) return;
    // A rapid series of taps updates every total but shares the same burst.
    const id = intensity === 'progress' && anchor.closest('[data-habit]')?.dataset.habit;
    const now = performance.now();
    if (id && id === progressId && now - progressTime < 160 && particles.size) return;
    clearLayer();
    progressId = id;
    progressTime = now;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const customColor = resolveHabitColor(anchor, explicitColor);
    const palette = themePalette(style, habitKind, customColor);
    const pClass = themeParticleClass(habitKind);
    const row = anchor.closest?.('.daily-card, .daily-tile, .row, .gl-habit, .pr-habit, .st-habit');
    const easing = 'cubic-bezier(.16,.84,.3,1)';

    if (intensity === 'complete' && row) {
      spawnRowSweep(row, style, habitKind, customColor);
    }

    // 1. Habit-specific primary centerpiece
    if (habitKind === 'water') {
      // Expanding aquatic ripples + rising droplets
      const ringCount = intensity === 'progress' ? 1 : 2;
      for (let r = 0; r < ringCount; r++) {
        const ring = spawnNode('fx-ring fx-ring-water', cx, cy, palette[r % palette.length]);
        runAnim(ring, [
          {transform: 'translate(-50%,-50%) scale(.3)', opacity: 0.85},
          {transform: 'translate(-50%,-50%) scale(' + (intensity === 'progress' ? 2.1 : 2.9 + r * 0.6) + ')', opacity: 0}
        ], {duration: 480 + r * 140, delay: r * 95, easing: 'cubic-bezier(.2,.7,.3,1)'});
      }
      const count = intensity === 'progress' ? 4 : 9;
      for (let i = 0; i < count; i++) {
        const dx = (Math.random() - 0.5) * (intensity === 'progress' ? 44 : 76);
        const dy = -(24 + Math.random() * (intensity === 'progress' ? 26 : 48));
        const drop = spawnNode('fx-drop', cx + (Math.random() - 0.5) * 14, cy, palette[i % palette.length]);
        runAnim(drop, [
          {transform: 'translate(-50%,-50%) scale(.4)', opacity: 0.95},
          {transform: `translate(calc(-50% + ${dx * 0.6}px), calc(-50% + ${dy * 0.65}px)) scale(1.05)`, opacity: 0.9, offset: 0.6},
          {transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.3)`, opacity: 0}
        ], {duration: 460 + Math.random() * 240, delay: i * 28, easing: 'cubic-bezier(.2,.8,.3,1)'});
      }
      return;
    }

    if (habitKind === 'sun') {
      // Radiant sunbeams fanning outward
      const rays = 8;
      for (let i = 0; i < rays; i++) {
        const angle = (360 / rays) * i;
        const ray = spawnNode('fx-ray', cx, cy, palette[i % palette.length]);
        runAnim(ray, [
          {transform: `translate(-50%,-50%) rotate(${angle}deg) translateY(-10px) scaleY(.2)`, opacity: 0.95},
          {transform: `translate(-50%,-50%) rotate(${angle}deg) translateY(-34px) scaleY(1.2)`, opacity: 0.85, offset: 0.55},
          {transform: `translate(-50%,-50%) rotate(${angle}deg) translateY(-48px) scaleY(.4)`, opacity: 0}
        ], {duration: 480, delay: (i % 2) * 35, easing});
      }
      const halo = spawnNode('fx-ring', cx, cy, palette[0]);
      runAnim(halo, [
        {transform: 'translate(-50%,-50%) scale(.4)', opacity: 0.75},
        {transform: 'translate(-50%,-50%) scale(2.6)', opacity: 0}
      ], {duration: 460, easing});
      return;
    }

    if (habitKind === 'meditate' || habitKind === 'leaf') {
      // Concentric calm zen breath halos + gently drifting leaves/aura
      for (let r = 0; r < 3; r++) {
        const ring = spawnNode('fx-ring fx-ring-soft', cx, cy, palette[r % palette.length]);
        runAnim(ring, [
          {transform: 'translate(-50%,-50%) scale(.35)', opacity: 0.72},
          {transform: 'translate(-50%,-50%) scale(' + (2.2 + r * 0.7) + ')', opacity: 0}
        ], {duration: 620 + r * 130, delay: r * 110, easing: 'cubic-bezier(.22,.68,.28,1)'});
      }
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI * 2 / 6) * i - Math.PI / 2;
        const dist = 34 + Math.random() * 24;
        const leaf = spawnNode(pClass, cx, cy, palette[i % palette.length]);
        runAnim(leaf, [
          {transform: 'translate(-50%,-50%) rotate(0deg) scale(.5)', opacity: 0.9},
          {transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist - 14}px)) rotate(${(i % 2 ? 55 : -55)}deg) scale(1)`, opacity: 0}
        ], {duration: 640 + Math.random() * 180, delay: i * 35, easing: 'cubic-bezier(.22,.68,.28,1)'});
      }
      return;
    }

    if (habitKind === 'fitness') {
      // Kinetic shockwave + energetic high-velocity sparks
      const shock = spawnNode('fx-ring fx-ring-bold', cx, cy, palette[0]);
      runAnim(shock, [
        {transform: 'translate(-50%,-50%) scale(.35)', opacity: 1},
        {transform: 'translate(-50%,-50%) scale(2.7)', opacity: 0}
      ], {duration: 360, easing: 'cubic-bezier(.1,.9,.2,1)'});
      for (let i = 0; i < 10; i++) {
        const angle = (Math.PI * 2 / 10) * i + (Math.random() - 0.5) * 0.25;
        const dist = 36 + Math.random() * 26;
        const spark = spawnNode('fx-spark', cx, cy, palette[i % palette.length]);
        runAnim(spark, [
          {transform: `translate(-50%,-50%) rotate(${angle * 57.3}deg) scale(1.1)`, opacity: 1},
          {transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist}px)) rotate(${angle * 57.3}deg) scale(.2)`, opacity: 0}
        ], {duration: 380 + Math.random() * 140, easing});
      }
      return;
    }

    if (habitKind === 'pause') {
      // Protective crystalline diamond shield pulse
      const shield = spawnNode('fx-shield', cx, cy, palette[0]);
      runAnim(shield, [
        {transform: 'translate(-50%,-50%) rotate(45deg) scale(.35)', opacity: 0.95},
        {transform: 'translate(-50%,-50%) rotate(45deg) scale(2.1)', opacity: 0}
      ], {duration: 500, easing});
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI * 2 / 6) * i;
        const node = spawnNode(pClass, cx, cy, palette[i % palette.length]);
        runAnim(node, [
          {transform: 'translate(-50%,-50%) scale(.6)', opacity: 0.9},
          {transform: `translate(calc(-50% + ${Math.cos(angle) * 34}px), calc(-50% + ${Math.sin(angle) * 34}px)) scale(.2)`, opacity: 0}
        ], {duration: 460, delay: i * 25, easing});
      }
      return;
    }

    if (habitKind === 'book' || habitKind === 'study' || habitKind === 'journal') {
      // Floating ascending bookmark / ink / constellation motes + warm arc
      const arc = spawnNode('fx-ring fx-ring-soft', cx, cy, palette[0]);
      runAnim(arc, [
        {transform: 'translate(-50%,-50%) scale(.4)', opacity: 0.85},
        {transform: 'translate(-50%,-50%) scale(2.3)', opacity: 0}
      ], {duration: 480, easing});
      for (let i = 0; i < 8; i++) {
        const dx = (Math.random() - 0.5) * 68;
        const dy = -(26 + Math.random() * 44);
        const mote = spawnNode(habitKind === 'study' ? 'fx-star' : pClass, cx + (Math.random() - 0.5) * 16, cy, palette[i % palette.length]);
        runAnim(mote, [
          {transform: 'translate(-50%,-50%) scale(.3) rotate(0deg)', opacity: 0.95},
          {transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.05) rotate(${(i % 2 ? 90 : -90)}deg)`, opacity: 0}
        ], {duration: 540 + Math.random() * 200, delay: i * 32, easing});
      }
      return;
    }

    // Default / moon / theme signature burst
    const ring = spawnNode('fx-ring', cx, cy, palette[0]);
    runAnim(ring, [
      {transform: 'translate(-50%,-50%) scale(.35) rotate(-18deg)', opacity: 0.9},
      {transform: 'translate(-50%,-50%) scale(2.6) rotate(12deg)', opacity: 0}
    ], {duration: 500, easing});

    const n = intensity === 'progress' ? 5 : 9;
    for (let i = 0; i < n; i++) {
      const angle = (Math.PI * 2 / n) * i + (Math.random() - 0.5) * 0.3;
      const dist = 30 + Math.random() * 28;
      const pt = spawnNode(pClass, cx, cy, palette[i % palette.length]);
      runAnim(pt, [
        {transform: 'translate(-50%,-50%) scale(.5) rotate(0deg)', opacity: 1},
        {transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist - 8}px)) scale(.25) rotate(${i * 40}deg)`, opacity: 0}
      ], {duration: 460 + Math.random() * 180, delay: i * 22, easing});
    }
  }

  // Grand finale when 100% of daily habits are completed!
  function spawnDayCelebration() {
    if (!canAnimate()) return;
    const style = root.dataset.style || 'prism';
    const palette = themePalette(style, null);
    const pClass = themeParticleClass(null);
    const width = window.innerWidth;
    const count = 24;
    for (let i = 0; i < count; i++) {
      const startX = width * (0.1 + 0.8 * Math.random());
      const startY = 16;
      const dx = (Math.random() - 0.5) * 140;
      const dy = 180 + Math.random() * 220;
      const item = spawnNode(pClass + ' fx-celebrate', startX, startY, palette[i % palette.length]);
      runAnim(item, [
        {transform: 'translate(-50%,-50%) scale(.4) rotate(0deg)', opacity: 0},
        {opacity: 0.95, offset: 0.15},
        {transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.1) rotate(${(Math.random() - 0.5) * 320}deg)`, opacity: 0}
      ], {
        duration: 950 + Math.random() * 550,
        delay: i * 26,
        easing: 'cubic-bezier(.2,.7,.3,1)'
      });
    }
  }

  function updateLevel() {
    const label = volume.value + '%';
    document.querySelector('#feedback-level').textContent = label;
    volume.setAttribute('aria-valuetext', label);
    if (audio) audio.volume = Number(volume.value) / 100;
  }

  function syncFeedbackInputs() {
    sound.checked = localStorage.getItem('monk.sound') === 'on';
    const savedPack = localStorage.getItem('monk.soundPack');
    soundPack.value = validPacks.includes(savedPack) ? savedPack : 'auto';
    effects.checked = root.dataset.effects !== 'off';
    haptics.checked = localStorage.getItem('monk.haptics') !== 'off';
    const value = Number(localStorage.getItem('monk.volume') ?? 40);
    volume.value = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 40;
    updateLevel();
    document.querySelector('#feedback-audio').hidden = !sound.checked;
  }

  function saveFeedback(key, value) {
    if (window.saveMonkPreference(key, value)) return true;
    syncFeedbackInputs();
    return false;
  }
  document.querySelector('#feedback-haptics-row').hidden = !window.AndroidRetiro?.haptic;
  syncFeedbackInputs();
  soundPack.addEventListener('change', () => {
    const next = validPacks.includes(soundPack.value) ? soundPack.value : 'auto';
    if (saveFeedback('monk.soundPack', next === 'auto' ? null : next)) playSample();
  });
  sound.addEventListener('change', () => {
    if (!saveFeedback('monk.sound', sound.checked ? 'on' : 'off')) return;
    document.querySelector('#feedback-audio').hidden = !sound.checked;
    if (sound.checked) playSample();
    else stopSound();
  });
  effects.addEventListener('change', () => {
    const next = effects.checked ? 'on' : 'off';
    if (!saveFeedback('monk.effects', next)) return;
    root.dataset.effects = next;
    if (!effects.checked) cancelMotion();
  });
  haptics.addEventListener('change', () => {
    if (!saveFeedback('monk.haptics', haptics.checked ? 'on' : 'off')) return;
    if (haptics.checked) window.AndroidRetiro?.haptic?.();
  });
  volume.addEventListener('input', updateLevel);
  volume.addEventListener('change', () => {
    if (!saveFeedback('monk.volume', volume.value)) return;
    playSample();
  });
  document.querySelector('#preview-sound')?.addEventListener('click', e => {
    playSample();
    spawnHabitBurst(e.currentTarget, 'spark', 'complete');
  });
  document.querySelector('#preview-effects')?.addEventListener('click', e => {
    spawnHabitBurst(e.currentTarget, 'spark', 'complete');
    if (sound.checked) playSample();
  });
  reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) cancelMotion(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopSound(); cancelMotion(); }
  });

  window.MonkFeedback = {
    clear: cancelMotion,
    enter(element) { cancelMotion(); animate(element, 'enter'); },
    progress(element, opts = {}) {
      if (document.hidden) return;
      const habitKind = opts.habitKind || 'water';
      animate(element, 'complete');
      spawnHabitBurst(element, habitKind, 'progress', opts.color || '');
      const level = canAudio();
      if (level) playHabitAccent(habitKind, level, 'progress');
      if (haptics.checked) window.AndroidRetiro?.haptic?.();
    },
    complete(element, opts = {}) {
      if (document.hidden) return;
      const habitKind = opts.habitKind || 'spark';
      const allDone = Boolean(opts.allDone);
      animate(element, 'complete');
      spawnHabitBurst(element, habitKind, 'complete', opts.color || '');
      if (allDone) spawnDayCelebration();
      playSample(habitKind, allDone);
      if (haptics.checked) window.AndroidRetiro?.haptic?.();
    },
    preview(element, habitKind = 'spark', opts = {}) {
      spawnHabitBurst(element, habitKind, 'complete', opts.color || '');
      playSample(habitKind, false);
    }
  };
})();
