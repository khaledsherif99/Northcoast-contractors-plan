// Part of sw.js (see vite.config.js): shows the daily notification, also when the app is closed. Sent by notify/Code.gs.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data.json().data ?? {}
  } catch { /* a message of another kind still has to show something */ }
  event.waitUntil(self.registration.showNotification(data.title || 'SCAS Residential', {
    body: data.body || 'Open the app to see what is late or due.',
    icon: 'icon-192.png',
    tag: 'daily', // today's takes the place of yesterday's
    renotify: true,
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => {
    const app = open.find((c) => c.url.startsWith(self.registration.scope))
    return app ? app.focus() : self.clients.openWindow(self.registration.scope)
  }))
})
