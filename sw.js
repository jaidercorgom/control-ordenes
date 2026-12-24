/* Permite abrir la app sin internet. Los datos no pasan por aquí. */
const C = 'ordenes-v6', PROPIOS = ['./', 'motor.js', 'google-codigo.txt', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png'];
const cdn = 'https://cdnjs.cloudflare.com/ajax/libs/', AJENOS = [cdn + 'xlsx/0.18.5/xlsx.full.min.js', cdn + 'jszip/3.10.1/jszip.min.js', cdn + 'jspdf/2.5.1/jspdf.umd.min.js', cdn + 'qrcodejs/1.0.0/qrcode.min.js', 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Sora:wght@600;700&display=swap'];
const SITIOS = ['https://cdnjs.cloudflare.com', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
self.addEventListener('install', e => e.waitUntil((async () => { const c = await caches.open(C); await c.addAll(PROPIOS); await Promise.allSettled(AJENOS.map(u => c.add(u))); self.skipWaiting(); })()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('ordenes-') && k !== C) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(L => L[0] ? L[0].focus() : self.clients.openWindow('./'))); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET') return;
  if (SITIOS.includes(u.origin)) { e.respondWith((async () => { const c = await caches.open(C), g = await c.match(r.url); if (g) return g; const f = await fetch(r); if (f.ok || f.type === 'opaque') c.put(r.url, f.clone()); return f; })()); return; }
  const base = new URL('./', self.location).href; if (u.origin !== self.location.origin || !r.url.startsWith(base)) return;
  const k = r.mode === 'navigate' ? './' : r.url, propio = r.mode === 'navigate' || PROPIOS.some(p => new URL(p, base).href === r.url); if (!propio) return;
  /* primero lo más nuevo; si internet falla o tarda, lo guardado */
  e.respondWith((async () => { const c = await caches.open(C), red = fetch(r).then(f => { if (f.ok) c.put(k, f.clone()); return f; }), g = await c.match(k); if (!g) return red; return Promise.race([red.catch(() => g), new Promise(ok => setTimeout(() => ok(g), 4000))]); })());
});
