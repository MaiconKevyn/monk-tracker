(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const styleKey = 'monk.style';
  const modeKey = 'monk.theme'; // Preserve the mode chosen in earlier versions.
  const accentKey = 'monk.accent';
  const layoutKey = 'monk.layout';
  const completedBottomKey = 'monk.completedBottom';
  const styles = ['prism', 'glass', 'studio'];
  const modes = ['light', 'dark'];
  const accents = ['blue', 'teal', 'green', 'amber', 'orange', 'rose', 'violet', 'red', 'coral', 'gold', 'mint', 'indigo'];
  const layouts = ['list', 'grid', 'compact'];

  function savePreference(key, value) {
    const error = document.querySelector('#preference-error');
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      const message = 'Não foi possível salvar a preferência. Tente novamente.';
      if (document.querySelector('#appearance').open) {
        error.textContent = message;
        error.hidden = false;
        error.scrollIntoView({block:'nearest'});
      } else window.toast?.(message);
      syncAppearanceInputs();
      return false;
    }
    error.hidden = true;
    return true;
  }
  window.saveMonkPreference = savePreference;

  function getLayout() {
    const saved = localStorage.getItem(layoutKey);
    if (layouts.includes(saved)) return saved;
    const legacy = localStorage.getItem('monk.studioLayout') || localStorage.getItem('monk.glassLayout') || localStorage.getItem('monk.prismLayout');
    if (layouts.includes(legacy)) return legacy;
    return 'list';
  }
  function setLayout(value) {
    if (!layouts.includes(value)) return;
    if (!savePreference(layoutKey, value)) return;
    document.documentElement.dataset.layout = value;
    syncAppearanceInputs();
    window.dispatchEvent(new CustomEvent('monk-prefs-change', {detail: {layout: value}}));
  }
  function getCompletedBottom() {
    return localStorage.getItem(completedBottomKey) === 'on';
  }
  function setCompletedBottom(enabled) {
    if (!savePreference(completedBottomKey, enabled ? 'on' : 'off')) return;
    syncAppearanceInputs();
    window.dispatchEvent(new CustomEvent('monk-prefs-change', {detail: {completedBottom: Boolean(enabled)}}));
  }
  window.getMonkLayout = getLayout;
  window.setMonkLayout = setLayout;
  window.getMonkCompletedBottom = getCompletedBottom;
  window.setMonkCompletedBottom = setCompletedBottom;

  function syncAppearanceInputs() {
    if (document.readyState === 'loading') return;
    const root = document.documentElement;
    const mode = localStorage.getItem(modeKey);
    const explicit = modes.includes(mode);
    const accent = root.dataset.accent || '';
    const layout = getLayout();
    for (const choice of document.querySelectorAll('#appearance input[type="radio"]')) {
      const selected = choice.name === 'style' ? root.dataset.style
        : choice.name === 'accent' ? accent
        : choice.name === 'layout' ? layout
        : (explicit ? mode : 'system');
      choice.checked = choice.value === selected;
    }
    const bottomBox = document.querySelector('#pref-completed-bottom');
    if (bottomBox) bottomBox.checked = getCompletedBottom();
    const accentLabel = document.querySelector('#appearance [data-accent-label]');
    const checkedAccent = document.querySelector('#appearance input[name="accent"]:checked');
    if (accentLabel && checkedAccent) accentLabel.textContent = checkedAccent.getAttribute('aria-label') || 'Do tema';
  }

  function syncThemeSheets(activeStyle) {
    for (const link of document.querySelectorAll('link[data-theme-sheet]')) {
      if (link.sheet) link.sheet.disabled = link.dataset.themeSheet !== activeStyle;
    }
  }

  function apply() {
    let style = localStorage.getItem(styleKey);
    if (!styles.includes(style)) {
      style = 'prism';
      localStorage.setItem(styleKey, style);
    }
    const mode = localStorage.getItem(modeKey);
    const explicit = modes.includes(mode);
    const systemDark = window.AndroidRetiro?.systemDark?.() ?? system.matches;
    const root = document.documentElement;
    root.dataset.style = style;
    root.dataset.theme = explicit ? mode : (systemDark ? 'dark' : 'light');
    root.dataset.effects = localStorage.getItem('monk.effects') === 'off' ? 'off' : 'on';
    root.dataset.layout = getLayout();
    const accentPref = localStorage.getItem(accentKey);
    if (accents.includes(accentPref)) root.dataset.accent = accentPref;
    else delete root.dataset.accent;
    if (document.readyState === 'loading') return;

    syncThemeSheets(root.dataset.style);
    const computed = getComputedStyle(root);
    const paper = computed.getPropertyValue('--paper').trim();
    const surface = computed.getPropertyValue('--surface').trim();
    const accent = computed.getPropertyValue('--accent').trim();
    const ink = computed.getPropertyValue('--ink').trim();
    document.querySelector('meta[name="theme-color"]').content = paper;
    syncAppearanceInputs();
    const isDarkSurface = root.dataset.theme === 'dark';
    const selectedMode = explicit ? mode : 'system';
    window.AndroidRetiro?.appearance?.(isDarkSurface, paper);
    window.AndroidRetiro?.widgetTheme?.(root.dataset.style, selectedMode, isDarkSurface, surface, accent, ink);
    window.MacRetiro?.appearance?.(selectedMode);
  }

  apply();
  document.addEventListener('DOMContentLoaded', () => {
    const dialog = document.querySelector('#appearance');
    const title = document.querySelector('#appearance-title');
    const done = document.querySelector('#close-appearance');
    const error = document.querySelector('#preference-error');
    const widgetLink = document.querySelector('[data-panel-link="widgets"]');
    let returnLink = null;

    function showPanel(name, focus) {
      for (const panel of dialog.querySelectorAll('[data-panel]')) {
        panel.hidden = panel.dataset.panel !== name;
        if (!panel.hidden) title.textContent = panel.dataset.title;
      }
      error.hidden = true;
      done.textContent = returnLink ? 'Voltar à aparência' : 'Concluir';
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
      if (focus) focus.focus();
      else if (name === 'feedback') document.querySelector('#feedback-sound').focus({preventScroll:true});
      else title.focus({preventScroll:true});
    }

    window.openMonkAppearance = (name = 'appearance') => {
      widgetLink.hidden = !window.AndroidRetiro?.canPinWidget?.();
      if (name === 'widgets' && widgetLink.hidden) name = 'appearance';
      returnLink = null;
      dialog.dataset.origin = name;
      showPanel(name, name === 'appearance' && dialog.querySelector('input[name="style"]:checked'));
    };
    function goBack() {
      if (!returnLink) return false;
      const link = returnLink;
      returnLink = null;
      showPanel('appearance', link);
      return true;
    }
    window.dismissMonkAppearance = () => {
      if (!goBack()) dialog.close();
    };
    dialog.addEventListener('cancel', event => {
      if (goBack()) event.preventDefault();
    });
    done?.addEventListener('click', window.dismissMonkAppearance);
    document.querySelector('#close-appearance-x')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('change', event => {
      const {name, value, id, checked} = event.target;
      if (name === 'style' && styles.includes(value)) {
        if (!savePreference(styleKey, value)) return;
        apply();
        window.dispatchEvent(new CustomEvent('monk-style-change', {detail: value}));
        window.MonkFeedback?.preview?.(event.target.closest('label'), 'spark');
        return;
      }
      if (name === 'theme') {
        if (!savePreference(modeKey, modes.includes(value) ? value : null)) return;
        apply();
        return;
      }
      if (name === 'accent') {
        if (!savePreference(accentKey, accents.includes(value) ? value : null)) return;
        apply();
        window.MonkFeedback?.preview?.(event.target.closest('label'), 'spark', {
          color: value ? getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() : ''
        });
        return;
      }
      if (name === 'layout' && layouts.includes(value)) {
        setLayout(value);
        return;
      }
      if (id === 'pref-completed-bottom') {
        setCompletedBottom(checked);
      }
    });
    dialog.addEventListener('click', event => {
      const link = event.target.closest('[data-panel-link]');
      if (link) {
        returnLink = link;
        showPanel(link.dataset.panelLink);
        return;
      }
      const pinBtn = event.target.closest('[data-pin-widget]');
      if (!pinBtn) return;
      const kind = pinBtn.dataset.pinWidget;
      window.AndroidRetiro?.pinWidget?.(kind);
    });
    apply();
  });
  window.addEventListener('load', () => syncThemeSheets(document.documentElement.dataset.style), {once: true});
  system.addEventListener('change', apply);
})();
