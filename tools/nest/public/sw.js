// Nest service worker, registered as a module. No offline cache yet; every request goes
// to the network, and /api/* must never be cached (item_167).
// Push delivery is item_178; replies from the notification are item_316 (sw-reply.js).
import { OPEN, handleClick, notificationActions, openUrl } from './sw-reply.js'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})

const MAX = (self.Notification && self.Notification.maxActions) || 2

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { /* not JSON */ }
  const actions = notificationActions(data, { max: MAX })
  event.waitUntil(self.registration.showNotification(data.title || 'CR-0W', {
    tag: data.item || data.kind || 'crow',
    data,
    actions: actions.length ? [...actions] : [{ action: OPEN, title: 'Open' }],
  }))
})

async function focus(url) {
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const w of wins) {
    if ('navigate' in w) {
      await w.focus()
      return w.navigate(url)
    }
  }
  return self.clients.openWindow(url)
}

self.addEventListener('notificationclick', (event) => {
  const n = event.notification
  n.close()
  event.waitUntil((async () => {
    const done = await handleClick({ action: event.action, reply: event.reply, data: n.data }, (u, i) => fetch(u, i))
    if (done.kind === 'open') return focus(done.url || openUrl(n.data))
  })())
})
