// Phone notices (item_178): core holds the VAPID key and the device list;
// Nest subscribes this device through the service worker and hands core the
// subscription. Reads are plain GETs, writes carry the CSRF header (adr_001).
import { ApiError } from './api'

type Fetch = (input: string, init?: RequestInit) => Promise<Response>

export type PushKind = 'ask' | 'approval' | 'prompt' | 'mission' | 'alert'

export interface PushSettings {
  quiet?: { start: string; end: string } | null
  mute?: PushKind[]
}

export interface PushInfo {
  public_key: string
  devices: string[]
  ntfy: boolean
  kinds: PushKind[]
  settings: PushSettings
  held: number
}

export interface PushSubscribeBody {
  endpoint: string
  expirationTime?: number | null
  keys: { p256dh: string; auth: string }
  device?: string
}

export interface PushApi {
  info(): Promise<PushInfo>
  subscribe(body: PushSubscribeBody): Promise<unknown>
  unsubscribe(endpoint: string): Promise<unknown>
  settings(body: PushSettings): Promise<unknown>
  test(): Promise<unknown>
}

async function failure(res: Response): Promise<ApiError> {
  let msg = res.statusText
  try {
    const b = (await res.json()) as { error?: string; message?: string }
    msg = b.error ?? b.message ?? msg
  } catch {
    // keep the status text
  }
  return new ApiError(res.status, msg)
}

export function apiPush(base = '/api', get: Fetch = (i, init) => fetch(i, init)): PushApi {
  const post = async (path: string, body: unknown) => {
    const res = await get(`${base}/push${path}`, {
      method: 'POST',
      headers: { 'X-Crow': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    })
    if (!res.ok) throw await failure(res)
    return res.json()
  }
  return {
    async info() {
      const res = await get(`${base}/push`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as PushInfo
    },
    subscribe: (body) => post('/subscribe', body),
    unsubscribe: (endpoint) => post('/unsubscribe', { endpoint }),
    settings: (body) => post('/settings', body),
    test: () => post('/test', {}),
  }
}

// The VAPID public key arrives base64url; PushManager wants the raw bytes.
export function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4)
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

// PushSubscription.toJSON() shape to the core body.
export function subscribeBody(sub: PushSubscriptionJSON, device: string): PushSubscribeBody {
  const keys = sub.keys ?? {}
  if (!sub.endpoint || !keys.p256dh || !keys.auth) throw new Error('subscription has no keys')
  return {
    endpoint: sub.endpoint,
    expirationTime: sub.expirationTime ?? null,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    device: device.slice(0, 60),
  }
}

export function pushSupported(w: typeof globalThis = globalThis): boolean {
  return 'serviceWorker' in w.navigator && 'PushManager' in w && 'Notification' in w
}

// Turns notices on for this device: asks permission, subscribes with the
// core key and registers the subscription. Must run from a user tap (iOS).
export async function enablePush(api: PushApi, device: string): Promise<void> {
  if (!pushSupported()) throw new Error('this browser has no web push; install Nest to the home screen first')
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('notifications are blocked for Nest')
  const info = await api.info()
  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(info.public_key) }))
  await api.subscribe(subscribeBody(sub.toJSON(), device))
}

export async function disablePush(api: PushApi): Promise<void> {
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (!sub) return
  await api.unsubscribe(sub.endpoint)
  await sub.unsubscribe()
}
