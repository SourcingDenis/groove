export type Theme = 'dark' | 'light';
const KEY = 'groove.theme';

function loadTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch { /* storage blocked */ }
  return 'dark';
}

/** The chosen theme. A canvas takes its colours when it is drawn: reading `theme.now` in that effect draws it again after a change. */
export const theme = $state({ now: loadTheme() });

export function applyTheme(t = theme.now) {
  theme.now = t;
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#dfe0e2' : '#111214');
  try { localStorage.setItem(KEY, t); } catch { /* ignore */ }
}
