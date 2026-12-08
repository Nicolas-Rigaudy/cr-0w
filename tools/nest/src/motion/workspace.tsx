// Workspace motion (req_036, Motion Lab group W): whole-screen effects. The page background (gundam
// blueprint grid, cyber and modern dot grid) stays put, and the screen's pieces (header, rail, cards,
// rows) are drawn, moved, morphed and filed on top of it, so Nest reads as one workspace that
// evolves. A small imperative engine drives a mock page with the Web Animations API; each theme
// moves in its own language:
//   gundam: a drafting machine. Construction lines, outlines plotted one axis then the other, fast
//           servo moves that overshoot a hair and settle hard. Never stepped or laggy.
//   cyber:  a raster. A scan line writes pieces in, they flicker on, moves leave a ghost trail.
//   modern: paper on a desk. Soft rise, smooth morphs, one continuous gesture.
import { useEffect, useRef } from 'react'
import { useCanvas, type Draw, type ThemeName } from './loop'

export type WsKind = 'bar' | 'rail' | 'card' | 'row' | 'chip'
export type WsTone = 'need' | 'work' | 'done'
export interface WsBox { id: string; kind: WsKind; x: number; y: number; w: number; h: number; tone?: WsTone; code?: string; text?: string }
interface R { x: number; y: number; w: number; h: number }

export const SERVO = 'cubic-bezier(.55, 0, .12, 1.22)'
const SOFT = 'cubic-bezier(.2, .8, .2, 1)'
const SNAP = 'cubic-bezier(.8, 0, .2, 1)'

// ---- layouts, in % of the stage ----
const HD: WsBox = { id: 'hd', kind: 'bar', x: 2, y: 3, w: 96, h: 9 }
const RAIL: WsBox = { id: 'rail', kind: 'rail', x: 2, y: 16, w: 17, h: 81 }
export const DESK: WsBox[] = [
  HD, RAIL,
  { id: 'c1', kind: 'card', x: 22, y: 16, w: 24, h: 37, code: 'C-01' },
  { id: 'c2', kind: 'card', x: 49, y: 16, w: 24, h: 37, code: 'C-02', tone: 'work' },
  { id: 'c3', kind: 'card', x: 76, y: 16, w: 22, h: 37, code: 'C-03' },
  { id: 'r1', kind: 'row', x: 22, y: 58, w: 76, h: 10 },
  { id: 'r2', kind: 'row', x: 22, y: 71, w: 76, h: 10 },
  { id: 'r3', kind: 'row', x: 22, y: 84, w: 76, h: 10 },
]
const INBOX: WsBox[] = [
  HD, RAIL,
  { id: 'c1', kind: 'card', x: 22, y: 16, w: 46, h: 81, code: 'C-01' },
  { id: 'r1', kind: 'row', x: 71, y: 16, w: 27, h: 10 },
  { id: 'r2', kind: 'row', x: 71, y: 29, w: 27, h: 10 },
  { id: 'r3', kind: 'row', x: 71, y: 42, w: 27, h: 10 },
  { id: 'r4', kind: 'row', x: 71, y: 55, w: 27, h: 10, tone: 'need' },
  { id: 'n1', kind: 'card', x: 71, y: 69, w: 27, h: 28, code: 'N-01' },
]
const DETAIL: WsBox[] = [HD, RAIL, { id: 'c1', kind: 'card', x: 22, y: 16, w: 76, h: 81, code: 'C-01' }]

// ---- engine ----
class Stage {
  els = new Map<string, HTMLElement>()
  alive = true
  W: number; H: number; u: number
  constructor(public root: HTMLElement, public th: ThemeName) {
    this.W = root.clientWidth; this.H = root.clientHeight
    this.u = th === 'gundam' ? 24 : 18
  }
  // % box to px, snapped to the background grid so pieces sit on the workspace's own lines.
  px(b: WsBox): R { return snapRect(b, this.W, this.H, this.u, this.th) }
  wait(ms: number) { return new Promise<void>((r) => setTimeout(r, ms)) }
  place(el: HTMLElement, r: R) { Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }) }
  make(b: WsBox): HTMLElement {
    const el = document.createElement('div')
    el.className = `mx-wb k-${b.kind}${b.tone ? ' t-' + b.tone : ''}`
    const bars = b.kind === 'card' ? [62, 88, 40, 70] : b.kind === 'rail' ? [70, 55, 62, 48, 58] : b.kind === 'row' ? [46, 18] : b.kind === 'bar' ? [14, 9, 9] : []
    el.innerHTML = `<i class="mx-wb-fill"></i><span class="mx-wb-bars">${bars.map((w) => `<i style="--w:${w}%"></i>`).join('')}</span>` +
      (b.code ? `<b class="mx-wb-code">${b.code}</b>` : '') + (b.text ? `<em class="mx-wb-text">${b.text}</em>` : '')
    el.dataset.id = b.id
    this.place(el, this.px(b))
    this.root.appendChild(el)
    this.els.set(b.id, el)
    return el
  }
  line(horizontal: boolean, at: number, from: number, delay: number) {
    const l = document.createElement('i')
    l.className = 'mx-wl'
    if (horizontal) Object.assign(l.style, { left: '0', right: '0', top: at + 'px', height: '1px', transformOrigin: `${from}px 0` })
    else Object.assign(l.style, { top: '0', bottom: '0', left: at + 'px', width: '1px', transformOrigin: `0 ${from}px` })
    this.root.appendChild(l)
    const s = horizontal ? 'scaleX' : 'scaleY'
    l.animate([{ transform: `${s}(0)`, opacity: 0.9 }, { transform: `${s}(1)`, opacity: 0.7, offset: 0.45 }, { transform: `${s}(1)`, opacity: 0 }],
      { duration: 900, delay, easing: SERVO, fill: 'backwards' }).finished.then(() => l.remove(), () => l.remove())
  }
  scan(dur: number) {
    const l = document.createElement('i')
    l.className = 'mx-ws-scan'
    this.root.appendChild(l)
    l.animate([{ top: '-4px', opacity: 1 }, { top: this.H + 'px', opacity: 1 }], { duration: dur, easing: 'linear' }).finished.then(() => l.remove(), () => l.remove())
  }
  clear() { this.root.querySelectorAll('.mx-wb, .mx-wl, .mx-ws-ghost').forEach((e) => e.remove()); this.els.clear() }
}

function snapRect(b: { x: number; y: number; w: number; h: number }, W: number, H: number, u: number, th: ThemeName): R {
  const sn = (v: number) => Math.round(v / u) * u
  const x = sn((b.x / 100) * W), y = sn((b.y / 100) * H), x2 = sn(((b.x + b.w) / 100) * W), y2 = sn(((b.y + b.h) / 100) * H)
  const i = th === 'gundam' ? 0 : 3 // gundam pieces sit on the grid lines; dots sit between
  return { x: x + i, y: y + i, w: Math.max(u, x2 - x) - 2 * i, h: Math.max(u / 2, y2 - y) - 2 * i }
}

const box = (r: R) => ({ left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' })
const done = (a: Animation) => a.finished.catch(() => undefined)

// A piece appears on the workspace. Returns when it is fully drawn.
function drawIn(st: Stage, el: HTMLElement, r: R, delay: number) {
  const fill = el.querySelector('.mx-wb-fill') as HTMLElement
  const bars = [...el.querySelectorAll('.mx-wb-bars i')] as HTMLElement[]
  if (st.th === 'gundam') {
    st.line(true, r.y, r.x, delay); st.line(false, r.x, r.y, delay + 60)
    const a = el.animate([
      { clipPath: 'inset(0 100% calc(100% - 2px) 0)', easing: SERVO },
      { clipPath: 'inset(0 0 calc(100% - 2px) 0)', offset: 0.45, easing: SERVO },
      { clipPath: 'inset(0 0 0 0)' },
    ], { duration: 520, delay: delay + 120, fill: 'backwards' })
    fill.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: 760, delay: delay + 120, fill: 'backwards' })
    bars.forEach((b, i) => b.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 260, delay: delay + 560 + i * 50, easing: SERVO, fill: 'backwards' }))
    const code = el.querySelector('.mx-wb-code')
    code?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0.3, offset: 0.35 }, { opacity: 1 }], { duration: 420, delay: delay + 620, fill: 'backwards' })
    return done(a)
  }
  if (st.th === 'cyber') {
    const a = el.animate([
      { opacity: 0, clipPath: 'inset(0 0 100% 0)', filter: 'brightness(2.4)' },
      { opacity: 1, clipPath: 'inset(0 0 0% 0)', filter: 'brightness(2.4)', offset: 0.5 },
      { opacity: 0.3, offset: 0.62 }, { opacity: 1, offset: 0.72 }, { opacity: 0.6, offset: 0.8 },
      { opacity: 1, filter: 'none' },
    ], { duration: 460, delay, easing: 'linear', fill: 'backwards' })
    bars.forEach((b, i) => b.animate([{ transform: 'scaleX(0)', opacity: 0 }, { transform: 'scaleX(.4)', opacity: 1, offset: 0.3 }, { transform: 'none' }], { duration: 300, delay: delay + 220 + i * 40, easing: 'linear', fill: 'backwards' }))
    return done(a)
  }
  const a = el.animate([{ opacity: 0, transform: 'translateY(10px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay, easing: SOFT, fill: 'backwards' })
  bars.forEach((b, i) => b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: delay + 160 + i * 40, easing: SOFT, fill: 'backwards' }))
  return done(a)
}

// A piece leaves the workspace.
function drawOut(st: Stage, el: HTMLElement, delay = 0) {
  let a: Animation
  if (st.th === 'gundam') {
    (el.querySelector('.mx-wb-fill') as HTMLElement).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay, fill: 'forwards' })
    a = el.animate([
      { clipPath: 'inset(0 0 0 0)', easing: SERVO },
      { clipPath: 'inset(0 0 calc(100% - 2px) 0)', offset: 0.5, easing: SERVO },
      { clipPath: 'inset(0 0 calc(100% - 2px) 100%)' },
    ], { duration: 440, delay: delay + 100, fill: 'forwards' })
  } else if (st.th === 'cyber') {
    a = el.animate([
      { opacity: 1 },
      { opacity: 0.2, transform: 'translateX(6px)', clipPath: 'inset(30% 0 40% 0)', offset: 0.35 },
      { opacity: 0.9, transform: 'translateX(-4px)', clipPath: 'inset(60% 0 10% 0)', offset: 0.65 },
      { opacity: 0, transform: 'none', clipPath: 'inset(50% 0 50% 0)' },
    ], { duration: 280, delay, easing: 'linear', fill: 'forwards' })
  } else {
    a = el.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 240, delay, easing: 'ease-in', fill: 'forwards' })
  }
  return done(a).then(() => el.remove())
}

// A piece moves or resizes to its new place: the core of page changes and morphs.
function moveTo(st: Stage, el: HTMLElement, from: R, to: R, delay = 0) {
  st.place(el, to)
  const f = box(from), t = box(to)
  if (st.th === 'gundam') {
    // One axis, then the other, like a plotter head. Skip the idle half when only one axis moves.
    const dx = from.x !== to.x || from.w !== to.w, dy = from.y !== to.y || from.h !== to.h
    if (!(dx && dy)) return done(el.animate([{ ...f, easing: SERVO }, t], { duration: 340, delay, fill: 'backwards' }))
    const mid = { ...box({ x: to.x, w: to.w, y: from.y, h: from.h }), offset: 0.5, easing: SERVO }
    return done(el.animate([{ ...f, easing: SERVO }, mid, t], { duration: 640, delay, fill: 'backwards' }))
  }
  if (st.th === 'cyber') {
    const g = el.cloneNode(true) as HTMLElement
    g.classList.add('mx-ws-ghost'); st.place(g, from); st.root.insertBefore(g, el)
    g.animate([{ opacity: 0.6 }, { opacity: 0 }], { duration: 520, delay, fill: 'backwards' }).finished.then(() => g.remove(), () => g.remove())
    return done(el.animate([{ ...f }, { ...t, transform: 'translateX(3px)', filter: 'brightness(1.8)', offset: 0.75 }, { ...t, transform: 'none', filter: 'none' }],
      { duration: 340, delay, easing: SNAP, fill: 'backwards' }))
  }
  return done(el.animate([f, t], { duration: 600, delay, easing: SOFT, fill: 'backwards' }))
}

// Turn the page into `layout`: kept pieces move, gone pieces leave, new pieces are drawn.
async function apply(st: Stage, layout: WsBox[]) {
  const ids = new Set(layout.map((b) => b.id))
  const gone = [...st.els.entries()].filter(([id]) => !ids.has(id))
  const g = st.th === 'gundam'
  gone.forEach(([id, el], i) => { st.els.delete(id); drawOut(st, el, g ? i * 70 : 0) })
  if (g && gone.length) await st.wait(380)
  const moves: Array<Promise<unknown>> = []
  let added = 0
  for (const b of layout) {
    const el = st.els.get(b.id)
    if (el) {
      el.className = `mx-wb k-${b.kind}${b.tone ? ' t-' + b.tone : ''}`
      const from = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }, to = st.px(b)
      if (from.x !== to.x || from.y !== to.y || from.w !== to.w || from.h !== to.h) moves.push(moveTo(st, el, from, to, g ? moves.length * 90 : 0))
    } else {
      const lag = g ? 520 + moves.length * 90 + added * 160 : st.th === 'cyber' ? 160 + added * 60 : 180 + added * 60
      moves.push(drawIn(st, st.make(b), st.px(b), lag)); added++
    }
  }
  await Promise.all(moves)
}

function drawAll(st: Stage, layout: WsBox[]) {
  if (st.th === 'cyber') st.scan(900)
  return Promise.all(layout.map((b, i) => {
    const r = st.px(b)
    const delay = st.th === 'gundam' ? i * 190 : st.th === 'cyber' ? (r.y / st.H) * 900 : i * 60
    return drawIn(st, st.make(b), r, delay)
  }))
}

async function eraseAll(st: Stage) {
  const all = [...st.els.values()].reverse(); st.els.clear()
  await Promise.all(all.map((el, i) => drawOut(st, el, st.th === 'gundam' ? i * 50 : i * 20)))
}

// ---- the effects ----
export type WsMode = 'draw' | 'change' | 'lock' | 'expand' | 'reorder' | 'file' | 'living'

const PROGRAMS: Record<Exclude<WsMode, 'living'>, (st: Stage) => Promise<void>> = {
  // W1: a page is drawn onto the workspace.
  async draw(st) {
    while (st.alive) {
      st.clear(); await drawAll(st, DESK); await st.wait(1800)
      if (!st.alive) return
      await eraseAll(st); await st.wait(500)
    }
  },
  // W2: page change. Shared pieces morph into the new page, the rest leaves or is drawn.
  async change(st) {
    DESK.forEach((b) => st.make(b))
    let k = 0
    while (st.alive) {
      await st.wait(1600); if (!st.alive) return
      await apply(st, k++ % 2 ? DESK : INBOX)
    }
  },
  // W3: target lock. A reticle with lines to the page edges hunts across the page and locks
  // onto the card that needs you.
  async lock(st) {
    DESK.forEach((b) => st.make(b))
    const ret = document.createElement('div')
    ret.className = 'mx-ret'
    ret.innerHTML = '<i class="ln l"></i><i class="ln r"></i><i class="ln t"></i><i class="ln b"></i><b class="cn tl"></b><b class="cn tr"></b><b class="cn bl"></b><b class="cn br"></b><span class="lab"></span>'
    st.root.appendChild(ret)
    const lab = ret.querySelector('.lab') as HTMLElement
    const lines = [...ret.querySelectorAll('.ln')] as HTMLElement[]
    const target = DESK.find((b) => b.id === 'c3') as WsBox
    let at: R = { x: 6, y: 6, w: st.W - 12, h: st.H - 12 }
    const go = async (to: R, dur: number) => {
      const f = box(at), t = box(to)
      st.place(ret, to)
      // Keep the readout inside the page: hang it from the right edge on the right half.
      Object.assign(lab.style, to.x + to.w / 2 > st.W / 2 ? { left: 'auto', right: '0' } : { left: '0', right: 'auto' })
      if (st.th === 'gundam') {
        const mid = { ...box({ x: to.x, w: to.w, y: at.y, h: at.h }), offset: 0.5, easing: SERVO }
        await done(ret.animate([{ ...f, easing: SERVO }, mid, t], { duration: dur, fill: 'backwards' }))
      } else if (st.th === 'cyber') {
        await done(ret.animate([f, { ...t, transform: 'translate(4px,-3px)', offset: 0.7 }, { ...t, transform: 'translate(-2px,1px)', offset: 0.85 }, t], { duration: dur * 0.55, easing: SNAP, fill: 'backwards' }))
      } else await done(ret.animate([f, t], { duration: dur * 1.1, easing: SOFT, fill: 'backwards' }))
      at = to
    }
    const say = (s: string) => { lab.textContent = s }
    const hunt = ['c1', 'r2', 'c2']
    while (st.alive) {
      ret.classList.remove('locked'); st.els.get('c3')?.classList.remove('t-need', 'locked')
      at = { x: 6, y: 6, w: st.W - 12, h: st.H - 12 }; st.place(ret, at)
      lines.forEach((l) => { l.style.transform = '' })
      await done(ret.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 }))
      for (const id of hunt) {
        if (!st.alive) return
        const r = st.px(DESK.find((b) => b.id === id) as WsBox)
        say(st.th === 'gundam' ? 'SCAN' : st.th === 'cyber' ? `x${(r.x / st.W).toFixed(2)} y${(r.y / st.H).toFixed(2)}` : '')
        await go({ x: r.x - 4, y: r.y - 4, w: r.w + 8, h: r.h + 8 }, 560)
        await st.wait(260)
      }
      const r = st.px(target)
      say(st.th === 'gundam' ? 'LOCK ON · C-03' : st.th === 'cyber' ? '▸ LOCK' : 'Needs you')
      await go({ x: r.x - 4, y: r.y - 4, w: r.w + 8, h: r.h + 8 }, 620)
      ret.classList.add('locked'); st.els.get('c3')?.classList.add('t-need', 'locked')
      lines.forEach((l) => l.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: SERVO, fill: 'forwards' }))
      await st.wait(2000); if (!st.alive) return
      await done(ret.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }))
      lines.forEach((l) => l.getAnimations().forEach((a) => a.cancel()))
      ret.getAnimations().forEach((a) => a.cancel())
      await st.wait(400)
    }
  },
  // W4: a card opens into its detail and closes back (container transform).
  async expand(st) {
    DESK.forEach((b) => st.make(b))
    let k = 0
    while (st.alive) {
      await st.wait(1500); if (!st.alive) return
      await apply(st, k++ % 2 ? DESK : DETAIL)
    }
  },
  // W5: priorities change: a row rises to the top, the others make room.
  async reorder(st) {
    const rows = ['a', 'b', 'c', 'd', 'e']
    const slot = (i: number): WsBox => ({ id: '', kind: 'row', x: 22, y: 16 + i * 16, w: 76, h: 12 })
    const lay = () => [HD, RAIL, ...rows.map((id, i) => ({ ...slot(i), id, tone: i === 0 ? ('need' as const) : undefined }))]
    lay().forEach((b) => st.make(b))
    let n = 0
    while (st.alive) {
      await st.wait(1500); if (!st.alive) return
      const pick = 1 + (n++ % 3) * 1 + (n % 2)
      const id = rows[Math.min(pick, rows.length - 1)]
      const mover = st.els.get(id) as HTMLElement
      rows.splice(rows.indexOf(id), 1); rows.unshift(id)
      const from: R = { x: mover.offsetLeft, y: mover.offsetTop, w: mover.offsetWidth, h: mover.offsetHeight }
      const to = st.px({ ...slot(0), id })
      const jobs: Array<Promise<unknown>> = []
      rows.forEach((rid, i) => {
        const el = st.els.get(rid) as HTMLElement
        el.className = `mx-wb k-row${i === 0 ? ' t-need' : ''}`
        if (rid === id) return
        const f = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }, t = st.px({ ...slot(i), id: rid })
        if (f.y !== t.y) jobs.push(moveTo(st, el, f, t, st.th === 'gundam' ? 200 : 0))
      })
      st.place(mover, to)
      if (st.th === 'gundam') {
        // The crane: out to the side, up the column, back in.
        const out = st.u
        jobs.push(done(mover.animate([
          { ...box(from), easing: SERVO }, { ...box({ ...from, x: from.x + out }), offset: 0.25, easing: SERVO },
          { ...box({ ...to, x: to.x + out }), offset: 0.75, easing: SERVO }, box(to),
        ], { duration: 900, fill: 'backwards' })))
      } else if (st.th === 'cyber') {
        jobs.push(done(mover.animate([{ ...box(from), opacity: 1 }, { ...box(from), opacity: 0, offset: 0.3 }, { ...box(to), opacity: 0, offset: 0.5 }, { ...box(to), opacity: 1, offset: 0.6 }, { ...box(to), opacity: 0.3, offset: 0.7 }, { ...box(to), opacity: 1 }],
          { duration: 520, easing: 'linear', fill: 'backwards' })))
        const g = mover.cloneNode(true) as HTMLElement
        g.classList.add('mx-ws-ghost'); st.place(g, from); st.root.appendChild(g)
        g.animate([{ opacity: 0.7 }, { opacity: 0 }], { duration: 700 }).finished.then(() => g.remove(), () => g.remove())
      } else {
        jobs.push(done(mover.animate([{ ...box(from) }, { ...box({ ...from, y: (from.y + to.y) / 2 }), transform: 'scale(1.03)', boxShadow: '0 8px 24px rgba(0,0,0,.35)', offset: 0.5 }, { ...box(to) }],
          { duration: 640, easing: SOFT, fill: 'backwards' })))
      }
      await Promise.all(jobs)
    }
  },
  // W6: a finished card is filed into the done tray, which counts it.
  async file(st) {
    const TRAY: WsBox = { id: 'tray', kind: 'chip', x: 4, y: 84, w: 13, h: 10, text: '3' }
    const lay = [...DESK.filter((b) => b.kind !== 'rail'), { ...RAIL, h: 64 }, TRAY]
    lay.forEach((b) => st.make(b))
    let count = 3
    while (st.alive) {
      await st.wait(1300); if (!st.alive) return
      const card = st.els.get('c2') as HTMLElement
      card.className = 'mx-wb k-card t-done'
      await st.wait(500)
      const from: R = { x: card.offsetLeft, y: card.offsetTop, w: card.offsetWidth, h: card.offsetHeight }
      const tray = st.els.get('tray') as HTMLElement
      const to: R = { x: tray.offsetLeft, y: tray.offsetTop, w: tray.offsetWidth, h: tray.offsetHeight }
      st.els.delete('c2')
      let a: Animation
      if (st.th === 'gundam') {
        const fold = { ...from, h: 10 }
        a = card.animate([
          { ...box(from), easing: SERVO }, { ...box(fold), offset: 0.25, easing: SERVO },
          { ...box({ ...fold, x: to.x, w: to.w }), offset: 0.6, easing: SERVO }, { ...box({ ...to, h: 10 }), offset: 0.9 }, { ...box({ ...to, h: 10 }), opacity: 0 },
        ], { duration: 1100, fill: 'forwards' })
      } else if (st.th === 'cyber') {
        const dot = { x: from.x + from.w / 2 - 5, y: from.y + from.h / 2 - 5, w: 10, h: 10 }
        a = card.animate([
          { ...box(from), filter: 'none' }, { ...box(dot), filter: 'brightness(2.5)', offset: 0.35 },
          { ...box({ ...dot, x: to.x + to.w / 2 - 5, y: to.y + to.h / 2 - 5 }), offset: 0.85, opacity: 1 }, { ...box({ ...dot, x: to.x + to.w / 2 - 5, y: to.y + to.h / 2 - 5 }), opacity: 0 },
        ], { duration: 820, easing: 'linear', fill: 'forwards' })
        for (let i = 1; i <= 4; i++) {
          const g = document.createElement('i'); g.className = 'mx-ws-spark'; st.root.appendChild(g)
          g.animate([{ left: dot.x + 'px', top: dot.y + 'px', opacity: 0 }, { left: dot.x + 'px', top: dot.y + 'px', opacity: 0, offset: 0.35 }, { left: to.x + to.w / 2 - 5 + 'px', top: to.y + to.h / 2 - 5 + 'px', opacity: 0.6 - i * 0.12, offset: 0.85 }, { opacity: 0 }],
            { duration: 820, delay: i * 40, easing: 'linear' }).finished.then(() => g.remove(), () => g.remove())
        }
      } else {
        a = card.animate([
          { ...box(from), opacity: 1 }, { ...box({ x: (from.x + to.x) / 2, y: from.y - 10, w: from.w * 0.5, h: from.h * 0.5 }), offset: 0.45, opacity: 1 }, { ...box(to), opacity: 0 },
        ], { duration: 760, easing: SOFT, fill: 'forwards' })
      }
      await done(a); card.remove()
      count++
      const txt = tray.querySelector('.mx-wb-text') as HTMLElement
      txt.textContent = String(count)
      tray.animate(st.th === 'gundam' ? [{ filter: 'brightness(2)' }, { filter: 'none' }] : st.th === 'cyber' ? [{ boxShadow: '0 0 14px currentColor' }, { boxShadow: 'none' }] : [{ transform: 'scale(1.12)' }, { transform: 'none' }],
        { duration: 400, easing: SERVO })
      await st.wait(500); if (!st.alive) return
      await drawIn(st, st.make(DESK[3]), st.px(DESK[3]), 0)
    }
  },
}

// W7: the background itself is alive. Drawn under the pieces, aligned to the theme's grid.
const living: Draw = (g, w, h, t, s) => {
  const u = s.th === 'gundam' ? 24 : 18
  const R = (id: string) => snapRect(DESK.find((b) => b.id === id) as WsBox, w, h, u, s.th)
  const work = R('c2'), need = R('c3'), rail = R('rail')
  const cx = work.x + work.w / 2, cy = work.y + work.h / 2
  const tone = (c: number[], a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
  if (s.th === 'gundam') {
    // Grid lines warm up near the working card; a plotter crosshair hops between intersections.
    for (let x = 0; x <= w; x += u) { const k = Math.max(0, 1 - Math.abs(x - cx) / (work.w * 0.9)); if (k > 0) { g.fillStyle = tone(s.work, 0.4 * k); g.fillRect(x, 0, 1, h) } }
    for (let y = 0; y <= h; y += u) { const k = Math.max(0, 1 - Math.abs(y - cy) / (work.h * 0.9)); if (k > 0) { g.fillStyle = tone(s.work, 0.4 * k); g.fillRect(0, y, w, 1) } }
    const hop = Math.floor(t / 0.9), p = (t / 0.9) % 1
    const pt = (i: number) => [work.x + u * Math.floor(((Math.sin(i * 12.9) + 1) / 2) * (work.w / u + 1)), work.y + u * Math.floor(((Math.sin(i * 7.3) + 1) / 2) * (work.h / u + 1))]
    const [ax, ay] = pt(hop), [bx, by] = pt(hop + 1)
    const sv = (x: number) => { const k = Math.min(1, x / 0.35); return 1 - Math.exp(-7 * k) * Math.cos(9 * k) }
    const px = ax + (bx - ax) * sv(p), py = ay + (by - ay) * sv(Math.max(0, p - 0.3))
    g.strokeStyle = tone(s.work, 0.9); g.lineWidth = 1
    g.beginPath(); g.moveTo(px - 9, py); g.lineTo(px + 9, py); g.moveTo(px, py - 9); g.lineTo(px, py + 9); g.stroke()
    g.strokeRect(px - 4, py - 4, 8, 8)
    // Dimension line above the working card.
    const dy = work.y - 8
    g.strokeStyle = tone(s.dim, 0.8); g.beginPath(); g.moveTo(work.x, dy); g.lineTo(work.x + work.w, dy); g.moveTo(work.x, dy - 4); g.lineTo(work.x, dy + 4); g.moveTo(work.x + work.w, dy - 4); g.lineTo(work.x + work.w, dy + 4); g.stroke()
    g.font = `600 8px ${s.num}`; g.fillStyle = tone(s.dim, 1); g.fillText(`RUN ${String(Math.floor(t * 7) % 1000).padStart(3, '0')}`, work.x + 4, dy - 3)
    // The ask: a slow caution sweep along the card's top edge.
    const sw = ((t * 0.6) % 1) * need.w
    g.fillStyle = tone(s.need, 0.8); g.fillRect(need.x + sw - 10, need.y - 3, 20, 2)
  } else if (s.th === 'cyber') {
    // Circuit board: a faint line grid that glows near work, packets with trails running the
    // traces from the rail, square pulses stepping out from the ask, one slow raster sweep.
    for (let x = 0; x <= w; x += u) {
      const k = Math.max(0, 1 - Math.abs(x - cx) / (work.w * 0.8))
      g.fillStyle = tone(s.work, 0.05 + 0.25 * k); g.fillRect(x, 0, 1, h)
    }
    for (let y = 0; y <= h; y += u) {
      const k = Math.max(0, 1 - Math.abs(y - cy) / (work.h * 0.8))
      g.fillStyle = tone(s.work, 0.05 + 0.25 * k); g.fillRect(0, y, w, 1)
    }
    const ncx = need.x + need.w / 2, ncy = need.y + need.h / 2
    const step = Math.floor((t * 3) % 6)
    g.shadowColor = tone(s.need, 1); g.shadowBlur = 8; g.lineWidth = 1
    for (let i = 0; i < 2; i++) {
      const r = (step + i * 3) % 6, d = u * (r + 1)
      g.strokeStyle = tone(s.need, 0.7 * (1 - r / 6))
      g.strokeRect(ncx - need.w / 2 - d, ncy - need.h / 2 - d, need.w + 2 * d, need.h + 2 * d)
    }
    g.shadowBlur = 0
    for (let i = 0; i < 3; i++) {
      const sx = rail.x + rail.w, sy = rail.y + u * (1 + i * 2), ex = work.x, ey = cy
      const corner = sx + Math.round(((ex - sx) * (0.35 + i * 0.15)) / u) * u
      const at = (p: number) => {
        const l1 = corner - sx, l2 = Math.abs(ey - sy), l3 = ex - corner, L = l1 + l2 + l3, d = p * L
        if (d < l1) return [sx + d, sy]
        if (d < l1 + l2) return [corner, sy + Math.sign(ey - sy) * (d - l1)]
        return [corner + (d - l1 - l2), ey]
      }
      const p = (t * 0.35 + i / 3) % 1
      g.shadowColor = tone(s.work, 1); g.shadowBlur = 8
      for (let k = 0; k < 10; k++) {
        const q = p - k * 0.012
        if (q < 0) break
        const [x, y] = at(q)
        g.fillStyle = tone(s.work, 0.9 * (1 - k / 10)); g.fillRect(x - 1.5, y - 1.5, 3, 3)
      }
      g.shadowBlur = 0
    }
    const sy = ((t * 0.18) % 1) * (h + 40) - 20
    const gr = g.createLinearGradient(0, sy - 20, 0, sy)
    gr.addColorStop(0, tone(s.work, 0)); gr.addColorStop(1, tone(s.work, 0.12))
    g.fillStyle = gr; g.fillRect(0, sy - 20, w, 20)
    g.fillStyle = tone(s.work, 0.35); g.fillRect(0, sy, w, 1)
  } else {
    // Modern: a calm dot field. Dots swell under a soft light orbiting the working card and a
    // round ripple leaves the ask now and then. No glow, no hard edges.
    const lx = cx + Math.cos(t * 0.6) * work.w * 0.4, ly = cy + Math.sin(t * 0.6) * work.h * 0.4
    const ncx = need.x + need.w / 2, ncy = need.y + need.h / 2, rip = ((t * 0.35) % 1) * 160
    for (let x = 0; x <= w; x += u) for (let y = 0; y <= h; y += u) {
      const dw = Math.hypot(x - lx, y - ly), dn = Math.hypot(x - ncx, y - ncy)
      const kw = Math.max(0, 1 - dw / 90), kn = Math.max(0, 1 - Math.abs(dn - rip) / 22) * (1 - rip / 160)
      const c = kn > kw ? s.need : s.work, k = Math.max(kw, kn)
      g.fillStyle = k < 0.03 ? tone(s.dim, 0.12) : tone(c, 0.15 + 0.6 * k)
      g.beginPath(); g.arc(x, y, 1 + 1.6 * k, 0, 7); g.fill()
    }
  }
}

export function Workspace({ mode, still, h = 240 }: { mode: WsMode; still: boolean; h?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const cv = useCanvas(living, still || mode !== 'living')
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const th = (root.closest('[data-theme]')?.getAttribute('data-theme') ?? 'modern') as ThemeName
    root.classList.add('th-' + th)
    const st = new Stage(root, th)
    if (mode === 'living' || still) {
      const lay = mode === 'expand' && still ? DETAIL : DESK
      lay.forEach((b) => st.make(b))
      if (mode === 'lock' && still) st.els.get('c3')?.classList.add('t-need', 'locked')
    } else {
      void PROGRAMS[mode](st)
    }
    return () => { st.alive = false; root.getAnimations({ subtree: true }).forEach((a) => a.cancel()); st.clear(); root.querySelectorAll('.mx-ret, .mx-ws-scan, .mx-ws-spark').forEach((e) => e.remove()) }
  }, [mode, still])
  return (
    <div className="mx-ws" style={{ height: h }}>
      {mode === 'living' && <canvas ref={cv} className="mx-ws-bg" />}
      <div ref={ref} className="mx-ws-layer" />
    </div>
  )
}
