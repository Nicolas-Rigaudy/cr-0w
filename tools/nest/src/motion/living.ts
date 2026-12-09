// Living background (Lab W7, item_404): the page's own grid comes alive around what matters. Drawn on a
// canvas under the page's pieces and aligned to the theme's grid (gundam lines every 24 px, dots every
// 18 px). Only the live parts are drawn: the idle grid stays the theme's own background.
//   gundam: grid lines warm up around the working row, a plotter crosshair hops over it, a dimension
//           line with a RUN counter sits above it, a caution sweep runs along the row to answer.
//   cyber:  grid traces glow around the working row, packets run in from the rail, square pulses
//           step out from the row to answer, one slow raster sweep crosses the page.
//   modern: dots swell under a soft light orbiting the working row, a ripple leaves the row to answer.
// Time comes from an endless animation, so a recording (scripts/page-reel.mjs) can seek it.
import { readStyle, rgba, type Style } from './loop'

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

function draw(g: CanvasRenderingContext2D, w: number, h: number, t: number, { work, need, s }: Scene) {
  const u = s.th === 'gundam' ? 24 : 18
  if (s.th === 'gundam') {
    if (work) {
      const cx = work.x + work.w / 2, cy = work.y + work.h / 2
      // Grid lines warm up near the working row (only where they warm: the idle grid is the page's own).
      for (let x = 0; x <= w; x += u) { const k = Math.max(0, 1 - Math.abs(x - cx) / (work.w * 0.9)); if (k > 0) { g.fillStyle = rgba(s.work, 0.4 * k); g.fillRect(x, 0, 1, h) } }
      for (let y = 0; y <= h; y += u) { const k = Math.max(0, 1 - Math.abs(y - cy) / (work.h * 0.9)); if (k > 0) { g.fillStyle = rgba(s.work, 0.4 * k); g.fillRect(0, y, w, 1) } }
      // A plotter crosshair hops between grid intersections on the lines just above and below the panel,
      // on the servo.
      const gx0 = Math.ceil(work.x / u) * u, nx = Math.max(1, Math.floor(work.w / u))
      const above = Math.floor((work.y - 1) / u) * u, below = Math.ceil((work.y + work.h + 1) / u) * u
      const hop = Math.floor(t / 0.9), p = (t / 0.9) % 1
      const pt = (i: number) => [gx0 + u * Math.floor(((Math.sin(i * 12.9) + 1) / 2) * nx), Math.sin(i * 7.3) > 0 ? above : below]
      const [ax, ay] = pt(hop), [bx, by] = pt(hop + 1)
      const sv = (x: number) => { const k = Math.min(1, x / 0.35); return 1 - Math.exp(-7 * k) * Math.cos(9 * k) }
      const px = ax + (bx - ax) * sv(p), py = ay + (by - ay) * sv(Math.max(0, p - 0.3))
      g.strokeStyle = rgba(s.work, 0.9); g.lineWidth = 1
      g.beginPath(); g.moveTo(px - 9, py); g.lineTo(px + 9, py); g.moveTo(px, py - 9); g.lineTo(px, py + 9); g.stroke()
      g.strokeRect(px - 4, py - 4, 8, 8)
      // Dimension line above the working row.
      const dy = work.y - 8
      g.strokeStyle = rgba(s.dim, 0.8); g.beginPath(); g.moveTo(work.x, dy); g.lineTo(work.x + work.w, dy); g.moveTo(work.x, dy - 4); g.lineTo(work.x, dy + 4); g.moveTo(work.x + work.w, dy - 4); g.lineTo(work.x + work.w, dy + 4); g.stroke()
      g.font = `600 8px ${s.num}`; g.fillStyle = rgba(s.dim, 1); g.fillText(`RUN ${String(Math.floor(t * 7) % 1000).padStart(3, '0')}`, work.x + 4, dy - 3)
    }
    if (need) {
      // The ask: a slow caution sweep along the row's top edge.
      const sw = ((t * 0.6) % 1) * need.w
      g.fillStyle = rgba(s.need, 0.8); g.fillRect(need.x + sw - 10, need.y - 3, 20, 2)
    }
  } else if (s.th === 'cyber') {
    if (work) {
      const cx = work.x + work.w / 2, cy = work.y + work.h / 2
      for (let x = 0; x <= w; x += u) { const k = Math.max(0, 1 - Math.abs(x - cx) / (work.w * 0.8)); if (k > 0) { g.fillStyle = rgba(s.work, 0.25 * k); g.fillRect(x, 0, 1, h) } }
      for (let y = 0; y <= h; y += u) { const k = Math.max(0, 1 - Math.abs(y - cy) / (work.h * 0.8)); if (k > 0) { g.fillStyle = rgba(s.work, 0.25 * k); g.fillRect(0, y, w, 1) } }
      // Packets with trails run L-shaped traces in from the rail (the page's right edge) to the row.
      for (let i = 0; i < 3; i++) {
        const sx = w, sy = Math.round((work.y + work.h + u * (1 + i * 2)) / u) * u, ex = work.x + work.w, ey = Math.round(cy / u) * u
        const corner = sx - Math.round(((sx - ex) * (0.35 + i * 0.15)) / u) * u
        const at = (q: number) => {
          const l1 = sx - corner, l2 = Math.abs(ey - sy), l3 = corner - ex, d = q * (l1 + l2 + l3)
          if (d < l1) return [sx - d, sy]
          if (d < l1 + l2) return [corner, sy + Math.sign(ey - sy) * (d - l1)]
          return [corner - (d - l1 - l2), ey]
        }
        const p = (t * 0.35 + i / 3) % 1
        g.shadowColor = rgba(s.work, 1); g.shadowBlur = 8
        for (let k = 0; k < 10; k++) {
          const q = p - k * 0.012
          if (q < 0) break
          const [x, y] = at(q)
          g.fillStyle = rgba(s.work, 0.9 * (1 - k / 10)); g.fillRect(x - 1.5, y - 1.5, 3, 3)
        }
        g.shadowBlur = 0
      }
    }
    if (need) {
      // Square pulses step out from the ask.
      const step = Math.floor((t * 3) % 6)
      g.shadowColor = rgba(s.need, 1); g.shadowBlur = 8; g.lineWidth = 1
      for (let i = 0; i < 2; i++) {
        const r = (step + i * 3) % 6, d = u * (r + 1) * 0.5
        g.strokeStyle = rgba(s.need, 0.7 * (1 - r / 6))
        g.strokeRect(need.x - d + 0.5, need.y - d + 0.5, need.w + 2 * d, need.h + 2 * d)
      }
      g.shadowBlur = 0
    }
    // One slow raster sweep crosses the page.
    const sy = ((t * 0.18) % 1) * (h + 40) - 20
    const gr = g.createLinearGradient(0, sy - 20, 0, sy)
    gr.addColorStop(0, rgba(s.work, 0)); gr.addColorStop(1, rgba(s.work, 0.12))
    g.fillStyle = gr; g.fillRect(0, sy - 20, w, 20)
    g.fillStyle = rgba(s.work, 0.35); g.fillRect(0, sy, w, 1)
  } else {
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
