// Desk live motion (item_405): the approved 23-pin map built into the real Desk.
// Every effect runs on a real signal of the feed. CSS keys each rule on
// <html data-motion="live">, so prefers-reduced-motion and the calm setting keep Desk still.
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useMedia } from '../ui/useMedia'
import './desk.css'

export const SERVO = 'cubic-bezier(.55,0,.12,1.22)'
const REDUCED = '(prefers-reduced-motion: reduce)'
// Calm level: localStorage nest.motion = 'calm'. Settings has no control for it yet.
const CALM_KEY = 'nest.motion'

const calm = () => {
  try { return localStorage.getItem(CALM_KEY) === 'calm' } catch { return false }
}

// True when motion must stay still. Writes the level on <html> before paint.
export function useMotion(): boolean {
  const still = useMedia(REDUCED) || calm()
  useLayoutEffect(() => { document.documentElement.dataset.motion = still ? 'still' : 'live' }, [still])
  return still
}

export const themeOf = () => (document.documentElement.dataset.theme ?? 'cyber') as 'cyber' | 'gundam' | 'modern'

// A one-shot class: added now, dropped once its animation is over.
function flash(el: Element, cls: string, ms: number) {
  el.classList.remove(cls)
  void (el as HTMLElement).offsetWidth
  el.classList.add(cls)
  setTimeout(() => el.classList.remove(cls), ms)
}

// Keyframes from a to b: gundam travels along x, then y, on servo easing per leg.
function legs(dx: number, dy: number, gundam: boolean): Keyframe[] {
  return gundam
    ? [{ transform: `translate(${dx}px, ${dy}px)`, easing: SERVO }, { transform: `translate(0, ${dy}px)`, offset: .5, easing: SERVO }, { transform: 'none' }]
    : [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }]
}

// A fixed overlay inside the Desk root: theme rules still apply and pane overflow does not clip it.
function ghost(root: HTMLElement, el: HTMLElement | null, at: DOMRect, cls: string): HTMLElement {
  const g = (el ? el.cloneNode(true) : document.createElement('i')) as HTMLElement
  g.classList.add(cls)
  g.removeAttribute('data-uid')
  g.setAttribute('aria-hidden', 'true')
  Object.assign(g.style, { position: 'fixed', left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px`, margin: '0', zIndex: '40', pointerEvents: 'none' })
  root.appendChild(g)
  return g
}

// Pin 9: a row that changed pane travels from its old place to its new one.
function travel(root: HTMLElement, el: HTMLElement, a: DOMRect, b: DOMRect, gundam: boolean) {
  const dx = a.left - b.left, dy = a.top - b.top
  if (!dx && !dy) return
  const ms = gundam ? 760 : 560
  const g = ghost(root, el, b, 'dk-ghost')
  g.animate(legs(dx, dy, gundam), { duration: ms, easing: gundam ? 'linear' : 'cubic-bezier(.2,.7,.2,1)' }).finished.finally(() => g.remove())
  el.animate([{ opacity: 0 }, { opacity: 0, offset: .95 }, { opacity: 1 }], { duration: ms })
}

// Pin 11: a packet runs from the Launch button to the row it started.
function packet(root: HTMLElement, a: DOMRect, b: DOMRect, gundam: boolean) {
  const at = new DOMRect(b.left + 6, b.top + b.height / 2 - 4, 8, 8)
  const g = ghost(root, null, at, 'dk-packet')
  const dx = a.left + a.width / 2 - at.left, dy = a.top + a.height / 2 - at.top
  g.animate(legs(dx, dy, gundam), { duration: gundam ? 820 : 640, easing: gundam ? 'linear' : 'cubic-bezier(.4,0,.2,1)' }).finished.finally(() => g.remove())
}

interface Seen { pane: string; state: string; r: DOMRect }

// Row and list motion of the Desk (pins 3, 5, 9, 10, 11, 18). Each row carries data-uid,
// data-pane and data-state; one pass after each render compares them with the last pass.
export function useRowMotion(root: RefObject<HTMLElement | null>, still: boolean, launched: RefObject<number>) {
  const prev = useRef<Map<string, Seen> | null>(null)
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const rows = [...el.querySelectorAll<HTMLElement>('[data-uid]')]
    const next = new Map<string, Seen>()
    for (const r of rows) next.set(r.dataset.uid!, { pane: r.dataset.pane ?? '', state: r.dataset.state ?? '', r: r.getBoundingClientRect() })
    const was = prev.current
    prev.current = next
    if (still) return
    const gundam = themeOf() === 'gundam'
    const fresh: HTMLElement[] = []
    if (was) {
      for (const r of rows) {
        const now = next.get(r.dataset.uid!)!
        const old = was.get(r.dataset.uid!)
        if (!old) { fresh.push(r); flash(r, 'dk-new', 900); continue }
        if (old.pane !== now.pane) {
          travel(el, r, old.r, now.r, gundam)
          if (now.pane === 'done') flash(r, 'dk-filed', 2200)
        }
        if (now.state === 'failed' && old.state !== 'failed') flash(r, 'dk-fault', 1500)
      }
    }
    // Pin 3: lock on the oldest waiting needs row on open and when a needs row lands.
    if (!was || fresh.some((r) => r.dataset.pane === 'needs')) {
      const t = el.querySelector('[data-lock]')
      if (t) flash(t, 'dk-lock', 1300)
    }
    if (fresh.length && Date.now() - (launched.current ?? 0) < 120_000) {
      const from = el.querySelector('.launch button[type="submit"]')
      if (from) { packet(el, from.getBoundingClientRect(), fresh[0].getBoundingClientRect(), gundam); launched.current = 0 }
    }
  })
}

// Pin 12: a count whose digits roll on change, with a short +n when it grows.
export function Tick({ n, cls = 'num' }: { n: number; cls?: string }) {
  const r = useRef({ n, d: 0 })
  if (r.current.n !== n) r.current = { n, d: n - r.current.n }
  const d = r.current.d
  return (
    <span className={cls}>
      {d ? <span key={n} className="dk-roll">{n}</span> : n}
      {d > 0 && <i key={`p${n}`} className="dk-plus" aria-hidden="true">+{d}</i>}
    </span>
  )
}

// Pin 6: pace of a moving agent from its last activity; stalled past 10 minutes.
export type Pace = 'active' | 'quiet' | 'stalled'
export const paceOf = (s?: number): Pace => (s == null ? 'quiet' : s < 60 ? 'active' : s < 600 ? 'quiet' : 'stalled')

// Pin 4: beacon period from the wait age; faster the longer it waits.
export const beatOf = (wait?: number) => (wait == null || wait < 300 ? '2.4s' : wait < 1800 ? '1.6s' : '1s')

// Pin 8: share of a 5 hour window still to drain before the reset.
const WINDOW = 5 * 3600 * 1000
export function ResetRing({ at, now }: { at: string; now: Date }) {
  const left = Math.max(0, Math.min(1, (Date.parse(at) - now.getTime()) / WINDOW))
  return (
    <svg className="dk-ring" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8" pathLength={100} />
      <circle className="arc" cx="10" cy="10" r="8" pathLength={100} style={{ strokeDashoffset: 100 - left * 100 }} />
    </svg>
  )
}
