// Living background (Lab W7, item_404): the page's own grid comes alive around what matters. Drawn on a
// canvas under the page's pieces and aligned to the theme's grid (gundam lines every 24 px, dots every
// 18 px). Only the live parts are drawn: the idle grid stays the theme's own background.
//   gundam: a drafting machine measures the working panel (see gundam()), a caution hatch marks the ask.
//   cyber:  only the page's dots light: running lights, packets from the rail, stepped pulses (see cyber()).
//   modern: dots swell under a soft light orbiting the working row, a ripple leaves the row to answer.
// Time comes from an endless animation, so a recording (scripts/page-reel.mjs) can seek it.
import { readStyle, rgba, type Style } from './loop'
import type { RGB } from '../hero/vec'

type R = { x: number; y: number; w: number; h: number }
type Scene = { work: R | null; need: R | null; s: Style; holes: R[] }

const visible = (r: DOMRect, m: DOMRect) => r.width > 0 && r.bottom > m.top + 8 && r.top < m.bottom - 8
const local = (r: DOMRect, m: DOMRect): R => ({ x: r.left - m.left, y: r.top - m.top, w: r.width, h: r.height })

// The panel that holds an element: its outermost ancestor with a look, below the page. The background only
// shows between panels, so the effects run around the panel, not around the row inside it.
function panelOf(el: HTMLElement, main: HTMLElement, hasLook: (cs: CSSStyleDeclaration) => boolean): HTMLElement {
  let p = el
  for (let a = el.parentElement; a && a !== main; a = a.parentElement) if (hasLook(getComputedStyle(a))) p = a
  return p
}

// The first visible working marker.
function workMark(main: HTMLElement, m: DOMRect): HTMLElement | null {
  for (const el of main.querySelectorAll<HTMLElement>('.c-w')) if (visible(el.getBoundingClientRect(), m)) return el
  return null
}

export function startLiving(main: HTMLElement, needTarget: (main: HTMLElement) => HTMLElement | null, hasLook: (cs: CSSStyleDeclaration) => boolean, pieces: (main: HTMLElement) => HTMLElement[]) {
  if (main.querySelector(':scope > .mx-live')) return
  const cv = document.createElement('canvas')
  cv.className = 'mx-live'
  cv.setAttribute('aria-hidden', 'true')
  main.prepend(cv)
  const g = cv.getContext('2d')
  if (!g) return
  const clock = cv.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1000, iterations: Infinity })
  let scene: Scene | null = null, seenAt = -1e9, m = main.getBoundingClientRect()
  const look = () => {
    m = main.getBoundingClientRect()
    const box = (el: HTMLElement | null) => (el ? local(panelOf(el, main, hasLook).getBoundingClientRect(), m) : null)
    scene = { work: box(workMark(main, m)), need: box(needTarget(main)), s: readStyle(main), holes: pieces(main).map((p) => local(p.getBoundingClientRect(), m)) }
  }
  addEventListener('resize', () => { seenAt = -1e9 })
  main.addEventListener('scroll', () => { seenAt = -1e9 }, { passive: true })
  const frame = (now: number) => {
    requestAnimationFrame(frame)
    if (!cv.isConnected) main.prepend(cv)
    if (now - seenAt > 1000) { seenAt = now; look() }
    const dpr = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(m.width), h = Math.round(m.height)
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
      Object.assign(cv.style, { left: m.left + 'px', top: m.top + 'px', width: w + 'px', height: h + 'px' })
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    if (!scene) return
    draw(g, w, h, Number(clock.currentTime ?? 0) / 1000, scene)
    // The background lives between the pieces: nothing is drawn under a panel (some themes' panels are see-through).
    for (const r of scene.holes) g.clearRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2)
  }
  requestAnimationFrame(frame)
}

// A point going round a panel, `o` px outside its edge, at lap fraction f.
function around(r: R, o: number, f: number): [number, number] {
  const x = r.x - o, y = r.y - o, w = r.w + 2 * o, h = r.h + 2 * o, L = 2 * (w + h)
  let d = (((f % 1) + 1) % 1) * L
  if (d < w) return [x + d, y]; d -= w
  if (d < h) return [x + w, y + d]; d -= h
  if (d < w) return [x + w - d, y + h]; d -= w
  return [x, y + h - d]
}
// Distance from a point to a panel's edge, 0 inside.
const out = (r: R, x: number, y: number) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h))

function draw(g: CanvasRenderingContext2D, w: number, h: number, t: number, scene: Scene) {
  const { work, need, s } = scene
  const u = s.th === 'gundam' ? 24 : 18
  if (s.th === 'gundam') gundam(g, w, h, t, u, scene)
  else if (s.th === 'cyber') cyber(g, w, h, t, u, scene)
  else {
    // Modern: the page's dots (centred in 18 px cells) swell under a soft light orbiting the working panel
    // and a round ripple leaves the ask's panel. Only lit dots are drawn.
    const [lx, ly] = work ? around(work, u, t * 0.6 / (2 * Math.PI)) : [-1e4, -1e4]
    const rip = ((t * 0.35) % 1) * 160
    for (let x = u / 2; x <= w; x += u) for (let y = u / 2; y <= h; y += u) {
      const dw = Math.hypot(x - lx, y - ly), dn = need ? out(need, x, y) : 1e4
      const kw = Math.max(0, 1 - dw / 90), kn = Math.max(0, 1 - Math.abs(dn - rip) / 22) * (1 - rip / 160)
      const k = Math.max(kw, kn)
      if (k < 0.03) continue
      g.fillStyle = rgba(kn > kw ? s.need : s.work, 0.15 + 0.6 * k)
      g.beginPath(); g.arc(x, y, 1 + 1.6 * k, 0, 7); g.fill()
    }
  }
}

// Free gutter on each side of a panel: distance to the nearest other piece facing it (or the page edge).
function room(r: R, holes: R[], w: number, h: number) {
  const apart = (q: R) => q.x + q.w <= r.x + 1 || q.x >= r.x + r.w - 1 || q.y + q.h <= r.y + 1 || q.y >= r.y + r.h - 1
  const others = holes.filter(apart)
  const ox = (q: R) => q.x < r.x + r.w && q.x + q.w > r.x, oy = (q: R) => q.y < r.y + r.h && q.y + q.h > r.y
  let top = r.y, bottom = h - r.y - r.h, left = r.x, right = w - r.x - r.w
  for (const q of others) {
    if (ox(q) && q.y + q.h <= r.y) top = Math.min(top, r.y - q.y - q.h)
    if (ox(q) && q.y >= r.y + r.h) bottom = Math.min(bottom, q.y - r.y - r.h)
    if (oy(q) && q.x + q.w <= r.x) left = Math.min(left, r.x - q.x - q.w)
    if (oy(q) && q.x >= r.x + r.w) right = Math.min(right, q.x - r.x - r.w)
  }
  return { top, bottom, left, right }
}

// A drafting arrowhead at (x, y) pointing along (dx, dy).
function arrow(g: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number) {
  g.beginPath(); g.moveTo(x, y); g.lineTo(x - dx * 5 - dy * 2.5, y - dy * 5 + dx * 2.5); g.lineTo(x - dx * 5 + dy * 2.5, y - dy * 5 - dx * 2.5); g.closePath(); g.fill()
}

// Gundam: a drafting machine works over the blueprint. Grid lines warm up around the working panel, its corners
// get registration marks, extension and dimension lines measure it in grid units, a plotter head with its two
// arms hops between grid points around it and inks a tick where it lands, a RUN counter turns. The panel to
// answer gets a scrolling caution hatch and blinking corner brackets.
function gundam(g: CanvasRenderingContext2D, w: number, h: number, t: number, u: number, { work, need, s, holes }: Scene) {
  g.lineWidth = 1
  if (work) {
    const cx = work.x + work.w / 2, cy = work.y + work.h / 2
    for (let x = 0; x <= w; x += u) { const k = Math.max(0, 1 - Math.abs(x - cx) / (work.w * 0.9)); if (k > 0) { g.fillStyle = rgba(s.work, 0.3 * k); g.fillRect(x, 0, 1, h) } }
    for (let y = 0; y <= h; y += u) { const k = Math.max(0, 1 - Math.abs(y - cy) / (work.h * 0.9)); if (k > 0) { g.fillStyle = rgba(s.work, 0.3 * k); g.fillRect(0, y, w, 1) } }
    const rm = room(work, holes, w, h)
    const L = work.x, T = work.y, Rr = work.x + work.w, B = work.y + work.h
    // Registration marks on the corners.
    g.strokeStyle = rgba(s.work, 0.95)
    g.beginPath()
    for (const [x, y, sx, sy] of [[L, T, -1, -1], [Rr, T, 1, -1], [Rr, B, 1, 1], [L, B, -1, 1]]) {
      const ox = x + sx * 3.5, oy = y + sy * 3.5
      g.moveTo(ox, oy - sy * 10); g.lineTo(ox, oy); g.lineTo(ox - sx * 10, oy)
    }
    g.stroke()
    // Width: extension lines out of the side with more room, a dimension line with arrowheads, the size in grid units.
    const font = `600 8px ${s.num}`
    g.font = font
    const draft = (k: number) => Math.min(1, Math.max(0, k)) // drawing progress, the pen redraws every cycle
    const cyc = (t % 6) / 6, pw = draft(cyc / 0.25), ph = draft((cyc - 0.12) / 0.25)
    const up = rm.top >= rm.bottom, gapH = Math.max(rm.top, rm.bottom)
    if (gapH >= 6) {
      const off = Math.min(gapH - 3, 12), dy = up ? T - off : B + off, ey = up ? dy - 3 : dy + 3
      g.strokeStyle = rgba(s.dim, 0.9); g.fillStyle = rgba(s.dim, 0.95)
      g.beginPath(); g.moveTo(L, up ? T - 2 : B + 2); g.lineTo(L, ey); g.moveTo(Rr, up ? T - 2 : B + 2); g.lineTo(Rr, ey); g.stroke()
      const x1 = L + (Rr - L) * pw
      g.beginPath(); g.moveTo(L, dy); g.lineTo(x1, dy); g.stroke()
      if (pw > 0) arrow(g, L, dy, -1, 0)
      if (pw >= 1) arrow(g, Rr, dy, 1, 0)
      if (pw >= 1) {
        const lab = `W ${Math.round(work.w / u)}U`, lw = g.measureText(lab).width + 8, lx = (L + Rr) / 2 - lw / 2
        g.clearRect(lx, dy - 5, lw, 10); g.fillText(lab, lx + 4, dy + 3)
        const run = `RUN ${String(Math.floor(t * 7) % 1000).padStart(3, '0')}`
        g.fillStyle = rgba(s.work, 1); g.clearRect(L + 8, dy - 5, g.measureText(run).width + 8, 10); g.fillText(run, L + 12, dy + 3)
      }
    }
    // Height: the same on the side with more room.
    const lft = rm.left >= rm.right, gapV = Math.max(rm.left, rm.right)
    if (gapV >= 6) {
      const off = Math.min(gapV - 3, 12), dx = lft ? L - off : Rr + off, ex = lft ? dx - 3 : dx + 3
      g.strokeStyle = rgba(s.dim, 0.9); g.fillStyle = rgba(s.dim, 0.95)
      g.beginPath(); g.moveTo(lft ? L - 2 : Rr + 2, T); g.lineTo(ex, T); g.moveTo(lft ? L - 2 : Rr + 2, B); g.lineTo(ex, B); g.stroke()
      const y1 = T + (B - T) * ph
      g.beginPath(); g.moveTo(dx, T); g.lineTo(dx, y1); g.stroke()
      if (ph > 0) arrow(g, dx, T, 0, -1)
      if (ph >= 1) {
        arrow(g, dx, B, 0, 1)
        const lab = `H ${Math.round(work.h / u)}U`, lw = g.measureText(lab).width + 8
        g.save(); g.translate(dx, (T + B) / 2); g.rotate(-Math.PI / 2); g.clearRect(-lw / 2, -5, lw, 10); g.fillText(lab, -lw / 2 + 4, 3); g.restore()
      }
    }
    // The plotter head: hops on the servo between grid points around the panel, its arms run across the page
    // (they only show in the gutters), it reads out its grid position and inks a tick where it lands.
    const ring: [number, number][] = []
    const gx0 = Math.floor(L / u) * u, gx1 = Math.ceil(Rr / u) * u, gy0 = Math.floor(T / u) * u, gy1 = Math.ceil(B / u) * u
    for (let x = gx0; x <= gx1; x += u) ring.push([x, gy0], [x, gy1])
    for (let y = gy0 + u; y < gy1; y += u) ring.push([gx0, y], [gx1, y])
    const pt = (i: number) => ring[Math.floor(((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * ring.length)]
    const hop = Math.floor(t / 0.9), p = (t / 0.9) % 1
    const [ax, ay] = pt(hop), [bx, by] = pt(hop + 1)
    const sv = (x: number) => { const k = Math.min(1, x / 0.35); return 1 - Math.exp(-7 * k) * Math.cos(9 * k) }
    const px = ax + (bx - ax) * sv(p), py = ay + (by - ay) * sv(Math.max(0, p - 0.3))
    for (let k = 1; k <= 4; k++) {
      const [tx, ty] = pt(hop + 1 - k)
      g.strokeStyle = rgba(s.work, 0.7 * (1 - k / 5))
      g.beginPath(); g.moveTo(tx - 3, ty - 3); g.lineTo(tx + 3, ty + 3); g.moveTo(tx - 3, ty + 3); g.lineTo(tx + 3, ty - 3); g.stroke()
    }
    g.strokeStyle = rgba(s.work, 0.35); g.setLineDash([2, 3])
    g.beginPath(); g.moveTo(0, py + 0.5); g.lineTo(w, py + 0.5); g.moveTo(px + 0.5, 0); g.lineTo(px + 0.5, h); g.stroke()
    g.setLineDash([])
    g.strokeStyle = rgba(s.work, 1)
    g.beginPath(); g.moveTo(px - 12, py + 0.5); g.lineTo(px - 3, py + 0.5); g.moveTo(px + 3, py + 0.5); g.lineTo(px + 12, py + 0.5)
    g.moveTo(px + 0.5, py - 12); g.lineTo(px + 0.5, py - 3); g.moveTo(px + 0.5, py + 3); g.lineTo(px + 0.5, py + 12); g.stroke()
    g.strokeRect(px - 5.5, py - 5.5, 12, 12)
    const xy = `X${String(Math.round(px / u)).padStart(3, '0')} Y${String(Math.round(py / u)).padStart(3, '0')}`
    g.fillStyle = rgba(s.work, 1); g.fillText(xy, px + 9, py - 8)
  }
  if (need) {
    // The ask: a caution hatch scrolls along the panel's top edge, corner brackets blink.
    const y = need.y - 6, x0 = need.x, x1 = need.x + need.w
    g.save(); g.beginPath(); g.rect(x0, y, need.w, 4); g.clip()
    g.fillStyle = rgba(s.need, 0.85)
    const sh = (t * 12) % 8
    for (let x = x0 - 8 + sh; x < x1 + 8; x += 8) { g.beginPath(); g.moveTo(x, y + 4); g.lineTo(x + 4, y); g.lineTo(x + 8, y); g.lineTo(x + 4, y + 4); g.fill() }
    g.restore()
    const on = (t * 1.4) % 1 < 0.6
    g.strokeStyle = rgba(s.need, on ? 1 : 0.35)
    g.beginPath()
    for (const [x, yy, sx, sy] of [[x0, need.y, -1, -1], [x1, need.y, 1, -1], [x1, need.y + need.h, 1, 1], [x0, need.y + need.h, -1, 1]]) {
      const ox = x + sx * 3.5, oy = yy + sy * 3.5
      g.moveTo(ox, oy - sy * 12); g.lineTo(ox, oy); g.lineTo(ox - sx * 12, oy)
    }
    g.stroke()
  }
}

// Cyber: everything lives on the page's own dot lattice (dots centred in 18 px cells); no lines. Running lights
// chase round the working panel, data packets hop in cell by cell from the rail, the ring around the ask
// pulses outward in steps, and now and then a row of dots glitches.
function cyber(g: CanvasRenderingContext2D, w: number, h: number, t: number, u: number, { work, need, s, holes }: Scene) {
  const c = (v: number) => Math.round((v - u / 2) / u) * u + u / 2 // nearest dot centre
  // A dot lights only in the open: never on or near any panel's edge.
  const free = (x: number, y: number) => !holes.some((q) => x > q.x - 3 && x < q.x + q.w + 3 && y > q.y - 3 && y < q.y + q.h + 3)
  const dot = (x: number, y: number, col: RGB, a: number, r = 1.5) => { if (!free(x, y)) return; g.fillStyle = rgba(col, a); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() }
  const ringOf = (r: R, d: number) => {
    // Dot centres on the ring d cells outside a panel, in order round it.
    // A dot keeps 4 px off the panel's edge, so it never sits on a border.
    const x0 = Math.floor((r.x - 4 - u / 2) / u) * u + u / 2 - (d - 1) * u, x1 = Math.ceil((r.x + r.w + 4 - u / 2) / u) * u + u / 2 + (d - 1) * u
    const y0 = Math.floor((r.y - 4 - u / 2) / u) * u + u / 2 - (d - 1) * u, y1 = Math.ceil((r.y + r.h + 4 - u / 2) / u) * u + u / 2 + (d - 1) * u
    const pts: [number, number][] = []
    for (let x = x0; x < x1; x += u) pts.push([x, y0])
    for (let y = y0; y < y1; y += u) pts.push([x1, y])
    for (let x = x1; x > x0; x -= u) pts.push([x, y1])
    for (let y = y1; y > y0; y -= u) pts.push([x0, y])
    return pts
  }
  g.shadowBlur = 6
  if (work) {
    const ring = ringOf(work, 1), n = ring.length
    // Two running lights chase round the panel, a cell at a time.
    g.shadowColor = rgba(s.work, 1)
    for (const off of [0, Math.floor(n / 2)]) {
      const head = Math.floor(t * 14) + off
      for (let k = 0; k < 9; k++) { const [x, y] = ring[(((head - k) % n) + n) % n]; dot(x, y, s.work, 1 - k / 9, k === 0 ? 2.2 : 1.6) }
    }
    // Packets hop in from the rail on L traces, cell by cell.
    const ex = ring.reduce((m, [x]) => Math.max(m, x), 0), cy = c(work.y + work.h / 2)
    for (let i = 0; i < 3; i++) {
      const sy = c(work.y + work.h + u * (1.5 + i * 2.5)), corner = c(ex + (w - ex) * (0.3 + i * 0.2))
      const path: [number, number][] = []
      for (let x = c(w - u / 2); x > corner; x -= u) path.push([x, sy])
      for (let y = sy; y > cy; y -= u) path.push([corner, y])
      for (let x = corner; x >= ex; x -= u) path.push([x, cy])
      const len = path.length + 10, at = Math.floor(t * 16 + i * 17) % len
      for (let k = 0; k < 6; k++) { const q = at - k; if (q >= 0 && q < path.length) dot(path[q][0], path[q][1], s.work, 0.95 * (1 - k / 6), k === 0 ? 2 : 1.5) }
    }
  }
  if (need) {
    // Stepped pulses: the rings 1 to 4 cells out light one after the other.
    g.shadowColor = rgba(s.need, 1)
    const step = Math.floor(t * 6) % 6
    if (step < 4) for (const [x, y] of ringOf(need, step + 1)) dot(x, y, s.need, 0.9 * (1 - step / 4), 1.6)
  }
  // Glitch: every few seconds a run of dots on one row flashes and jitters for a few frames.
  const gi = Math.floor(t / 2.6), gp = t / 2.6 - gi
  if (gp < 0.05) {
    const rnd = (k: number) => ((Math.sin((gi + k) * 78.233) * 43758.5453) % 1 + 1) % 1
    const y = c(rnd(1) * h), x0 = c(rnd(2) * w), jit = Math.floor(gp * 60) % 2 ? u : 0
    g.shadowColor = rgba(s.accent, 1)
    for (let k = 0; k < 4 + Math.floor(rnd(3) * 8); k++) dot(x0 + jit + k * u, y, s.accent, 0.9, 1.6)
  }
  g.shadowBlur = 0
}
