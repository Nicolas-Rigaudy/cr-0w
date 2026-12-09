// Motion design system (req_036): the page entry and page change every screen shares. Nothing here knows a
// screen: a page's pieces are found at run time (any box with a background, a border or an image), so a new
// screen gets the same motion with no code. Each theme moves in its own language, as in Lab group W:
//   gundam: a drafting machine. Construction lines, then each piece plotted along x, then y, on the servo.
//   cyber:  a raster. A scan line sweeps down and writes the pieces in; they flicker on.
//   modern: paper on a desk. Pieces rise softly, one after the other.
// Page change: the header, tabs and rail hold still; the old page leaves in the theme's way (a view
// transition), then the new page enters like a first load.
// Preview only (owner rule: no motion live without an OK): ?motion=preview turns it on for this browser,
// ?motion=off turns it off. Reduced motion always wins.
import { flushSync } from 'react-dom'

export const SERVO = 'cubic-bezier(.55, 0, .12, 1.22)'
const SOFT = 'cubic-bezier(.2, .8, .2, 1)'
const KEY = 'nest.motion'
type Th = 'gundam' | 'cyber' | 'modern'

// How long the old page takes to leave, per theme (matches the leave keyframes in system.css).
const LEAVE: Record<Th, number> = { gundam: 320, cyber: 260, modern: 220 }

function readFlag(): boolean {
  try {
    const q = new URLSearchParams(location.search).get('motion')
    if (q === 'preview') localStorage.setItem(KEY, 'preview')
    else if (q === 'off') localStorage.removeItem(KEY)
    return localStorage.getItem(KEY) === 'preview'
  } catch { return false }
}

const on = typeof window !== 'undefined' && readFlag() && !matchMedia('(prefers-reduced-motion: reduce)').matches
if (on) document.documentElement.dataset.motion = 'preview'
export const motionOn = () => on

const theme = (): Th => {
  const t = document.documentElement.dataset.theme
  return t === 'gundam' || t === 'cyber' ? t : 'modern'
}

// Recording hook (scripts/page-reel.mjs): with __nestMotionHold set, every page animation is paused at
// its start and handed over, so frames can be seeked.
type Hold = { anims: Animation[] }
const g = globalThis as unknown as { __nestMotionHold?: boolean; __nestMotion?: Hold }
function handOver() {
  if (!g.__nestMotionHold) return
  const anims = document.getAnimations()
  anims.forEach((a) => a.pause())
  g.__nestMotion = { anims }
}

// ---- the pieces of a page ----
function hasLook(cs: CSSStyleDeclaration): boolean {
  if (cs.backgroundImage !== 'none') return true
  const bg = cs.backgroundColor
  if (bg && bg !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(bg)) return true
  return (['Top', 'Right', 'Bottom', 'Left'] as const).some((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none')
}

// The outermost boxes with a look, in reading order, on screen only (what is below the fold just appears).
export function piecesOf(roots: Element[], max = 40): HTMLElement[] {
  const out: HTMLElement[] = []
  const vh = innerHeight
  const walk = (el: Element, depth: number) => {
    if (out.length >= max || depth > 9 || !(el instanceof HTMLElement)) return
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') return
    const r = el.getBoundingClientRect()
    if (r.width > 0 && (r.bottom < 0 || r.top > vh)) return
    if (r.width >= 24 && r.height >= 12 && hasLook(cs)) { out.push(el); return }
    for (const c of el.children) walk(c, depth + 1)
  }
  for (const root of roots) for (const c of root.children) walk(c, 0)
  return out.sort((a, b) => {
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect()
    return Math.abs(ra.top - rb.top) > 8 ? ra.top - rb.top : ra.left - rb.left
  })
}

// ---- overlay for construction lines and the scan ----
function layer(): HTMLElement {
  let l = document.querySelector('.mx-sys') as HTMLElement | null
  if (!l) { l = document.createElement('div'); l.className = 'mx-sys'; l.setAttribute('aria-hidden', 'true'); document.body.appendChild(l) }
  return l
}
const drop = (a: Animation, el: Element) => a.finished.then(() => el.remove(), () => el.remove())

function line(area: DOMRect, horizontal: boolean, at: number, from: number, delay: number) {
  const l = document.createElement('i')
  l.className = 'mx-sys-ln'
  if (horizontal) Object.assign(l.style, { left: area.left + 'px', width: area.width + 'px', top: at + 'px', height: '1px', transformOrigin: `${from - area.left}px 0` })
  else Object.assign(l.style, { top: area.top + 'px', height: area.height + 'px', left: at + 'px', width: '1px', transformOrigin: `0 ${from - area.top}px` })
  layer().appendChild(l)
  const s = horizontal ? 'scaleX' : 'scaleY'
  drop(l.animate([{ transform: `${s}(0)`, opacity: 0.9 }, { transform: `${s}(1)`, opacity: 0.7, offset: 0.45 }, { transform: `${s}(1)`, opacity: 0 }],
    { duration: 900, delay, easing: SERVO, fill: 'backwards' }), l)
}

function scan(area: DOMRect, dur: number, delay: number) {
  const l = document.createElement('i')
  l.className = 'mx-sys-scan'
  Object.assign(l.style, { left: area.left + 'px', width: area.width + 'px' })
  layer().appendChild(l)
  drop(l.animate([{ top: area.top - 4 + 'px', opacity: 1 }, { top: area.bottom + 'px', opacity: 1 }], { duration: dur, delay, easing: 'linear', fill: 'backwards' }), l)
}

const area_ = (el: HTMLElement) => el.offsetWidth * el.offsetHeight

// Masks, not clip-path: pieces keep their own clip (gundam and cyber cut corners).
const MASK = { maskImage: 'linear-gradient(#000,#000), linear-gradient(#000,#000)', maskRepeat: 'no-repeat', maskPosition: '0 0, 0 0' }

// ---- page entry ----
function enter(pieces: HTMLElement[], area: DOMRect, th: Th, at: number) {
  if (!pieces.length) return
  // One stagger slot per visual row: a row of tabs or chips is drawn together.
  const slot: number[] = []
  let k = -1, top = -1e9
  for (const el of pieces) { const t = el.getBoundingClientRect().top; if (Math.abs(t - top) > 8) { k++; top = t } slot.push(k) }
  const n = k + 1
  if (th === 'gundam') {
    const step = Math.min(80, 560 / n)
    // Construction lines for the big pieces only: a few rules frame the page, not one per row.
    const big = new Set([...pieces].sort((a, b) => area_(b) - area_(a)).slice(0, 6))
    pieces.forEach((el, i) => {
      const r = el.getBoundingClientRect(), d = at + slot[i] * step
      if (big.has(el)) { line(area, true, r.top, r.left, d); line(area, false, r.left, r.top, d + 60) }
      // The outline's top edge is plotted along x, then the piece drops down along y.
      el.animate([
        { ...MASK, maskSize: '0% 2px, 100% 0%', easing: SERVO },
        { ...MASK, maskSize: '100% 2px, 100% 0%', offset: 0.45, easing: SERVO },
        { ...MASK, maskSize: '100% 2px, 100% 100%' },
      ], { duration: 460, delay: d + 100, fill: 'backwards' })
    })
    return
  }
  if (th === 'cyber') {
    const sweep = 700
    scan(area, sweep, at)
    pieces.forEach((el) => {
      const r = el.getBoundingClientRect()
      const d = at + Math.max(0, Math.min(1, (r.top - area.top) / Math.max(1, area.height))) * sweep
      el.animate([
        { ...MASK, maskSize: '100% 0%, 100% 0%', opacity: 1, filter: 'brightness(2.2)' },
        { ...MASK, maskSize: '100% 100%, 100% 0%', opacity: 1, filter: 'brightness(2.2)', offset: 0.5 },
        { opacity: 0.3, offset: 0.62 }, { opacity: 1, offset: 0.72 }, { opacity: 0.6, offset: 0.8 },
        { opacity: 1, filter: 'none' },
      ], { duration: 420, delay: d, easing: 'linear', fill: 'backwards' })
    })
    return
  }
  const step = Math.min(45, 500 / n)
  pieces.forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(10px) scale(.985)' }, { opacity: 1, transform: 'none' }],
    { duration: 480, delay: at + slot[i] * step, easing: SOFT, fill: 'backwards' }))
}

// First load: the whole app is drawn (header, page, rail). Later loads of the same page: none.
let entered = false
let changing = false

export function pageEntered(ready: boolean) {
  if (!on || !ready) return
  const main = document.getElementById('main')
  if (!main) return
  if (!entered) {
    entered = true
    const app = main.parentElement as HTMLElement
    enter(piecesOf([app], 56), app.getBoundingClientRect(), theme(), 0)
    handOver()
    return
  }
  if (!changing) return
  changing = false
  // The new page starts once the old one has left.
  enter(piecesOf([main]), main.getBoundingClientRect(), theme(), LEAVE[theme()])
}

// Route change: the old page leaves, then the new one enters. `update` swaps the route state.
export function changePage(update: () => void) {
  const vt = (document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }).startViewTransition
  if (!on || !entered || !vt) { update(); return }
  const t = vt.call(document, () => { changing = true; flushSync(update) })
  t.ready.then(handOver, () => undefined)
}
