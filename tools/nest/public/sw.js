// Nest service worker: makes Nest installable and shows phone notices
// (item_178). No offline cache yet; every request goes to the network, and
// /api/* must never be cached (item_167).
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})

// Core sends {kind, title, tag, url, count?}. The notice only opens Nest:
// approvals are answered on the screen, never from the notification.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'Nest needs you'
  event.waitUntil(
    self.registration.showNotification(title, {
      tag: data.tag || data.kind || 'nest',
      renotify: true,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url || '/inbox' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/inbox', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ('navigate' in w) return w.focus().then(() => w.navigate(url))
      }
      return self.clients.openWindow(url)
    }),
  )
})
