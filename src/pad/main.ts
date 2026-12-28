// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The pages Groove Link serves, in one file: the controller on a phone (`/pad`), and on the computer the code the phone scans
 * (`/`). Built by `vite.pad.config.ts` into the program.
 */
import { mount } from 'svelte';
import '../ui/app.css';
import { i18n } from '../i18n.svelte';
import Computer from './Computer.svelte';
import Controller from './Controller.svelte';

document.documentElement.lang = i18n.lang;
mount(location.pathname.startsWith('/pad') ? Controller : Computer, { target: document.getElementById('app')! });
