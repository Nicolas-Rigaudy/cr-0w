// Motion design system (req_036): the page entry and page change every screen shares. Nothing here knows a
// screen: a page's pieces are found at run time (any box with a background, a border or an image), so a new
// screen gets the same motion with no code. Each theme moves in its own language, as in Lab group W:
//   gundam: a drafting machine. Construction lines, then each piece plotted along x, then y, on the servo.
//   cyber:  a raster. A scan line sweeps down and writes the pieces in; they flicker on.
//   modern: paper on a desk. Pieces rise softly, one after the other.
// Page change: the header, tabs and rail hold still; the old page leaves in the theme's way (a view
// transition), then the new page enters like a first load.
// Preview only (owner rule: no motion live without an OK): ?motion=preview turns it on for this browser,
// ?motion=off turns it off. Calm mode (Settings, Look) turns it off on this browser. Reduced motion always wins.
import { flushSync } from 'react-dom'
import { startLiving } from './living'

export const SERVO = 'cubic-bezier(.55, 0, .12, 1.22)'
const SOFT = 'cubic-bezier(.2, .8, .2, 1)'
const SNAP = 'cubic-bezier(.8, 0, .2, 1)'
const KEY = 'nest.motion'
type Th = 'gundam' | 'cyber' | 'modern'

// How long the old page takes to leave, per theme (matches the leave keyframes in system.css).
const LEAVE: Record<Th, number> = { gundam: 320, cyber: 260, modern: 220 }

// This browser's motion choice: 'calm' (off, set in Settings), 'preview' or none (on, the default).
export type MotionChoice = 'preview' | 'calm' | null
function readChoice(): MotionChoice {
  try {
    const q = new URLSearchParams(location.search).get('motion')
    if (q === 'preview') localStorage.setItem(KEY, 'preview')
    else if (q === 'off') localStorage.setItem(KEY, 'calm')
    const v = localStorage.getItem(KEY)
    return v === 'preview' || v === 'calm' ? v : null
  } catch { return null }
}

const choice: MotionChoice = typeof window !== 'undefined' ? readChoice() : null
export const reducedMotion = () => typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
// On by default where the browser can animate (not in a test DOM), unless calm or reduced motion.
const on = typeof document !== 'undefined' && typeof document.documentElement.animate === 'function' && choice !== 'calm' && !reducedMotion()
if (on) document.documentElement.dataset.motion = 'preview'
export const motionOn = () => on
export const motionChoice = () => choice

// Calm mode: every page motion off on this browser. The engine wires itself at load, so the page reloads.
export function setCalm(calm: boolean) {
  try { localStorage.setItem(KEY, calm ? 'calm' : 'preview') } catch { return }
  location.reload()
}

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
// W5 rows are framed boxes: a row in motion shows its frame, like the Lab pieces.
const W5_FRAME = { outline: `1px solid ${W1_FRAME}`, outlineOffset: '-1px' }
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
  watchRows(root)
  watchTags(root)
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

// ---- target lock (Lab W3) ----
// Once a page is drawn, a reticle with lines out to the page edges hunts across a few pieces and locks onto
// the first thing that needs you (a `.c-n` marker: its row, or the first row under a `.c-n` heading or
// inside a `[data-need]` list: its first row).
// gundam: x, then y, on the servo, "SCAN" then "LOCK ON". cyber: snaps with a jitter, reads out its
// position. modern: glides, rounded corners, no lines, "Needs you", the rest of the page dims.
const rowSized = (el: Element): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false
  const r = el.getBoundingClientRect()
  return r.width >= 160 && r.height >= 20 && r.height <= 240
}
const rowLike = (el: Element): el is HTMLElement => rowSized(el) && hasLook(getComputedStyle(el))
const seen = (r: DOMRect) => r.width > 0 && r.top >= 40 && r.bottom <= innerHeight - 8
function needTarget(main: HTMLElement): HTMLElement | null {
  for (const m of main.querySelectorAll<HTMLElement>('.c-n, [data-need]')) {
    let t: HTMLElement | null = null
    if (m.matches('[data-need]')) t = ([...m.children].find(rowSized) as HTMLElement | undefined) ?? null
    else if (m.matches('.grp')) {
      for (let n = m.nextElementSibling; n && !t; n = n.nextElementSibling) {
        t = rowLike(n) ? n : ([...n.querySelectorAll('*')].find(rowLike) as HTMLElement | undefined) ?? null
      }
    } else for (let a: HTMLElement | null = m; a && a !== main && !t; a = a.parentElement) if (rowLike(a)) t = a
    if (t && seen(t.getBoundingClientRect())) return t
  }
  return null
}

type K = { t: number; r: { x: number; y: number; w: number; h: number }; easing?: string; transform?: string }
const locked = new Set<string>()
// Planned before the entry starts (the entry moves pieces, so they are measured where they rest), run once
// the entry is over. Once per page per load.
function planLock(main: HTMLElement, th: Th): ((at: number) => void) | null {
  const key = location.pathname
  if (locked.has(key)) return null
  const target = needTarget(main)
  if (!target) return null
  locked.add(key)
  const pad = (b: DOMRect) => ({ x: b.left - 4, y: b.top - 4, w: b.width + 8, h: b.height + 8 })
  const tr = target.getBoundingClientRect()
  // Three pieces to hunt across, spread over the page, none holding the target.
  const pool = piecesOf([main]).filter((p) => p !== target && !p.contains(target) && !target.contains(p) && seen(p.getBoundingClientRect()) && p.getBoundingClientRect().width >= 120 && p.getBoundingClientRect().height <= 320)
  const hunt = pool.length <= 3 ? pool : [0.15, 0.5, 0.85].map((f) => pool[Math.floor(f * (pool.length - 1))])
  const dim = th === 'modern' ? piecesOf([main]).filter((p) => p !== target && !p.contains(target) && !target.contains(p)) : []
  const hunted = hunt.map((p) => pad(p.getBoundingClientRect()))
  return (at: number) => lockRun(target, tr, hunted, dim, th, at)
}
function lockRun(target: HTMLElement, tr: DOMRect, hunted: Array<{ x: number; y: number; w: number; h: number }>, dim: HTMLElement[], th: Th, at: number) {
  const pad = (b: DOMRect) => ({ x: b.left - 4, y: b.top - 4, w: b.width + 8, h: b.height + 8 })
  const ret = document.createElement('div')
  ret.className = 'mx-ret'
  ret.innerHTML = '<i class="ln l"></i><i class="ln r"></i><i class="ln t"></i><i class="ln b"></i><b class="cn tl"></b><b class="cn tr"></b><b class="cn bl"></b><b class="cn br"></b><b class="cn lk tl"></b><b class="cn lk tr"></b><b class="cn lk bl"></b><b class="cn lk br"></b>'
  layer().appendChild(ret)
  const css = (k: K) => ({ left: k.r.x + 'px', top: k.r.y + 'px', width: k.r.w + 'px', height: k.r.h + 'px', transform: k.transform ?? 'none' })
  let cur = { x: 6, y: 6, w: innerWidth - 12, h: innerHeight - 12 }
  const ks: K[] = [{ t: 0, r: cur }]
  const labs: Array<{ t: number; text: string; right: boolean; lock: boolean }> = []
  let t = 250
  const go = (to: K['r'], dur: number) => {
    ks.push({ t, r: cur })
    if (th === 'gundam') {
      ks[ks.length - 1].easing = SERVO
      ks.push({ t: t + dur / 2, r: { x: to.x, w: to.w, y: cur.y, h: cur.h }, easing: SERVO })
      t += dur
    } else if (th === 'cyber') {
      const d = dur * 0.55
      ks[ks.length - 1].easing = SNAP
      ks.push({ t: t + d * 0.58, r: to, transform: 'translate(4px,-3px)' }, { t: t + d * 0.7, r: to, transform: 'translate(-2px,1px)' })
      t += d
    } else { ks[ks.length - 1].easing = SOFT; t += dur * 1.1 }
    ks.push({ t, r: to })
    cur = to
  }
  for (const r of hunted) {
    const text = th === 'gundam' ? 'SCAN' : th === 'cyber' ? `x${(r.x / innerWidth).toFixed(2)} y${(r.y / innerHeight).toFixed(2)}` : ''
    labs.push({ t, text, right: r.x + r.w / 2 > innerWidth / 2, lock: false })
    go(r, 560)
    t += 260
  }
  const tgt = pad(tr)
  // Gundam reads out a part code: the target's row number in its list.
  const row = target.parentElement ? [...target.parentElement.children].indexOf(target) + 1 : 1
  const code = th === 'gundam' ? `LOCK ON · R-${String(row).padStart(2, '0')}` : th === 'cyber' ? '▸ LOCK' : 'Needs you'
  labs.push({ t, text: code, right: tgt.x + tgt.w / 2 > innerWidth / 2, lock: true })
  go(tgt, 620)
  const lockAt = t
  const end = lockAt + 2000 + 300
  ks.push({ t: lockAt + 2000, r: tgt })
  const frames = ks.map((k, i) => ({ ...css(k), opacity: i === 0 ? 0 : 1, offset: k.t / end, easing: k.easing ?? 'linear' }))
  frames.splice(1, 0, { ...css(ks[0]), opacity: 1, offset: 250 / end, easing: 'linear' })
  frames.push({ ...css({ t: end, r: tgt }), opacity: 0, offset: 1, easing: 'linear' })
  const opts = { duration: end, delay: at, fill: 'backwards' as const }
  drop(ret.animate(frames, opts), ret)
  // Each readout shows from its move until the next one; the lock readout stays to the end.
  labs.forEach((l, i) => {
    const s = document.createElement('span')
    s.className = 'lab' + (l.lock ? ' lk' : '')
    s.textContent = l.text
    Object.assign(s.style, l.right ? { left: 'auto', right: '0' } : { left: '0', right: 'auto' })
    ret.appendChild(s)
    const stop = labs[i + 1]?.t ?? end
    s.animate([{ opacity: 0 }, { opacity: 0, offset: l.t / end }, { opacity: 1, offset: l.t / end }, { opacity: 1, offset: stop / end }, { opacity: 0, offset: stop / end }, { opacity: 0 }], opts)
  })
  // On lock: the lines fade, the corners close in and take the need colour.
  const at01 = lockAt / end, done01 = (lockAt + 300) / end
  ret.querySelectorAll('.ln').forEach((l) => { const o = getComputedStyle(l).opacity; l.animate([{ opacity: o }, { opacity: o, offset: at01, easing: SERVO }, { opacity: 0, offset: done01 }, { opacity: 0 }], opts) })
  ret.querySelectorAll('.cn:not(.lk)').forEach((c) => c.animate([{ opacity: 1 }, { opacity: 1, offset: at01 }, { opacity: 0, offset: (lockAt + 250) / end }, { opacity: 0 }], opts))
  const IN: Record<string, string> = { tl: 'translate(3px,3px)', tr: 'translate(-3px,3px)', bl: 'translate(3px,-3px)', br: 'translate(-3px,-3px)' }
  ret.querySelectorAll<HTMLElement>('.cn.lk').forEach((c) => {
    const to = IN[[...c.classList].find((k) => k in IN) as string]
    c.animate([{ opacity: 0, transform: 'none' }, { opacity: 0, transform: 'none', offset: at01, easing: SERVO }, { opacity: 1, transform: to, offset: (lockAt + 250) / end }, { opacity: 1, transform: to }], opts)
  })
  // The target glows while locked; on modern the rest of the page steps back.
  const glow = '0 0 0 1px var(--c-n-fill, var(--c-n)), 0 0 18px color-mix(in srgb, var(--c-n-fill, var(--c-n)) 45%, transparent)'
  const hold = { duration: end - lockAt, delay: at + lockAt }
  target.animate([{ boxShadow: glow, offset: 0 }, { boxShadow: glow, offset: 0.85 }, { boxShadow: 'none' }], hold)
  // Gundam marks the locked card with the need hatch (Lab: .t-need fill).
  if (th === 'gundam') {
    const h = document.createElement('i')
    h.className = 'hatch'
    ret.appendChild(h)
    h.animate([{ opacity: 0 }, { opacity: 0, offset: at01 }, { opacity: 1, offset: (lockAt + 250) / end }, { opacity: 1, offset: (end - 300) / end }, { opacity: 0 }], opts)
  }
  if (th === 'modern') {
    dim.forEach((p) => p.animate([{ opacity: 1 }, { opacity: 0.45, offset: 0.2 }, { opacity: 0.45, offset: 0.85 }, { opacity: 1 }], { ...hold, easing: 'ease-out' }))
  }
}
// When the entry started now ends (the lock waits for the page to be drawn).
const entryEnd = () => Math.max(0, ...document.getAnimations().map((a) => (a.effect?.getComputedTiming().endTime as number) - Number(a.currentTime ?? 0)).filter(Number.isFinite))

// A load made by a route change onto a new build (router markRouteReload): read once, then cleared.
export const ROUTE_RELOAD_KEY = 'nest.route-reload'
function routeReload(): boolean {
  try { const v = sessionStorage.getItem(ROUTE_RELOAD_KEY) === '1'; sessionStorage.removeItem(ROUTE_RELOAD_KEY); return v } catch { return false }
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
    if (routeReload()) {
      whenQuiet(main, () => { const th = theme(); const lock = planLock(main, th); enter(piecesOf([main]), main.getBoundingClientRect(), th, 0, main); lock?.(entryEnd()); startLiving(main, needTarget, hasLook, (m) => piecesOf([m])); handOver() })
      return
    }
    whenQuiet(app, () => { const th = theme(); const lock = planLock(main, th); enter(piecesOf([app], 56), app.getBoundingClientRect(), th, 0, app); lock?.(entryEnd()); startLiving(main, needTarget, hasLook, (m) => piecesOf([m])); handOver() })
    return
  }
  if (!changing) return
  changing = false
  // The new page starts once the old one has left (the wait for its content runs during the leave; a
  // recording holds the leave, so there it starts after the full leave).
  whenQuiet(main, (waited) => {
    const th = theme()
    const lock = planLock(main, th)
    enter(piecesOf([main]), main.getBoundingClientRect(), th, g.__nestMotionHold ? LEAVE[th] : Math.max(0, LEAVE[th] - waited), main)
    lock?.(entryEnd())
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

// ---- list rows ----
// Lab W5 (reorder) and W1 (a piece drawn in), on any list of the page: a box with 3+ children. After the
// page entry, a row that moves glides to its new slot in the theme's way (gundam: servo along one axis; the
// row that jumps rides the crane, out to the side, along the column, back in), a new row is drawn in, and the
// rows it pushes make room. Old slots come from the last snapshot (offsets, so scrolling does not move them).
type Pos = { x: number; y: number }
let slots = new WeakMap<Element, Pos>()
let rowObs: MutationObserver | null = null
// A list: 3+ boxes stacked down the page (a row of chips or a line of text is not one).
function isList(el: Element): boolean {
  const k = el.children
  if (k.length < 3) return false
  const a = k[0], b = k[1], c = k[2]
  return a instanceof HTMLElement && b instanceof HTMLElement && c instanceof HTMLElement && a.offsetTop < b.offsetTop && b.offsetTop < c.offsetTop
}

function snapshot(root: Element) {
  for (const p of root.querySelectorAll('*')) if (isList(p)) for (const c of p.children) if (c instanceof HTMLElement && !c.classList.contains('mx-row-ghost')) slots.set(c, { x: c.offsetLeft, y: c.offsetTop })
}

// The W5 crane step: one grid unit out to the side.
const CRANE = 24

// The ghost stays in the row's list so it keeps the row's look; fixed, so the list does not reflow.
function ghost(el: HTMLElement, r: DOMRect, ms: number) {
  const g = el.cloneNode(true) as HTMLElement
  g.classList.add('mx-ws-ghost', 'mx-row-ghost')
  g.setAttribute('aria-hidden', 'true')
  Object.assign(g.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0', pointerEvents: 'none', zIndex: '1' })
  el.parentElement?.appendChild(g)
  drop(g.animate([{ opacity: 0.7 }, { opacity: 0 }], { duration: ms, fill: 'backwards' }), g)
}

// A row that keeps its order but shifts (W5 "the others make room", W2 moveTo on one axis).
function shiftRow(el: HTMLElement, dx: number, dy: number, th: Th) {
  const from = `translate(${dx}px, ${dy}px)`
  if (th === 'gundam') el.animate([{ transform: from, ...W5_FRAME, easing: SERVO }, { transform: 'none', ...W5_FRAME }], { duration: 340, delay: 200, fill: 'backwards' })
  else if (th === 'cyber') {
    ghost(el, offsetRect(el, dx, dy), 520)
    el.animate([{ transform: from }, { transform: 'translateX(3px)', filter: 'brightness(1.8)', offset: 0.75 }, { transform: 'none', filter: 'none' }], { duration: 340, easing: 'cubic-bezier(.8, 0, .2, 1)', fill: 'backwards' })
  } else el.animate([{ transform: from }, { transform: 'none' }], { duration: 600, easing: SOFT, fill: 'backwards' })
}

// The row that jumps the queue (W5 mover).
function liftRow(el: HTMLElement, dx: number, dy: number, th: Th) {
  const t = (x: number, y: number) => `translate(${x}px, ${y}px)`
  if (th === 'gundam') {
    // The mover is a solid framed part (W5 render): it rides over the list instead of through it.
    const body = { ...W5_FRAME, backgroundColor: 'var(--panel-solid)', position: 'relative', zIndex: '2' }
    el.animate([
      { transform: t(dx, dy), ...body, easing: SERVO }, { transform: t(dx + CRANE, dy), ...body, offset: 0.25, easing: SERVO },
      { transform: t(CRANE, 0), ...body, offset: 0.75, easing: SERVO }, { transform: 'none', ...body },
    ], { duration: 900, fill: 'backwards' })
  }
  else if (th === 'cyber') {
    ghost(el, offsetRect(el, dx, dy), 700)
    el.animate([
      { transform: t(dx, dy), opacity: 1 }, { transform: t(dx, dy), opacity: 0, offset: 0.3 }, { transform: 'none', opacity: 0, offset: 0.5 },
      { transform: 'none', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 0.3, offset: 0.7 }, { transform: 'none', opacity: 1 },
    ], { duration: 520, easing: 'linear', fill: 'backwards' })
  } else el.animate([
    { transform: t(dx, dy) }, { transform: `${t(dx / 2, dy / 2)} scale(1.03)`, boxShadow: '0 8px 24px rgba(0,0,0,.35)', offset: 0.5 }, { transform: 'none' },
  ], { duration: 640, easing: SOFT, fill: 'backwards' })
}

const offsetRect = (el: HTMLElement, dx: number, dy: number) => { const r = el.getBoundingClientRect(); return new DOMRect(r.left + dx, r.top + dy, r.width, r.height) }

// A new row, drawn as one W1 piece: gundam plots it x then y with the frame, then lights its content;
// cyber writes it in bright with the flicker; modern rises. It waits for the rows that make room for it.
function drawRow(el: HTMLElement, th: Th) {
  const pieces = new Set([el])
  if (th === 'gundam') {
    const d = 360
    el.animate([
      { ...PLOT, maskSize: '0% 2px', easing: SERVO },
      { ...PLOT, maskSize: '100% 2px', offset: 0.45, easing: SERVO },
      { ...PLOT, maskSize: '100% 100%' },
    ], { duration: 520, delay: d, fill: 'backwards' })
    const FRAME = { outlineStyle: 'solid', outlineWidth: '1px', outlineOffset: '-1px' }
    el.animate([
      { ...FRAME, outlineColor: W1_FRAME, backgroundColor: 'transparent' },
      { ...FRAME, outlineColor: W1_FRAME, backgroundColor: 'transparent', offset: 0.55 },
      { ...FRAME, outlineColor: 'transparent' },
    ], { duration: 760, delay: d, fill: 'backwards' })
    lightContent(el, th, d + 440, pieces)
  } else if (th === 'cyber') {
    const d = 160
    el.animate([
      { ...MASK, maskSize: '100% 0%, 100% 0%', opacity: 0, filter: 'brightness(2.4)' },
      { ...MASK, maskSize: '100% 100%, 100% 0%', opacity: 1, filter: 'brightness(2.4)', offset: 0.5 },
      { opacity: 0.3, offset: 0.62 }, { opacity: 1, offset: 0.72 }, { opacity: 0.6, offset: 0.8 },
      { opacity: 1, filter: 'none' },
    ], { duration: 460, delay: d, easing: 'linear', fill: 'backwards' })
    lightContent(el, th, d + 220, pieces)
  } else {
    const d = 180
    el.animate([{ opacity: 0, transform: 'translateY(10px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: d, easing: SOFT, fill: 'backwards' })
    lightContent(el, th, d + 160, pieces)
  }
}

function watchRows(root: HTMLElement) {
  rowObs?.disconnect()
  slots = new WeakMap()
  const obs = new MutationObserver((recs) => {
    if (changing || performance.now() < lateUntil || !root.isConnected) { snapshot(root); return }
    const lists = new Set<Element>()
    const real = (n: NodeList) => [...n].some((x) => !(x instanceof Element && x.classList.contains('mx-row-ghost')))
    for (const r of recs) if (r.target instanceof Element && isList(r.target) && (real(r.addedNodes) || real(r.removedNodes))) lists.add(r.target)
    const th = theme()
    let any = false
    for (const list of lists) {
      const kids = [...list.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.classList.contains('mx-row-ghost'))
      // A list the page just built (no row seen before) is content, not a change.
      if (!kids.some((c) => slots.has(c))) continue
      const moved: Array<[HTMLElement, number, number]> = []
      const fresh: HTMLElement[] = []
      for (const c of kids) {
        const was = slots.get(c)
        if (!was) { fresh.push(c); continue }
        const dx = was.x - c.offsetLeft, dy = was.y - c.offsetTop
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) moved.push([c, dx, dy])
      }
      // The row that jumps more than one slot is the one whose priority changed.
      const h = Math.max(1, ...kids.map((c) => c.offsetHeight))
      const big = moved.reduce<[HTMLElement, number, number] | null>((m, x) => (Math.abs(x[2]) > Math.abs(m?.[2] ?? 0) ? x : m), null)
      const jump = big && Math.abs(big[2]) > h * 1.5 ? big[0] : null
      for (const [c, dx, dy] of moved) { if (c === jump) liftRow(c, dx, dy, th); else shiftRow(c, dx, dy, th) }
      for (const c of fresh) drawRow(c, th)
      any ||= moved.length + fresh.length > 0
    }
    snapshot(root)
    if (any) handOver()
  })
  obs.observe(root, { childList: true, subtree: true })
  rowObs = obs
  // Rows are known once the entry is over.
  window.setTimeout(() => snapshot(root), Math.max(0, lateUntil - performance.now()))
}

// ---- status change ----
// Lab G1/G2 (a run ends, its mark lands): a status tag that changes word or tone replays the mark. A tag is a
// small box with a look holding one short word (LATE, READY, OPEN). gundam drafts the plate along x then
// drops it along y on the servo, cyber glitches in with a flash, modern draws it in from the left.
let tagObs: MutationObserver | null = null
let tags = new WeakMap<Element, string>()
const tagKey = (el: HTMLElement) => `${el.textContent?.trim()}|${el.className}`

function tagOf(n: Node | null): HTMLElement | null {
  let e: Element | null = n instanceof Element ? n : n?.parentElement ?? null
  for (let i = 0; e && i < 3; i++, e = e.parentElement) {
    if (!(e instanceof HTMLElement) || e.closest('.mx-row-ghost')) return null
    const t = e.textContent?.trim() ?? ''
    if (t.length > 16 || !/^[A-Za-z][A-Za-z ·-]*$/.test(t)) return null
    if (e.offsetHeight > 32 || e.offsetWidth > 180) return null
    if (hasLook(getComputedStyle(e))) return e
  }
  return null
}

function markTag(el: HTMLElement, th: Th) {
  if (th === 'gundam') {
    el.animate([
      { clipPath: 'inset(0 100% calc(100% - 2px) 0)', easing: SERVO },
      { clipPath: 'inset(0 0 calc(100% - 2px) 0)', offset: 0.5, easing: SERVO },
      { clipPath: 'inset(0 0 0 0)' },
    ], { duration: 600 })
  } else if (th === 'cyber') {
    el.animate([
      { transform: 'translateX(-8px)', clipPath: 'inset(0 0 60% 0)', opacity: 0.4, filter: 'brightness(2.4)' },
      { transform: 'translateX(5px)', clipPath: 'inset(40% 0 0 0)', opacity: 1, filter: 'brightness(2.4)', offset: 0.3 },
      { transform: 'translateX(-2px)', clipPath: 'inset(0 0 20% 0)', filter: 'brightness(1.6)', offset: 0.6 },
      { transform: 'none', clipPath: 'inset(0 0 0 0)', filter: 'none' },
    ], { duration: 450, easing: 'steps(2)' })
  } else {
    const r = getComputedStyle(el).borderRadius
    el.animate([{ clipPath: `inset(0 100% 0 0 round ${r})` }, { clipPath: `inset(0 0 0 0 round ${r})` }], { duration: 600, easing: 'ease-out' })
  }
}

function watchTags(root: HTMLElement) {
  tagObs?.disconnect()
  tags = new WeakMap()
  const seen = () => root.querySelectorAll<HTMLElement>('*').forEach((e) => { const t = tagOf(e.firstChild ?? e); if (t === e) tags.set(e, tagKey(e)) })
  const obs = new MutationObserver((recs) => {
    if (changing || performance.now() < lateUntil || !root.isConnected) return
    const hit = new Set<HTMLElement>()
    for (const r of recs) { const t = tagOf(r.target); if (t) hit.add(t) }
    const th = theme()
    let any = false
    for (const t of hit) {
      const was = tags.get(t), now = tagKey(t)
      tags.set(t, now)
      if (was === undefined || was === now) continue
      markTag(t, th)
      any = true
    }
    if (any) handOver()
  })
  obs.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] })
  tagObs = obs
  window.setTimeout(seen, Math.max(0, lateUntil - performance.now()))
}

// ---- card open ----
// Lab W4 (a card opens into its detail and closes back): a sheet or dialog grows out of the card or button
// that opened it. Its box moves from that piece to its own place as W2/W4 moveTo does (gundam along x then
// y on the servo, cyber snaps with a ghost left behind, modern glides); its content is then written in as on
// the page entry. On close the box goes back to the piece. The box is a frame with the sheet's own look.
type Box = { x: number; y: number; w: number; h: number }
let opener: { el: HTMLElement; at: number } | null = null
const opened = new WeakMap<Element, { from: HTMLElement; to: Box; look: Partial<CSSStyleDeclaration> }>()

function pieceAt(t: Element | null): HTMLElement | null {
  for (let e = t; e && e !== document.body; e = e.parentElement) {
    if (!(e instanceof HTMLElement)) continue
    const r = e.getBoundingClientRect()
    if (r.width >= 24 && r.height >= 16 && hasLook(getComputedStyle(e))) return e
  }
  return t instanceof HTMLElement ? t : null
}

const rectOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }
const css = (b: Box) => ({ left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' })

function frameMove(th: Th, from: Box, to: Box, look: Partial<CSSStyleDeclaration>, delay = 0): Animation {
  const f = document.createElement('div')
  Object.assign(f.style, { position: 'absolute', boxSizing: 'border-box', ...look, ...css(to) })
  // As the Lab pieces, the box in flight shows its frame line (modern keeps the sheet's own shadow).
  if (th !== 'modern') Object.assign(f.style, { outline: `1px solid ${W1_FRAME}`, outlineOffset: '-1px' })
  layer().appendChild(f)
  let a: Animation
  if (th === 'gundam') {
    const dx = from.x !== to.x || from.w !== to.w, dy = from.y !== to.y || from.h !== to.h
    a = dx && dy
      ? f.animate([{ ...css(from), easing: SERVO }, { ...css({ x: to.x, w: to.w, y: from.y, h: from.h }), offset: 0.5, easing: SERVO }, css(to)], { duration: 640, delay, fill: 'backwards' })
      : f.animate([{ ...css(from), easing: SERVO }, css(to)], { duration: 340, delay, fill: 'backwards' })
  } else if (th === 'cyber') {
    const g = f.cloneNode() as HTMLElement
    Object.assign(g.style, css(from), { opacity: '.5', filter: 'blur(1px)' })
    layer().insertBefore(g, f)
    drop(g.animate([{ opacity: 0.6 }, { opacity: 0 }], { duration: 520, delay, fill: 'backwards' }), g)
    a = f.animate([{ ...css(from) }, { ...css(to), transform: 'translateX(3px)', filter: 'brightness(1.8)', offset: 0.75 }, { ...css(to), transform: 'none', filter: 'none' }], { duration: 340, delay, easing: SNAP, fill: 'backwards' })
  } else a = f.animate([css(from), css(to)], { duration: 600, delay, easing: SOFT, fill: 'backwards' })
  drop(a, f)
  return a
}

function openCard(d: HTMLElement) {
  if (!opener || performance.now() - opener.at > 1500 || !opener.el.isConnected) return
  const src = opener.el
  opener = null
  const from = rectOf(src), to = rectOf(d)
  if (to.w < 40 || to.h < 40) return
  const cs = getComputedStyle(d)
  const look = { background: cs.backgroundColor, border: cs.border, borderTop: cs.borderTop, borderRadius: cs.borderRadius, boxShadow: cs.boxShadow }
  opened.set(d, { from: src, to, look })
  const th = theme()
  const a = frameMove(th, from, to, look)
  const end = (a.effect?.getComputedTiming().endTime as number) ?? 0
  // The sheet itself shows once its box has landed; its content is written in as on the page entry.
  d.animate([{ opacity: 0 }, { opacity: 0 }], { duration: end, fill: 'backwards' })
  // The dimmed page behind the sheet comes in with the box, not at once.
  const scrim = d.previousElementSibling
  if (scrim instanceof HTMLElement && scrim.matches('.scrim')) scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: end, easing: th === 'modern' ? SOFT : 'linear', fill: 'backwards' })
  lightContent(d, th, end, new Set([d]))
  handOver()
}

function closeCard(d: Element) {
  const o = opened.get(d)
  if (!o) return
  opened.delete(d)
  if (!o.from.isConnected) return
  frameMove(theme(), o.to, rectOf(o.from), o.look)
  handOver()
}

if (on) {
  addEventListener('pointerdown', (e) => { opener = { el: pieceAt(e.target as Element) as HTMLElement, at: performance.now() } }, true)
  addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') opener = { el: pieceAt(document.activeElement) as HTMLElement, at: performance.now() } }, true)
  const dialogs = (n: Node): HTMLElement[] => n instanceof HTMLElement ? (n.matches('[role=dialog]') ? [n] : [...n.querySelectorAll<HTMLElement>('[role=dialog]')]) : []
  new MutationObserver((recs) => {
    for (const r of recs) {
      for (const n of r.removedNodes) dialogs(n).forEach(closeCard)
      for (const n of r.addedNodes) dialogs(n).forEach(openCard)
    }
  }).observe(document.body, { childList: true, subtree: true })
}
