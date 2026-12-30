/* sw.js — permite abrir o painel sem internet. Sempre tenta a versão nova primeiro.
   Só guarda os arquivos do próprio site; nenhuma resposta do banco é armazenada aqui. */
const CACHE = 'painel-v4';
const FILES = ['./', 'index.html', 'styles.css', 'config.js', 'database.js', 'auth.js', 'sync.js', 'seed.js', 'analytics.js', 'charts.js', 'export.js', 'body.js', 'energy.js', 'ui-energia.js', 'ui-corpo.js', 'app.js', 'ui-treino.js', 'ui-alimentacao.js', 'cloud.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
