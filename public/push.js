// Part of sw.js (see vite.config.js): shows the notifications sent by notify/Code.gs, also when the app is closed,
// and the number of new ones on the app's icon. The number is kept in a cache, the one place both this file and the app can reach.
const UNREAD = 'np-unread' // also in src/data/unread.js
let last = Promise.resolve() // one at a time, or two that come together count as one

async function count() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (!self.navigator.setAppBadge || windows.some((w) => w.visibilityState === 'visible')) return
  const cache = await caches.open(UNREAD)
  const kept = await cache.match('count')
  const n = Number(kept ? await kept.text() : 0) + 1
  await cache.put('count', new Response(String(n)))
  await self.navigator.setAppBadge(n)
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data.json().data ?? {}
  } catch { /* a message of another kind still has to show something */ }
  last = last.then(count).catch(() => {}) // the number is an extra: without it the notification still shows
  event.waitUntil(Promise.all([last, self.registration.showNotification(data.title || 'SCAS Residential', {
    body: data.body || 'Open the app to see what is new.',
    icon: 'icon-192.png',
    tag: data.tag || 'daily', // today's takes the place of yesterday's
    renotify: true,
    data: { link: data.link },
  })]))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = event.notification.data?.link
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => {
    const app = open.find((c) => c.url.startsWith(self.registration.scope))
    if (!app) return self.clients.openWindow(self.registration.scope + (link ? '?open=' + encodeURIComponent(link) : ''))
    if (link) app.postMessage({ open: link })
    return app.focus()
  }))
})
