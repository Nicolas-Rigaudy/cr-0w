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
function handOver(publish = true) {
  if (!g.__nestMotionHold) return
  const anims = document.getAnimations()
  anims.forEach((a) => a.pause())
  if (publish) g.__nestMotion = { anims }
}

// A page fills in after it mounts (a document body, a list fetched on open). It is held hidden until its
// DOM is quiet, so it is measured and drawn whole, not drawn empty and then filled at once.
function whenQuiet(el: HTMLElement, done: (waited: number) => void) {
  const t0 = performance.now()
  el.style.opacity = '0'
  let timer = 0
  const gap = g.__nestMotionHold ? 1000 : 120
  const finish = () => { mo.disconnect(); clearTimeout(cap); clearTimeout(timer); el.style.opacity = ''; done(performance.now() - t0) }
  const mo = new MutationObserver(() => { clearTimeout(timer); timer = window.setTimeout(finish, gap) })
  mo.observe(el, { childList: true, subtree: true, characterData: true })
  timer = window.setTimeout(finish, gap)
  // A recording waits for slow content (it is frozen anyway); live, late content is written in on arrival.
  const cap = window.setTimeout(finish, g.__nestMotionHold ? 3000 : 700)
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
  // `top`/`bottom` is the visible band: a scrolled box (the rail chat) hides what is above or below it.
  const walk = (el: Element, depth: number, top: number, bottom: number) => {
    if (out.length >= max || depth > 9 || !(el instanceof HTMLElement)) return
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') return
    const r = el.getBoundingClientRect()
    if (r.width > 0 && (r.bottom <= top || r.top >= bottom)) return
    // Inline runs (a code span in a sentence) belong to their line, they are not boxes.
    if (cs.display === 'inline') return
    if (r.width >= 24 && r.height >= 12 && hasLook(cs)) {
      out.push(el)
      // A region (the page, the rail) is drawn as a frame, then its own panels are drawn inside it.
      if (r.height < vh * 0.5) return
    }
    const clips = cs.overflowY !== 'visible' || cs.overflowX !== 'visible'
    for (const c of el.children) walk(c, depth + 1, clips ? Math.max(top, r.top) : top, clips ? Math.min(bottom, r.bottom) : bottom)
  }
  for (const root of roots) for (const c of root.children) walk(c, 0, 0, vh)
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


// Masks, not clip-path: pieces keep their own clip (gundam and cyber cut corners).
const MASK = { maskImage: 'linear-gradient(#000,#000), linear-gradient(#000,#000)', maskRepeat: 'no-repeat', maskPosition: '0 0, 0 0' }

// One mask layer for the W1 plot (x along the top edge, then y).
const W1_FRAME = 'color-mix(in srgb, var(--fg) 55%, transparent)'
const PLOT = { maskImage: 'linear-gradient(#000,#000)', maskRepeat: 'no-repeat', maskPosition: '0 0' }

// ---- page entry ----
// The lines inside a piece: its children, with lists opened up (a child that holds 3+ stacked children
// gives its children instead), in reading order. A panel's rows are drawn one by one, not as one block.
function linesOf(el: HTMLElement, pieces: Set<HTMLElement>, max = 24): HTMLElement[] {
  const out: HTMLElement[] = []
  const vh = innerHeight
  const box = el.getBoundingClientRect()
  // `hold` counts boxes opened around pieces, `split` counts blocks opened into their lines: a block deep
  // in a panel (a document, a long list) is still written line by line.
  const walk = (p: Element, hold: number, split: number) => {
    for (const c of p.children) {
      if (out.length >= max || !(c instanceof HTMLElement)) return
      const r = c.getBoundingClientRect()
      if (r.width === 0 || r.top > Math.min(vh, box.bottom) || r.bottom < Math.max(0, box.top)) continue
      // A piece is drawn on its own; a box that holds pieces is opened up around them.
      if (pieces.has(c)) continue
      // A box with its own text is one line (its text would otherwise show before it is written).
      const text = [...c.childNodes].some((t) => t.nodeType === 3 && t.textContent!.trim())
      if (text) out.push(c)
      else if (hold < 8 && [...pieces].some((p) => c.contains(p))) walk(c, hold + 1, split)
      else if (split < 8 && c.children.length >= 2 && r.height > 120) walk(c, hold, split + 1)
      else if (split < 8 && c.children.length >= 3 && r.height > 60) walk(c, hold, split + 1)
      else if (split < 8 && c.children.length === 1 && r.height > 60) walk(c, hold, split + 1)
      else out.push(c)
    }
  }
  walk(el, 0, 0)
  return out
}

// After a piece's box is drawn its lines are written in, top to bottom, as the fill and the readouts are
// in Lab W1: gundam plots each line along x and it settles with a blink, cyber writes it with a flicker,
// modern fades it up.
function lightContent(el: HTMLElement, th: Th, at: number, pieces: Set<HTMLElement>) {
  // Lines that are pieces, or hold one, are drawn on their own.
  writeLines(linesOf(el, pieces), th, at)
}

// When each piece and line is written, in page time (performance.now()), for content that arrives late.
let written = new WeakMap<Element, number>()
let lateUntil = 0

function writeLines(lines: HTMLElement[], th: Th, at: number) {
  const { slot, n } = rowSlots(lines)
  const step = Math.min(th === 'gundam' ? 50 : 45, 800 / Math.max(1, n))
  lines.forEach((c, j) => {
    const d = at + slot[j] * step + (j - slot.indexOf(slot[j])) * 20
    written.set(c, performance.now() + d)
    if (th === 'gundam') c.animate([
      { ...MASK, maskSize: '0% 100%, 0% 0%', easing: SERVO },
      { ...MASK, maskSize: '100% 100%, 0% 0%' },
    ], { duration: 260, delay: d, fill: 'backwards' })
    else if (th === 'cyber') c.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0.4, offset: 0.5 }, { opacity: 1 }], { duration: 300, delay: d, easing: 'linear', fill: 'backwards' })
    else c.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: d, easing: SOFT, fill: 'backwards' })
  })
}

// One stagger slot per visual row: a row of tabs or chips is drawn together.
function rowSlots(pieces: HTMLElement[]): { slot: number[]; n: number } {
  const slot: number[] = []
  let k = -1, top = -1e9
  for (const el of pieces) { const t = el.getBoundingClientRect().top; if (Math.abs(t - top) > 8) { k++; top = t } slot.push(k) }
  return { slot, n: k + 1 }
}

// The part of a piece its scroll boxes and the viewport show, or null when none of it does.
function shownRect(el: HTMLElement): DOMRect | null {
  const r = el.getBoundingClientRect()
  let l = Math.max(r.left, 0), t = Math.max(r.top, 0), rt = Math.min(r.right, innerWidth), b = Math.min(r.bottom, innerHeight)
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p)
    if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue
    const q = p.getBoundingClientRect()
    l = Math.max(l, q.left); t = Math.max(t, q.top); rt = Math.min(rt, q.right); b = Math.min(b, q.bottom)
  }
  if (rt - l < 1 || b - t < 1) return null
  // A box cut by a scroll edge keeps its own rect on the cut side only when most of it shows.
  if ((rt - l) * (b - t) < r.width * r.height * 0.5) return null
  return new DOMRect(l, t, rt - l, b - t)
}

// True when the piece is what shows at its centre (not under a card, a sheet or the rail).
function onTop(el: HTMLElement, r: DOMRect): boolean {
  const hit = document.elementsFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 12)).find((e) => !e.closest('.mx-sys'))
  return !!hit && (el.contains(hit) || hit.contains(el))
}

function enter(pieces: HTMLElement[], area: DOMRect, th: Th, at: number, root: HTMLElement) {
  if (!pieces.length) return
  written = new WeakMap()
  pieces.forEach((el) => written.set(el, performance.now() + at))
  lateUntil = performance.now() + at + 3500
  watchLate(root, th)
  const { slot, n } = rowSlots(pieces)
  const set = new Set(pieces)
  if (th === 'gundam') {
    // Lab W1 drawIn, as is: construction lines through the box's top and left edges across the page, then
    // the box itself plotted along its top edge (x), then down (y), on the servo; its content lights after.
    const step = Math.min(190, 1900 / n)
    // One line per edge for the whole page: boxes that share an edge (a row of cards, a panel and the card
    // inside it) do not draw it again. Edges within 24 px read as the same edge (scripts/motion-check.mjs flags closer ones).
    const ruled: number[][] = [[], []]
    const rule = (k: 0 | 1, at: number) => {
      if (ruled[k].some((v) => Math.abs(v - at) <= 24)) return false
      ruled[k].push(at); return true
    }
    pieces.forEach((el, i) => {
      const d = at + slot[i] * step
      // Lines on panels and large cards only (owner priority); none for a box hidden under another one.
      const r = shownRect(el)
      const depth = pieces.filter((p) => p !== el && p.contains(el)).length
      if (r && r.width >= 160 && r.height >= 60 && depth <= 1 && onTop(el, r)) {
        if (rule(0, r.top)) line(area, true, r.top, r.left, d)
        if (rule(1, r.left)) line(area, false, r.left, r.top, d + 60)
      }
      el.animate([
        { ...PLOT, maskSize: '0% 2px', easing: SERVO },
        { ...PLOT, maskSize: '100% 2px', offset: 0.45, easing: SERVO },
        { ...PLOT, maskSize: '100% 100%' },
      ], { duration: 520, delay: d + 120, fill: 'backwards' })
      // W1 box: a bright frame (fg 55%) is what the plot draws, and the fill comes in after it (0 until 55%,
      // 760 ms). Real panels carry their own fill, so the frame is an outline and only the background fades.
      const FRAME = { outlineStyle: 'solid', outlineWidth: '1px', outlineOffset: '-1px' }
      el.animate([
        { ...FRAME, outlineColor: W1_FRAME, backgroundColor: 'transparent' },
        { ...FRAME, outlineColor: W1_FRAME, backgroundColor: 'transparent', offset: 0.55 },
        { ...FRAME, outlineColor: 'transparent' },
      ], { duration: 760, delay: d + 120, fill: 'backwards' })
      lightContent(el, th, d + 560, set)
    })
    return
  }
  if (th === 'cyber') {
    const sweep = 900
    scan(area, sweep, at)
    pieces.forEach((el) => {
      const r = el.getBoundingClientRect()
      const d = at + Math.max(0, Math.min(1, (r.top - area.top) / Math.max(1, area.height))) * sweep
      // W1 brightens one dark box. A piece inside a piece would brighten twice (filters multiply) and
      // flash as a solid block, so only the outer piece carries the filter.
      let up = el.parentElement, inner = false
      while (up && !inner) { inner = set.has(up); up = up.parentElement }
      const f = inner ? 'none' : 'brightness(2.4)'
      el.animate([
        { ...MASK, maskSize: '100% 0%, 100% 0%', opacity: 0, filter: f },
        { ...MASK, maskSize: '100% 100%, 100% 0%', opacity: 1, filter: f, offset: 0.5 },
        { opacity: 0.3, offset: 0.62 }, { opacity: 1, offset: 0.72 }, { opacity: 0.6, offset: 0.8 },
        { opacity: 1, filter: 'none' },
      ], { duration: 460, delay: d, easing: 'linear', fill: 'backwards' })
      lightContent(el, th, d + 220, set)
    })
    return
  }
  const step = Math.min(60, 900 / n)
  pieces.forEach((el, i) => {
    const d = at + slot[i] * step
    el.animate([{ opacity: 0, transform: 'translateY(10px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: d, easing: SOFT, fill: 'backwards' })
    lightContent(el, th, d + 160, set)
  })
}

// Content that lands after the entry started (a document fetched on open) is written in when it arrives,
// after the line or piece that holds it, never popped in whole.
let lateObs: MutationObserver | null = null
function watchLate(root: HTMLElement, th: Th) {
  lateObs?.disconnect()
  const obs = new MutationObserver((recs) => {
    const now = performance.now()
    if (now > lateUntil) { obs.disconnect(); return }
    const added = new Set<HTMLElement>()
    for (const r of recs) for (const n of r.addedNodes) if (n instanceof HTMLElement && n.isConnected) added.add(n)
    const top = [...added].filter((n) => ![...added].some((o) => o !== n && o.contains(n)))
    const lines: HTMLElement[] = []
    let at = 0
    for (const n of top) {
      let a: Element | null = n.parentElement, when: number | undefined
      while (a && a !== root && when === undefined) { when = written.get(a); a = a.parentElement }
      at = Math.max(at, (when ?? now) + 60 - now)
      const r = n.getBoundingClientRect()
      if (r.height > 60 && n.children.length >= 2) lines.push(...linesOf(n, new Set()))
      else lines.push(n)
    }
    if (lines.length) writeLines(lines, th, at)
  })
  obs.observe(root, { childList: true, subtree: true })
  lateObs = obs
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
    whenQuiet(app, () => { enter(piecesOf([app], 56), app.getBoundingClientRect(), theme(), 0, app); handOver() })
    return
  }
  if (!changing) return
  changing = false
  // The new page starts once the old one has left (the wait for its content runs during the leave; a
  // recording holds the leave, so there it starts after the full leave).
  whenQuiet(main, (waited) => {
    const th = theme()
    enter(piecesOf([main]), main.getBoundingClientRect(), th, g.__nestMotionHold ? LEAVE[th] : Math.max(0, LEAVE[th] - waited), main)
    handOver()
  })
}

// Route change: the old page leaves, then the new one enters. `update` swaps the route state.
export function changePage(update: () => void) {
  const vt = (document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }).startViewTransition
  if (!on || !entered || !vt) { update(); return }
  const t = vt.call(document, () => { changing = true; flushSync(update) })
  t.ready.then(() => handOver(false), () => undefined)
}
