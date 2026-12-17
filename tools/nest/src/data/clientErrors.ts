// Client errors to core (item_380): a render throw or an uncaught error is POSTed to
// /api/client-errors, which appends it to a JSONL under local/state for the hub to read.

export type ClientErrorKind = 'render' | 'error' | 'rejection'

export type ClientError = {
  kind: ClientErrorKind
  message: string
  screen?: string
  path?: string
  stack?: string
  build?: string
  agent?: string
}

export type Send = (ev: ClientError) => Promise<unknown> | void

// Max reports per page load, and the window in which the same message is sent once.
export const MAX_REPORTS = 20
export const REPEAT_MS = 10_000

let send: Send | null = null
let clock = () => Date.now()
let sent = 0
const last = new Map<string, number>()

// The live build sets the sink in main.tsx; fixtures and tests leave it off.
export function setClientErrorSink(s: Send | null, now = () => Date.now()) {
  send = s
  sent = 0
  last.clear()
  clock = now
}

export function reportClientError(ev: ClientError): boolean {
  if (!send || sent >= MAX_REPORTS || !ev.message) return false
  const key = `${ev.kind}|${ev.screen ?? ''}|${ev.message}`
  const at = clock()
  const prev = last.get(key)
  if (prev !== undefined && at - prev < REPEAT_MS) return false
  last.set(key, at)
  sent++
  try {
    void Promise.resolve(send(ev)).catch(() => {})
  } catch { /* a report never throws into the app */ }
  return true
}

export function errorText(e: unknown): { message: string; stack?: string } {
  if (e instanceof Error) return { message: e.message || e.name || String(e), stack: e.stack }
  if (typeof e === 'string') return { message: e }
  try { return { message: JSON.stringify(e) ?? String(e) } } catch { return { message: String(e) } }
}

// The POST core expects: same origin, CSRF header, keepalive so a report survives a reload.
export function apiClientErrors(base = '/api', get: typeof fetch = (i, init) => fetch(i, init)): Send {
  return (ev) => get(`${base}/client-errors`, {
    method: 'POST',
    keepalive: true,
    headers: { 'X-Crow': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...ev, message: ev.message.slice(0, 4000), stack: ev.stack?.slice(0, 4000), path: ev.path ?? location.pathname, agent: ev.agent ?? navigator.userAgent }),
  })
}

// Uncaught errors and rejections outside React render (handlers, effects, timers).
export function listenClientErrors(target: Pick<Window, 'addEventListener'>) {
  target.addEventListener('error', (e: ErrorEvent) => {
    const t = errorText(e.error ?? e.message)
    reportClientError({ kind: 'error', ...t, stack: t.stack ?? (e.filename ? `at ${e.filename}:${e.lineno}:${e.colno}` : undefined) })
  })
  target.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
    reportClientError({ kind: 'rejection', ...errorText(e.reason) })
  })
}
