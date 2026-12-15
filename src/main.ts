import { mount } from 'svelte';
import './ui/app.css';
import Root from './ui/Root.svelte';
import { i18n, setLang } from './i18n.svelte';
import { initPwa } from './pwa/pwa';
import { applyTheme, loadTheme } from './ui/theme';

applyTheme(loadTheme());
setLang(i18n.lang);
initPwa();
mount(Root, { target: document.getElementById('app')! });
