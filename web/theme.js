(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const styleKey = 'monk.style';
  const modeKey = 'monk.theme'; // Preserve the mode chosen in earlier versions.
  const styles = ['pixel', 'orbit', 'brisa', 'kintsugi', 'monk', 'prism', 'glass'];
  const modes = ['light', 'dark'];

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
    if (document.readyState === 'loading') return;

    const computed = getComputedStyle(root);
    const paper = computed.getPropertyValue('--paper').trim();
    const surface = computed.getPropertyValue('--surface').trim();
    const accent = computed.getPropertyValue('--accent').trim();
    const ink = computed.getPropertyValue('--ink').trim();
    document.querySelector('meta[name="theme-color"]').content = paper;
    for (const choice of document.querySelectorAll('#appearance input[type="radio"]')) {
      const selected = choice.name === 'style' ? root.dataset.style : (explicit ? mode : 'system');
      choice.checked = choice.value === selected;
    }
    const isDarkSurface = root.dataset.theme === 'dark' || root.dataset.style === 'monk';
    window.AndroidRetiro?.appearance?.(isDarkSurface, paper);
    window.AndroidRetiro?.widgetTheme?.(root.dataset.style, isDarkSurface, surface, accent, ink);
    window.MacRetiro?.appearance?.(root.dataset.style === 'monk' ? 'dark' : (explicit ? mode : 'system'));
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
      const {name, value} = event.target;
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
  system.addEventListener('change', apply);
})();
