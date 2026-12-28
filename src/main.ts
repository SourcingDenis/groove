import { mount } from 'svelte';
import './ui/app.css';
import Root from './ui/Root.svelte';
import { i18n, setLang } from './i18n.svelte';
import { catchReturn } from './connect/account.svelte';
import { initPwa } from './pwa/pwa';
import { applyTheme } from './ui/theme.svelte';
import { initAnalytics } from './analytics';

applyTheme();
// only sets <html lang>: a language guessed from the device is not stored, a chosen one already is
setLang(i18n.lang, false);
initPwa();
catchReturn(); // before the router reads the address
initAnalytics(); // after it: the address is clean of the sign-in's code
const target = document.getElementById('app')!;
target.replaceChildren(); // a beat's page comes with its words in it, for who runs no scripts (beats-plugin.ts)
mount(Root, { target });
