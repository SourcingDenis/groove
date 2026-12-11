export type Theme = 'dark' | 'light';
const KEY = 'groove.theme';

export function loadTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch { /* storage blocked */ }
  return 'dark';
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#d6d6d6' : '#1b1b1b');
  try { localStorage.setItem(KEY, t); } catch { /* ignore */ }
}
