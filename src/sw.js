// Bewaart het hele spel op het toestel. Elk bestand staat in de opslag onder zijn controlegetal
const FILES = __FILES__
// skins en andere maps dan de eerste horen niet bij de eerste download; die komen op de achtergrond of zodra je ze nodig hebt
const later = f => (/^a\/[^/]+\//.test(f) && !f.startsWith('a/drydock9/')) || /^ui\/skin\/.*-f\.webp$/.test(f)
const CACHE = 'iron-orbit',
  root = new URL('./', self.location).href
const key = f => root + f + '?v=' + FILES[f]
self.addEventListener('install', e =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE)
      await Promise.all(
        Object.keys(FILES)
          .filter(f => !later(f))
          .map(async f => {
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
    caches.open(CACHE).then(async c => {
      const r = await c.match(key(f))
      if (r) return r
      const q = await fetch(root + f, { cache: 'no-cache' })
      if (q.ok) await c.put(key(f), q.clone())
      return q
    })
  )
})
// Rustig op de achtergrond: de andere maps een voor een ophalen, zodat ze ook zonder internet werken
self.addEventListener('message', e => {
  if (e.data !== 'maps') return
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE)
      for (const f of Object.keys(FILES).filter(f => later(f) && f.startsWith('a/') && !f.startsWith('a/skins/')))
        if (!(await c.match(key(f)))) {
          const r = await fetch(root + f, { cache: 'no-cache' })
          if (r.ok) await c.put(key(f), r)
        }
    })().catch(() => {})
  )
})
