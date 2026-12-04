(() => {
  'use strict';

  const root = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const samples = {pixel:'pixel.wav', orbit:'orbit.wav', brisa:'brisa.wav'};
  const sound = document.querySelector('#feedback-sound');
  const effects = document.querySelector('#feedback-effects');
  const haptics = document.querySelector('#feedback-haptics');
  const volume = document.querySelector('#feedback-volume');
  const activeMotions = new Map();
  let audio;
  let lastSound = -Infinity;

  function stopSound() {
    if (audio) audio.pause();
  }

  function playSample() {
    const level = Number(volume.value) / 100;
    if (!sound.checked || !level || document.hidden) return;
    if (window.AndroidRetiro && !AndroidRetiro.canPlayFeedback?.()) return;
    const now = performance.now();
    if (now - lastSound < 250) return;
    lastSound = now;
    stopSound();
    const sample = samples[root.dataset.style] || samples.pixel;
    audio = new Audio('assets/feedback/' + sample);
    audio.volume = level;
    // Native media output supplies the device's routing, mute and master volume.
    void audio.play().catch(() => {});
  }

  function cancelMotion() {
    for (const animation of activeMotions.values()) animation.cancel();
    activeMotions.clear();
  }

  function animate(element, kind) {
    if (!element?.isConnected || !effects.checked || reducedMotion.matches || document.hidden) return;
    const styles = getComputedStyle(root);
    const duration = parseFloat(styles.getPropertyValue('--motion-' + kind));
    if (!Number.isFinite(duration) || duration <= 0) return;
    const curve = styles.getPropertyValue('--motion-curve').trim();
    const first = kind === 'enter' ? {transform:'translateY(2px)'} : {opacity:.92};
    if (kind === 'complete') {
      const transform = styles.getPropertyValue('--motion-confirm-from').trim();
      first.transform = transform;
    }
    const last = kind === 'enter' ? {transform:'none'} : {transform:'none', opacity:1};
    activeMotions.get(element)?.cancel();
    const animation = element.animate([first, last], {duration, easing:curve});
    activeMotions.set(element, animation);
    const clear = () => {
      if (activeMotions.get(element) === animation) activeMotions.delete(element);
    };
    animation.onfinish = clear;
    animation.oncancel = clear;
  }

  function updateLevel() {
    const label = volume.value + '%';
    document.querySelector('#feedback-level').textContent = label;
    volume.setAttribute('aria-valuetext', label);
    if (audio) audio.volume = Number(volume.value) / 100;
  }

  sound.checked = localStorage.getItem('monk.sound') === 'on';
  effects.checked = root.dataset.effects !== 'off';
  haptics.checked = localStorage.getItem('monk.haptics') !== 'off';
  const storedVolume = localStorage.getItem('monk.volume');
  const value = storedVolume === null ? 40 : Number(storedVolume);
  volume.value = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 40;
  updateLevel();
  document.querySelector('#feedback-haptics-row').hidden = !window.AndroidRetiro?.haptic;
  document.querySelector('#feedback-audio').hidden = !sound.checked;

  sound.addEventListener('change', () => {
    localStorage.setItem('monk.sound', sound.checked ? 'on' : 'off');
    document.querySelector('#feedback-audio').hidden = !sound.checked;
    if (sound.checked) playSample();
    else stopSound();
  });
  effects.addEventListener('change', () => {
    root.dataset.effects = effects.checked ? 'on' : 'off';
    localStorage.setItem('monk.effects', root.dataset.effects);
    if (!effects.checked) cancelMotion();
  });
  haptics.addEventListener('change', () => {
    localStorage.setItem('monk.haptics', haptics.checked ? 'on' : 'off');
    if (haptics.checked) window.AndroidRetiro?.haptic?.();
  });
  volume.addEventListener('input', updateLevel);
  volume.addEventListener('change', () => {
    localStorage.setItem('monk.volume', volume.value);
    playSample();
  });
  document.querySelector('#preview-sound').addEventListener('click', playSample);
  reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) cancelMotion(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopSound(); cancelMotion(); }
  });
  window.MonkFeedback = {
    enter(element) { animate(element, 'enter'); },
    complete(element) {
      if (document.hidden) return;
      animate(element, 'complete');
      playSample();
      if (haptics.checked) window.AndroidRetiro?.haptic?.();
    }
  };
})();
