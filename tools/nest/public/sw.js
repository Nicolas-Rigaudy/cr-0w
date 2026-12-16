// Nest service worker, registered as a module: makes Nest installable and shows phone
// notices (item_178). No offline cache yet; every request goes to the network, and
// /api/* must never be cached (item_167).
// Replies from the notification are item_316 (sw-reply.js).
import { OPEN, handleClick, notificationActions, openUrl } from './sw-reply.js'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})

const MAX = (self.Notification && self.Notification.maxActions) || 2

// Core sends {kind, title, tag, url, count?} and, for a mission row that may be answered
// from the phone, {item, mission, version, verbs, hard}. Hard items only open Nest.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: event.data ? event.data.text() : '' }
  }
  const actions = notificationActions(data, { max: MAX })
  event.waitUntil(self.registration.showNotification(data.title || 'Nest needs you', {
    tag: data.tag || data.item || data.kind || 'nest',
    renotify: true,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data,
    actions: actions.length ? [...actions] : [{ action: OPEN, title: 'Open' }],
  }))
})

async function focus(url) {
  const href = new URL(url, self.location.origin).href
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const w of wins) {
    if ('navigate' in w) {
      await w.focus()
      return w.navigate(href)
    }
  }
  return self.clients.openWindow(href)
}

self.addEventListener('notificationclick', (event) => {
  const n = event.notification
  n.close()
  event.waitUntil((async () => {
    const done = await handleClick({ action: event.action, reply: event.reply, data: n.data }, (u, i) => fetch(u, i))
    if (done.kind === 'open') return focus(done.url || openUrl(n.data))
  })())
})
