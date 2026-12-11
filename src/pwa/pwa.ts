/** Offline support, install prompt and screen wake lock. Everything here is optional: it does nothing where the browser lacks the API. */

export interface PwaState {
  /** a new version is downloaded and waiting */
  update: boolean;
  /** the browser offered an install prompt (Android, desktop Chrome/Edge) */
  canInstall: boolean;
  /** running as an installed app */
  installed: boolean;
}

type Listener = (s: PwaState) => void;
interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

const state: PwaState = { update: false, canInstall: false, installed: false };
const listeners = new Set<Listener>();
let waiting: ServiceWorker | null = null;
let installEvent: InstallPrompt | null = null;
let updating = false;

function emit() { listeners.forEach((l) => l({ ...state })); }

export function onPwa(l: Listener): () => void {
  listeners.add(l);
  l({ ...state });
  return () => listeners.delete(l);
}

export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function initPwa() {
  state.installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e as InstallPrompt;
    state.canInstall = true;
    emit();
  });
  addEventListener('appinstalled', () => {
    installEvent = null;
    state.canInstall = false;
    state.installed = true;
    emit();
  });

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // reload only after the user asked for the update; the first install's clients.claim() also fires this
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updating) return;
    updating = false;
    location.reload();
  });
  void navigator.serviceWorker.register('./sw.js').then((reg) => {
    const offer = (w: ServiceWorker | null) => {
      // only an update if a worker already controls the page; the very first install is silent
      if (!w || !navigator.serviceWorker.controller) return;
      waiting = w;
      state.update = true;
      emit();
    };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    // look for a new version whenever the app comes back to the foreground
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => {}); });
  }).catch(() => {});
}

export function applyUpdate() {
  updating = true;
  waiting?.postMessage('skip-waiting');
}

export async function install(): Promise<boolean> {
  if (!installEvent) return false;
  await installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  installEvent = null;
  state.canInstall = false;
  emit();
  return outcome === 'accepted';
}

// --- wake lock: keep the screen on while the music plays ---
interface Sentinel { release(): Promise<void> }
let lock: Sentinel | null = null;
let wanted = false;

async function acquire() {
  const wl = (navigator as { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } }).wakeLock;
  if (!wl || lock || document.visibilityState !== 'visible') return;
  try { lock = await wl.request('screen'); } catch { lock = null; }
}

if (typeof document !== 'undefined') {
  // the browser drops the lock when the page is hidden; take it back on return
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wanted) { lock = null; void acquire(); }
  });
}

export function keepAwake(on: boolean) {
  wanted = on;
  if (on) void acquire();
  else { void lock?.release().catch(() => {}); lock = null; }
}
