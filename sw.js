const SHELL_CACHE = 'code-translator-shell-v3';
const SHELL_FILES = [
  './', './index.html', './styles.css', './app.js', './engine-manager.js', './zip.js',
  './engines/manifest.json', './manifest.webmanifest', './icons/icon.svg'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('code-translator-shell-') && key !== SHELL_CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      const copy = response.clone();
      caches.open(SHELL_CACHE).then(cache => cache.put(new URL('./index.html', self.registration.scope).href, copy));
      return response;
    }).catch(async () => (await caches.match(new URL('./index.html', self.registration.scope).href)) || Response.error()));
    return;
  }
  event.respondWith(caches.match(request).then(cached => {
    if (cached) return cached;
    return fetch(request).then(response => {
      if (response.ok && /\.(js|css|json|svg|webmanifest)$/.test(url.pathname)) {
        const copy = response.clone();
        caches.open(SHELL_CACHE).then(cache => cache.put(request, copy));
      }
      return response;
    });
  }));
});
