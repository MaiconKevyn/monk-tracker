(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const styleKey = 'monk.style';
  const modeKey = 'monk.theme'; // Preserve the mode chosen in earlier versions.
  const styles = ['pixel', 'orbit', 'brisa'];
  const modes = ['light', 'dark'];

  function apply() {
    const style = localStorage.getItem(styleKey);
    const mode = localStorage.getItem(modeKey);
    const explicit = modes.includes(mode);
    const systemDark = window.AndroidRetiro?.systemDark?.() ?? system.matches;
    const root = document.documentElement;
    root.dataset.style = styles.includes(style) ? style : 'pixel';
    root.dataset.theme = explicit ? mode : (systemDark ? 'dark' : 'light');
    root.dataset.effects = localStorage.getItem('monk.effects') === 'off' ? 'off' : 'on';
    if (document.readyState === 'loading') return;

    const paper = getComputedStyle(root).getPropertyValue('--paper').trim();
    document.querySelector('meta[name="theme-color"]').content = paper;
    for (const choice of document.querySelectorAll('#appearance input[type="radio"]')) {
      const selected = choice.name === 'style' ? root.dataset.style : (explicit ? mode : 'system');
      choice.checked = choice.value === selected;
    }
    window.AndroidRetiro?.appearance?.(root.dataset.theme === 'dark', paper);
    window.MacRetiro?.appearance?.(explicit ? mode : 'system');
  }

  apply();
  document.addEventListener('DOMContentLoaded', () => {
    const dialog = document.querySelector('#appearance');
    document.querySelector('#open-appearance').addEventListener('click', () => {
      dialog.showModal();
      dialog.querySelector('input[name="style"]:checked').focus();
    });
    document.querySelector('#close-appearance').addEventListener('click', () => dialog.close());
    dialog.addEventListener('change', event => {
      const {name, value} = event.target;
      if (name === 'style' && styles.includes(value)) localStorage.setItem(styleKey, value);
      if (name === 'theme') {
        if (modes.includes(value)) localStorage.setItem(modeKey, value);
        else localStorage.removeItem(modeKey);
      }
      if (name === 'theme' || name === 'style') apply();
    });
    apply();
  });
  system.addEventListener('change', apply);
})();
