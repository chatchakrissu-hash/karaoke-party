// Makes the site installable and shows a proper page when there is no internet. It keeps nothing else:
// rooms, songs and pages always come fresh, so an installed app is never a version behind.
const CACHE = 'karaoke-1'                         // change the number when offline.html or its picture changes
const KEEP = ['/offline.html', '/art/empty-stage.webp']

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(KEEP.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())))

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
  await self.clients.claim()
})()))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(async () => (await caches.match('/offline.html')) ?? Response.error()))
  else if (KEEP.includes(url.pathname)) e.respondWith(fetch(e.request).catch(async () => (await caches.match(url.pathname)) ?? Response.error()))
})
