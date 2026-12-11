import { mount } from 'svelte';
import './ui/app.css';
import App from './ui/App.svelte';
import { initPwa } from './pwa/pwa';
import { applyTheme, loadTheme } from './ui/theme';

applyTheme(loadTheme());
initPwa();
mount(App, { target: document.getElementById('app')! });
