import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from './api'

// One shared action layer for Nest buttons (item_377). A click patches the page at once, the
// button reads pending and ignores more clicks, the call runs behind. A refusal drops the
// patch and keeps the message. A poll during the call keeps the patch: view() lays every live
// patch over the latest data. The patch goes once a refresh after the call shows the result,
// or once `until` holds on the data, HOLD_MS at most.

export const HOLD_MS = 15000

export interface ActionSpec<T> {
  // Laid over the data from the click until the data confirms it.
  patch?: (v: T) => T
  // The server data shows the result: the patch can go.
  until?: (v: T) => boolean
  // Runs once the call succeeded (close a form, log a line).
  done?: () => void
}

interface Live<T> {
  id: string
  patch?: (v: T) => T
  until?: (v: T) => boolean
  // The call answered ok; the patch waits for the data.
  ok: boolean
  at: number
}

// Replies carry ok=false for a refusal; calls without a reply count as ok.
const refusal = (r: unknown): string | null => {
  if (r && typeof r === 'object' && 'ok' in r && (r as { ok: unknown }).ok === false) {
    const m = r as { message?: string; action?: string; target?: string }
    return m.message || `${m.action ?? 'action'} ${m.target ?? ''} refused`.trim()
  }
  return null
}

export interface ActionStore<T> {
  run: (id: string, call: () => Promise<unknown>, spec?: ActionSpec<T>) => Promise<boolean>
  pending: (id: string) => boolean
  view: (v: T) => T
  settle: (v: T, now?: number) => void
  error: (id?: string) => string
  clear: () => void
  subscribe: (f: () => void) => () => void
}

export function actionStore<T>(refresh: () => Promise<void> | void, clock: () => number = Date.now): ActionStore<T> {
  let live: Live<T>[] = []
  const errors = new Map<string, string>()
  let last = ''
  const subs = new Set<() => void>()
  const tell = () => subs.forEach((f) => f())
  const drop = (l: Live<T>) => {
    if (!live.includes(l)) return
    live = live.filter((x) => x !== l)
    tell()
  }
  return {
    async run(id, call, spec = {}) {
      if (live.some((l) => l.id === id)) return false
      const l: Live<T> = { id, patch: spec.patch, until: spec.until, ok: false, at: clock() }
      live = [...live, l]
      errors.delete(id)
      last = ''
      tell()
      let reply: unknown
      try {
        reply = await call()
      } catch (e) {
        reply = { ok: false, message: e instanceof Error ? e.message : String(e), stale: e instanceof ApiError && e.status === 409 }
      }
      const no = refusal(reply)
      if (no !== null) {
        errors.set(id, no)
        last = no
        drop(l)
        if ((reply as { stale?: boolean }).stale) void refresh()
        return false
      }
      l.ok = true
      spec.done?.()
      try {
        await refresh()
      } catch {
        // A failed refresh keeps the patch until the next poll or the hold ends.
      }
      // No check given: the refresh after the call shows the result.
      if (!l.until) drop(l)
      else tell()
      return true
    },
    pending: (id) => live.some((l) => l.id === id),
    view: (v) => live.reduce((acc, l) => (l.patch ? l.patch(acc) : acc), v),
    settle(v, now = clock()) {
      const gone = live.filter((l) => l.ok && l.until && (l.until(v) || now - l.at > HOLD_MS))
      if (!gone.length) return
      live = live.filter((l) => !gone.includes(l))
      tell()
    },
    error: (id) => (id === undefined ? last : errors.get(id) ?? ''),
    clear() {
      errors.clear()
      last = ''
      tell()
    },
    subscribe(f) {
      subs.add(f)
      return () => { subs.delete(f) }
    },
  }
}

export interface UseAction<T> {
  run: ActionStore<T>['run']
  pending: (id: string) => boolean
  // The data with every live patch on top.
  view: T
  error: (id?: string) => string
  clear: () => void
}

// `raw` is the latest server data (a snapshot, a list); `view` is what the page draws.
export function useAction<T>(raw: T, refresh: () => Promise<void> | void): UseAction<T> {
  const ref = useRef(refresh)
  ref.current = refresh
  const store = useMemo(() => actionStore<T>(() => ref.current()), [])
  const [, setTick] = useState(0)
  useEffect(() => store.subscribe(() => setTick((n) => n + 1)), [store])
  useEffect(() => { store.settle(raw) }, [store, raw])
  const view = store.view(raw)
  const run = useCallback<ActionStore<T>['run']>((id, call, spec) => store.run(id, call, spec), [store])
  return { run, pending: store.pending, view, error: store.error, clear: store.clear }
}
