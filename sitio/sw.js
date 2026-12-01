// Service worker del manual TITANS VET: guarda la página y los recursos para abrirla rápido y sin conexión.
// Los vídeos no se guardan (son pesados y se sirven por rangos); se reproducen siempre desde el servidor.
const CACHE = 'titans-vet-v7';
const BASE = ['./', './index.html', './manifest.webmanifest', './vendor/three.min.js', './media/animal_caballo.js', './media/animal_perro.js', './media/app/icono-192.png', './media/app/icono-512.png'];
// Solo se guarda una respuesta válida: correcta y que no sea una página HTML servida en lugar de otro archivo
const valida = (u, res) => res && res.ok && !(/\.(js|png|jpg|jpeg|webp|woff2?|webmanifest|json)$/i.test(u.pathname) && (res.headers.get('content-type') || '').includes('text/html'));
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(BASE.map(p => fetch(p, { cache: 'reload' }).then(res => { if (valida(new URL(p, location.href), res)) return c.put(p, res); }).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (/\/media\/(video|intro)\//.test(u.pathname) || r.headers.has('range')) return; // vídeos: directos del servidor
  const guardar = res => { if (valida(u, res) && (u.origin === location.origin || /fonts\.(googleapis|gstatic)\.com|jsdelivr/.test(u.host))) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)); } return res; };
  if (r.mode === 'navigate' || u.pathname.endsWith('/index.html') || /animal_|three\.min/.test(u.pathname)) {
    // la página y los modelos 3D: primero la red (siempre la última versión) y, sin conexión, la copia guardada
    e.respondWith(fetch(r).then(guardar).catch(() => caches.match(r).then(x => x || (r.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
    return;
  }
  // resto (imágenes, fuentes): primero la copia guardada y, si no está, la red
  e.respondWith(caches.match(r).then(x => x || fetch(r).then(guardar)));
});
