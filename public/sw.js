// Guarda las pantallas en el celular para poder abrir la app sin señal.
// Los datos y las fotos (/api) no pasan por acá: los maneja la app.
const CACHE = 'medidores'

async function guardarApp() {
  const res = await fetch('/', { cache: 'no-cache' })
  if (!res.ok) return
  const html = await res.clone().text()
  const archivos = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1])
  const cache = await caches.open(CACHE)
  const faltan = []
  for (const archivo of archivos) if (!await cache.match(archivo)) faltan.push(archivo)
  await cache.addAll(faltan)
  await cache.put('/', res)
  // Limpia los archivos de versiones anteriores.
  for (const pedido of await cache.keys()) {
    const { pathname } = new URL(pedido.url)
    if (pathname !== '/' && !archivos.includes(pathname)) await cache.delete(pedido)
  }
}

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(guardarApp()) })
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return

  if (e.request.mode === 'navigate') {
    // Con señal, la última versión; si en 3 segundos no llega, la guardada.
    e.waitUntil(guardarApp().catch(() => {}))
    e.respondWith(
      fetch(e.request, { signal: AbortSignal.timeout(3000) })
        .catch(async () => (await caches.match('/')) ?? Response.error()),
    )
    return
  }
  e.respondWith(caches.match(e.request).then((guardado) => guardado ?? fetch(e.request)))
})
