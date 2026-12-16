// Replies from a phone notification (item_316). Pure functions, imported by sw.js and
// tested by vitest (src/phone/swReply.test.ts).
//
// Push payload (sent by core, item_178), no work text:
//   { kind, title, item, mission, version, verbs, hard, url? }
// `hard` must be exactly false for any answer button: a missing flag counts as hard.

// One-tap verbs: answered with no text.
const ONE_TAP = { approve: 'Approve', go: 'Approve', ok: 'Approve' }
// Text verbs: need a reply typed in the notification, else the tap opens the item.
const TEXT = { answer: 'Answer', msg: 'Reply' }

export const OPEN = 'open'

// The Nest page of the item: the Inbox opened on that row.
export function openUrl(data) {
  if (data && typeof data.url === 'string' && data.url.startsWith('/')) return data.url
  if (data && data.item) return `/inbox?item=${encodeURIComponent(data.item)}`
  return '/inbox'
}

// True when a payload may carry answer buttons: a mission row at a known version, not hard.
export function canReply(data) {
  return !!data && data.hard === false && typeof data.mission === 'string' && data.mission !== ''
    && typeof data.item === 'string' && data.item !== '' && Number.isInteger(data.version) && data.version > 0
}

// Notification actions from the item's verbs: at most `max` answer buttons (one-tap first,
// then text). `textReply` says the platform shows an inline reply field. Hard or
// non-mission items get no action: the tap on the body opens Nest.
export function notificationActions(data, { max = 2, textReply = false } = {}) {
  if (!canReply(data) || !Array.isArray(data.verbs)) return []
  const out = []
  const tap = data.verbs.find((v) => v in ONE_TAP)
  if (tap) out.push({ action: tap, title: ONE_TAP[tap] })
  const text = data.verbs.find((v) => v in TEXT)
  if (text) {
    out.push(textReply
      ? { action: text, title: TEXT[text], type: 'text', placeholder: TEXT[text] }
      : { action: text, title: TEXT[text] })
  }
  return out.slice(0, Math.max(0, max))
}

// What a tap does: { kind: 'answered' } after a 2xx from core, else { kind: 'open', url }.
// `post(url, init)` is fetch. A stale version (409), a hard item, a text verb with no
// typed reply or any failure opens the item instead.
/** @param {{ action?: string, reply?: string | null, data?: any }} click */
export async function handleClick({ action, reply, data }, post) {
  const open = { kind: 'open', url: openUrl(data) }
  if (!action || action === OPEN || !canReply(data) || !Array.isArray(data.verbs) || !data.verbs.includes(action)) return open
  let text = ''
  if (action in TEXT) {
    text = typeof reply === 'string' ? reply.trim() : ''
    if (!text) return open
  } else if (!(action in ONE_TAP)) return open
  const body = { item: data.item, verb: action, version: data.version, ...(text ? { text } : {}) }
  try {
    const res = await post(`/api/missions/${encodeURIComponent(data.mission)}/answer`, {
      method: 'POST',
      headers: { 'X-Crow': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      credentials: 'same-origin',
    })
    return res.ok ? { kind: 'answered' } : open
  } catch {
    return open
  }
}
