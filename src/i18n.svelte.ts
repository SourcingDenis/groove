import { UK } from './lang/uk';

export type Lang = 'en' | 'uk';
const KEY = 'groove.lang';

function initial(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'uk' || v === 'en') return v;
  } catch { /* no storage: English */ }
  return 'en';
}

/** The interface language; reading `i18n.lang` (or calling `t`) inside a component re-renders it when it changes. */
export const i18n = $state({ lang: initial() });

export function setLang(lang: Lang) {
  i18n.lang = lang;
  try { localStorage.setItem(KEY, lang); } catch { /* ignore */ }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

/** English is the source text; the Ukrainian table maps it. `{name}` placeholders are filled from `vars`. */
export function tl(en: string, vars?: Record<string, string | number>): string {
  let s = i18n.lang === 'uk' ? (UK[en] ?? en) : en;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
  return s;
}
