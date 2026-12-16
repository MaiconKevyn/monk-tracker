'use strict';
(() => {
  const bridge = window.AndroidRetiro || window.MacRetiro;
  if (!bridge?.updateApp) return;
  const play = !!bridge.playBuild?.();
  const notice = document.querySelector('#update-notice');
  const message = document.querySelector('#update-message');
  const action = document.querySelector('#update-action');
  const later = document.querySelector('#update-later');
  const store = play ? 'Abrir Play Store' : 'Abrir GitHub';
  const options = {
    available: ['Atualização disponível', 'Atualizar agora', 'start'],
    store: ['Atualização disponível', store, 'store'],
    downloading: ['Baixando atualização…'],
    ready: ['Atualização pronta', 'Reiniciar e atualizar', 'install'],
    installing: ['Instalando atualização…'],
    error: ['Não foi possível atualizar agora.', store, 'store']
  };
  let current = '', manual = false, timer, checked = 0;
  const key = 'monk.deferredUpdate';

  function releaseStatus(tag) {
    const version = bridge.appVersion();
    if (!/^v\d+\.\d+\.\d+$/.test(tag) || !/^\d+\.\d+\.\d+$/.test(version)) return 'error';
    const installed = version.split('.').map(Number);
    const latest = tag.slice(1).split('.').map(Number);
    const index = latest.findIndex((n,i) => n !== installed[i]);
    return index >= 0 && latest[index] > installed[index] ? 'available' : 'current';
  }

  function defer() {
    notice.hidden = true;
    try { localStorage.setItem(key, JSON.stringify({id:current, until:Date.now()+86400000})); }
    catch { /* The current banner is still dismissed. */ }
  }

  function receive(status, version = '') {
    clearTimeout(timer);
    const requested = manual;
    manual = false;
    action.disabled = false;
    if (status === 'release') status = releaseStatus(version);
    if (status === 'cancelled') { current = 'available:' + version; defer(); return; }
    if (status === 'error' && !requested && !current.startsWith('downloading:') &&
        !current.startsWith('installing:')) return;
    if (status === 'current') {
      current = '';
      notice.hidden = true;
      if (requested) toast('O Monk já está atualizado.');
      return;
    }
    if (!options[status]) return;
    current = status + ':' + version;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* optional */ }
    const [title, label, command] = options[status];
    message.textContent = title;
    action.hidden = !command;
    action.textContent = label || '';
    action.onclick = command ? () => send(command, true) : null;
    notice.hidden = !requested && saved?.id === current && saved.until > Date.now();
    if (requested) {
      toast('');
      notice.scrollIntoView({block:'nearest'});
    }
  }

  async function send(command, requested) {
    manual = requested;
    clearTimeout(timer);
    action.disabled = true;
    timer = setTimeout(() => receive('error'), 15000);
    try {
      const result = await bridge.updateApp(command);
      if (window.MacRetiro && command === 'check') receive('release',result);
      if (command === 'store' || (!play && command === 'start')) {
        clearTimeout(timer);
        action.disabled = manual = false;
      }
    } catch { receive('error'); }
  }

  function check(requested = false) {
    if (!requested && !play && Date.now()-checked < 3600000) return;
    checked = Date.now();
    if (requested) toast('Verificando atualizações…');
    void send('check', requested);
  }

  later.onclick = defer;
  window.MonkUpdates = {check, receive};
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  check();
})();
