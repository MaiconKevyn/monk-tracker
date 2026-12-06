(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const styleKey = 'monk.style';
  const modeKey = 'monk.theme'; // Preserve the mode chosen in earlier versions.
  const accentKey = 'monk.accent';
  const layoutKey = 'monk.layout';
  const completedBottomKey = 'monk.completedBottom';
  const styles = ['pixel', 'orbit', 'brisa', 'kintsugi', 'monk', 'prism', 'glass', 'studio'];
  const modes = ['light', 'dark'];
  const accents = ['blue', 'teal', 'green', 'amber', 'orange', 'rose', 'violet', 'red', 'coral', 'gold', 'mint', 'indigo'];
  const layouts = ['list', 'grid', 'compact'];

  function getLayout() {
    const saved = localStorage.getItem(layoutKey);
    if (layouts.includes(saved)) return saved;
    const legacy = localStorage.getItem('monk.studioLayout') || localStorage.getItem('monk.glassLayout') || localStorage.getItem('monk.prismLayout');
    if (layouts.includes(legacy)) return legacy;
    return 'list';
  }
  function setLayout(value) {
    if (!layouts.includes(value)) return;
    localStorage.setItem(layoutKey, value);
    document.documentElement.dataset.layout = value;
    syncAppearanceInputs();
    window.dispatchEvent(new CustomEvent('monk-prefs-change', {detail: {layout: value}}));
  }
  function getCompletedBottom() {
    return localStorage.getItem(completedBottomKey) === 'on';
  }
  function setCompletedBottom(enabled) {
    localStorage.setItem(completedBottomKey, enabled ? 'on' : 'off');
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
    if (style === 'aurora') {
      style = 'monk';
      localStorage.setItem(styleKey, style);
    }
    const mode = localStorage.getItem(modeKey);
    const explicit = modes.includes(mode);
    const systemDark = window.AndroidRetiro?.systemDark?.() ?? system.matches;
    const root = document.documentElement;
    root.dataset.style = styles.includes(style) ? style : 'pixel';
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
    const isDarkSurface = root.dataset.theme === 'dark' || root.dataset.style === 'monk';
    const selectedMode = explicit ? mode : 'system';
    window.AndroidRetiro?.appearance?.(isDarkSurface, paper);
    window.AndroidRetiro?.widgetTheme?.(root.dataset.style, selectedMode, isDarkSurface, surface, accent, ink);
    window.MacRetiro?.appearance?.(root.dataset.style === 'monk' ? 'dark' : selectedMode);
  }

  apply();
  document.addEventListener('DOMContentLoaded', () => {
    const dialog = document.querySelector('#appearance');
    if (window.AndroidRetiro) {
      const advanced = document.createElement('details');
      const summary = document.createElement('summary');
      const widgets = dialog.querySelector('#android-widgets-box');
      summary.textContent = window.AndroidRetiro.canPinWidget?.() ? 'Sons, efeitos e widgets' : 'Sons e efeitos';
      const effects = dialog.querySelector('.feedback-options');
      effects.before(advanced);
      advanced.append(summary, effects, widgets);
    }
    window.openMonkAppearance = () => {
      const widgetBox = document.querySelector('#android-widgets-box');
      if (widgetBox) widgetBox.hidden = !window.AndroidRetiro?.canPinWidget?.();
      dialog.showModal();
      dialog.querySelector('input[name="style"]:checked')?.focus();
    };
    document.querySelector('#close-appearance')?.addEventListener('click', () => dialog.close());
    document.querySelector('#close-appearance-x')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('change', event => {
      const {name, value, id, checked} = event.target;
      if (name === 'style' && styles.includes(value)) {
        localStorage.setItem(styleKey, value);
        apply();
        window.dispatchEvent(new CustomEvent('monk-style-change', {detail: value}));
        window.MonkFeedback?.preview?.(event.target.closest('label'), 'spark');
        return;
      }
      if (name === 'theme') {
        if (modes.includes(value)) localStorage.setItem(modeKey, value);
        else localStorage.removeItem(modeKey);
        apply();
        return;
      }
      if (name === 'accent') {
        if (accents.includes(value)) localStorage.setItem(accentKey, value);
        else localStorage.removeItem(accentKey);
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
