// Service worker, filled in at build time by sw-plugin.ts. Plain JS: it is copied, not bundled.
const VERSION = __VERSION__;
const FILES = __FILES__;
const CACHE = 'groove-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('groove-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // the page itself: fresh when online, cached when not. A beat's page and /make/ are not cached: the root shows the same
    const shared = /\/s\/(?:index\.html)?$/.test(new URL(req.url).pathname) && new URL(req.url).searchParams.get('b');
    const own = shared ? ['', 's/' + encodeURIComponent(shared) + '/'] : /\/(make\/|b\/(?:[a-z0-9-]+\/)?)(?:index\.html)?$/.exec(new URL(req.url).pathname);
    event.respondWith(
      fetch(req).catch(() => own ? Response.redirect(new URL('./#/' + own[1].slice(0, -1), self.registration.scope).href) : caches.open(CACHE).then((c) => c.match('./')).then((r) => r || Response.error())),
    );
    return;
  }
  // hashed assets and icons never change under the same name: cache first.
  // ignoreVary: a module script asks with an Origin header the precache request did not have
  event.respondWith(caches.match(req, { ignoreVary: true, ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
