import { UK } from './lang/uk';

export type Lang = 'en' | 'uk';
const KEY = 'groove.lang';

/**
 * The language for a device that has not picked one: the first of its preferred languages we can serve.
 * Ukrainian and Russian speakers get Ukrainian (there is no Russian text); anything else falls back to English.
 */
export function detectLang(preferred: readonly string[] | null | undefined): Lang {
  for (const tag of preferred ?? []) {
    const primary = String(tag).toLowerCase().split(/[-_]/)[0];
    if (primary === 'uk' || primary === 'ru') return 'uk';
    if (primary === 'en') return 'en';
  }
  return 'en';
}

function initial(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'uk' || v === 'en') return v;
  } catch { /* no storage: use the device's language */ }
  if (typeof navigator === 'undefined') return 'en';
  return detectLang(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

/** The interface language; reading `i18n.lang` (or calling `t`) inside a component re-renders it when it changes. */
export const i18n = $state({ lang: initial() });

/**
 * Switches the language. A person's choice is remembered; the language guessed from the device is not
 * (`remember = false`), so a wrong guess never sticks and a changed system language is followed.
 */
export function setLang(lang: Lang, remember = true) {
  i18n.lang = lang;
  if (remember) {
    try { localStorage.setItem(KEY, lang); } catch { /* ignore */ }
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

/** English is the source text; the Ukrainian table maps it. `{name}` placeholders are filled from `vars`. */
export function tl(en: string, vars?: Record<string, string | number>): string {
  // own keys only: a track a person named "constructor" must not come back as a function
  let s = i18n.lang === 'uk' && Object.prototype.hasOwnProperty.call(UK, en) ? UK[en] : en;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
  return s;
}

/** A length in bars, in words. */
export const barsText = (n: number): string => (n === 1 ? tl('1 bar') : n === 2 ? tl('2 bars') : n === 4 ? tl('4 bars') : tl('{n} bars', { n }));
