// Bewaart het hele spel op het toestel. Elk bestand staat in de opslag onder zijn controlegetal
const FILES = __FILES__
const CACHE = 'iron-orbit',
  root = new URL('./', self.location).href
const key = f => root + f + '?v=' + FILES[f]
self.addEventListener('install', e =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE)
      await Promise.all(
        Object.keys(FILES).map(async f => {
          if (await c.match(key(f))) return
          const r = await fetch(root + f, { cache: 'no-cache' })
          if (!r.ok) throw new Error(f + ' ' + r.status)
          await c.put(key(f), r)
        })
      )
      await self.skipWaiting()
    })()
  )
)
self.addEventListener('activate', e =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE),
        keep = new Set(Object.keys(FILES).map(key))
      for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r)
      await self.clients.claim()
    })()
  )
)
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || !u.href.startsWith(root)) return
  const f = e.request.mode === 'navigate' ? 'index.html' : u.href.slice(root.length).split(/[?#]/)[0]
  if (!(f in FILES)) return
  e.respondWith(
    caches
      .open(CACHE)
      .then(c => c.match(key(f)))
      .then(r => r ?? fetch(e.request))
  )
})
