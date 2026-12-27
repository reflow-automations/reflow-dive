/**
 * Shows a page of its own when the computer cannot be reached. Without it the app on the phone shows
 * only its logo, and nobody knows why. It keeps nothing else: no picture, no words, no answers.
 */
const KEEP = 'dive-2'
const FILES = ['/offline.html', '/offline.js', '/style.css', '/icon.svg']
/** The last page did not come, so its parts will not either. */
let away = false

self.addEventListener('install', (event) => event.waitUntil(caches.open(KEEP).then((kept) => kept.addAll(FILES)).then(() => self.skipWaiting())))
self.addEventListener('activate', (event) => event.waitUntil(caches.keys().then((all) => Promise.all(all.filter((name) => name !== KEEP).map((name) => caches.delete(name)))).then(() => self.clients.claim())))

async function page(url) {
  // Outside, a request can hang for minutes without failing.
  const reply = await fetch(url, { signal: AbortSignal.timeout(6000) }).catch(() => null)
  // 502 comes from Tailscale: the computer is on, and Reflow Dive does not run.
  away = !reply || reply.status >= 500
  return away ? caches.match('/offline.html') : reply
}
async function part(request, path) {
  const kept = await caches.match(path)
  if (away && kept) return kept
  return fetch(request).catch(() => kept ?? Response.error())
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== self.location.origin) return
  if (request.mode === 'navigate') event.respondWith(page(request.url))
  else if (FILES.includes(pathname)) event.respondWith(part(request, pathname))
})
