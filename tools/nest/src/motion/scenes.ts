// Canvas scenes for the Motion Lab (req_036): what a running agent is doing, drawn as a small
// living scene, and ambient presence pieces (planets, fields). Every scene takes the theme's
// colours and moves in the theme's own way: cyber glows and scans, gundam steps like a machine
// with part codes, modern eases softly.
import { castPlanets, type Body, type Cast } from '../hero/planets'
import { add, clamp, cross, dot, mul, norm, sub, V, type RGB, type V3 } from '../hero/vec'
import { mixc, rgba, type Draw, type Style } from './loop'

const fract = (x: number) => x - Math.floor(x)
const ease = (x: number) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k) }
const hash = (i: number) => fract(Math.sin(i * 127.1 + 311.7) * 43758.5453)
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1)

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}

// A screen or card frame in the theme's shape. a = opening (0..1).
function frame(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, s: Style, tone: RGB, code = '', a = 1) {
  g.save()
  g.globalAlpha *= a
  if (s.th === 'cyber') {
    const k = 6
    g.beginPath()
    g.moveTo(x + k, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h - k); g.lineTo(x + w - k, y + h); g.lineTo(x, y + h); g.lineTo(x, y + k); g.closePath()
    g.fillStyle = rgba(tone, 0.07); g.fill()
    g.shadowColor = rgba(tone, 0.8); g.shadowBlur = 8
    g.strokeStyle = rgba(tone, 0.85); g.lineWidth = 1; g.stroke()
  } else if (s.th === 'gundam') {
    g.fillStyle = rgba(s.panel, 0.9); g.fillRect(x, y, w, h)
    g.strokeStyle = rgba(s.line, 1); g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
    g.strokeStyle = rgba(tone, 1); g.lineWidth = 2
    const c = 7
    for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      g.beginPath(); g.moveTo(cx, cy + dy * c); g.lineTo(cx, cy); g.lineTo(cx + dx * c, cy); g.stroke()
    }
    if (code) { g.font = `600 8px ${s.num}`; g.fillStyle = rgba(tone, 1); g.fillText(code, x + 4, y + h - 4) }
  } else {
    rr(g, x, y, w, h, 8)
    g.fillStyle = rgba(tone, 0.08); g.fill()
    g.strokeStyle = rgba(tone, 0.35); g.lineWidth = 1; g.stroke()
  }
  g.restore()
}

function text(g: CanvasRenderingContext2D, t: string, x: number, y: number, s: Style, c: RGB, size = 9, a = 1) {
  g.font = `${size}px ${s.num}`
  g.fillStyle = rgba(c, a)
  g.fillText(t, x, y)
}

// Text bars, the way code or a page reads at a distance.
function bars(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, s: Style, c: RGB, seed: number, off = 0, lh = 6) {
  g.save()
  g.beginPath(); g.rect(x, y, w, h); g.clip()
  const first = Math.floor(off / lh)
  for (let i = first; i < first + Math.ceil(h / lh) + 1; i++) {
    const yy = y + i * lh - off
    const ind = hash(seed + i * 3.1) < 0.3 ? 8 : 0
    const ww = (0.35 + 0.6 * hash(seed + i)) * (w - ind)
    g.fillStyle = rgba(c, hash(seed + i * 7.7) < 0.15 ? 0.9 : 0.35)
    if (s.th === 'modern') { rr(g, x + ind, yy, ww, 2.5, 1.25); g.fill() } else g.fillRect(x + ind, yy, ww, 2)
  }
  g.restore()
}

function scanlines(g: CanvasRenderingContext2D, w: number, h: number, s: Style, t: number) {
  if (s.th !== 'cyber') return
  g.fillStyle = rgba(s.work, 0.04)
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1)
  const y = fract(t * 0.35) * h
  const gr = g.createLinearGradient(0, y - 18, 0, y)
  gr.addColorStop(0, rgba(s.work, 0)); gr.addColorStop(1, rgba(s.work, 0.12))
  g.fillStyle = gr; g.fillRect(0, y - 18, w, 18)
}

// ---- Work scenes (agent last_action kind) ----

const DOMAINS = ['docs.rs', 'github.com', 'mdn', 'stackoverflow', 'arxiv.org', 'npmjs.com', 'go.dev', 'wiki']

// Web search: a query types out, then holo screens open one after another, scroll a source and
// close. Small drones hold each screen's corners.
// Gundam motion is a servo, never a step: fast travel, a hair past the mark, hard settle.
const servo = (x: number) => (x >= 1 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(5 * x))
const snap = (x: number) => x * x * x

export const web: Draw = (g, w, h, t, s) => {
  const q = 'cache invalidation on route change'
  const n = Math.floor(t * 16) % (q.length + 24)
  const bar = 12, top = 8
  frame(g, bar, top, w - 2 * bar, 16, s, s.dim)
  text(g, '⌕ ' + q.slice(0, n) + (Math.floor(t * 2) % 2 ? '▌' : ' '), bar + 6, top + 11, s, s.fg, 9)
  const N = 3, gap = 10, pw = (w - 2 * bar - gap * (N - 1)) / N, y0 = top + 26, ph = h - y0 - 10
  for (let i = 0; i < N; i++) {
    const cyc = t / 3.6 + i * 0.33, p = fract(cyc), k = Math.floor(cyc)
    const open = s.th === 'gundam' ? servo(seg(p, 0, 0.15)) : ease(seg(p, 0, 0.15)) * (1 - ease(seg(p, 0.86, 1)))
    const shut = s.th === 'gundam' ? 1 - snap(seg(p, 0.86, 1)) : 1
    const o = open * shut
    if (o <= 0.01) continue
    const x = bar + i * (pw + gap), hh = ph * o, yy = y0 + (ph - hh) / 2
    frame(g, x, yy, pw, hh, s, s.work, `WEB-0${i + 1}`, 0.4 + 0.6 * o)
    if (o > 0.6) {
      text(g, DOMAINS[(k * 3 + i) % DOMAINS.length], x + 5, yy + 11, s, s.work, 8)
      bars(g, x + 5, yy + 16, pw - 10, hh - 24, s, s.fg, k * 13 + i, p * 40)
    }
    // Corner drones.
    const d = 2 + (s.th === 'cyber' ? Math.sin(t * 6 + i) : 0)
    g.fillStyle = rgba(s.work, 0.95)
    for (const [cx, cy] of [[x, yy], [x + pw, yy], [x, yy + hh], [x + pw, yy + hh]]) {
      g.beginPath()
      if (s.th === 'modern') g.arc(cx, cy, d, 0, 7)
      else { g.moveTo(cx, cy - d - 1); g.lineTo(cx + d + 1, cy); g.lineTo(cx, cy + d + 1); g.lineTo(cx - d - 1, cy) }
      g.fill()
    }
  }
  scanlines(g, w, h, s, t)
}

// Reading and searching files: a beam sweeps the pages, hits light up and drop into a list.
export const read: Draw = (g, w, h, t, s) => {
  const p = fract(t / 4), fx = 12, fy = 10, fw = Math.min(110, w * 0.45), fh = h - 20
  for (let i = 3; i >= 1; i--) frame(g, fx + i * 5, fy - i * 2, fw, fh, s, s.line, '', 0.6)
  frame(g, fx, fy, fw, fh, s, s.dim, 'RD-12')
  const lh = 7, rows = Math.floor((fh - 14) / lh), beam = fy + 6 + p * (fh - 10)
  const hits: number[] = []
  for (let r = 0; r < rows; r++) {
    const yy = fy + 7 + r * lh, ww = (0.3 + 0.6 * hash(r + 40)) * (fw - 14)
    const hit = hash(r * 2.3 + 9) < 0.18, lit = hit && yy < beam
    if (lit) hits.push(r)
    g.fillStyle = lit ? rgba(s.accent, 0.95) : rgba(s.fg, 0.3)
    g.fillRect(fx + 7, yy, ww, 2)
  }
  const gr = g.createLinearGradient(0, beam - 14, 0, beam + 2)
  gr.addColorStop(0, rgba(s.work, 0)); gr.addColorStop(1, rgba(s.work, s.th === 'modern' ? 0.25 : 0.45))
  g.fillStyle = gr; g.fillRect(fx, beam - 14, fw, 16)
  g.fillStyle = rgba(s.work, 1); g.fillRect(fx - 2, beam, fw + 4, 1)
  const lx = fx + fw + 26
  text(g, `${hits.length} hits`, lx, fy + 9, s, s.fg, 10)
  hits.slice(-5).forEach((r, i) => {
    const a = i === Math.min(4, hits.length - 1) ? ease(fract(t * 2)) : 1
    text(g, `src/${['router', 'cache', 'feed', 'live', 'api'][r % 5]}.ts:${10 + r * 7}`, lx, fy + 24 + i * 11, s, s.accent, 8, 0.4 + 0.6 * a)
  })
  scanlines(g, w, h, s, t)
}

// Editing: a splice in an editor. The cursor travels to the line (gundam: along x then y, servo;
// cyber: jumps with a ghost; modern: glides), the old line is struck and lifts out, the new one
// types in, and the minimap on the right collects one change mark per edit.
const FILES = ['src/live/feed.ts', 'src/cache.ts', 'src/router.tsx', 'bin/crow-runs', 'src/api/ask.ts']
export const edit: Draw = (g, w, h, t, s) => {
  const D = 5, p = fract(t / D), k = Math.floor(t / D)
  const mw = 44, x = 10, y = 6, cw = w - 20 - mw - 8, ch = h - 12
  frame(g, x, y, cw, ch, s, s.dim, 'ED-07')
  text(g, FILES[k % FILES.length], x + 8, y + 11, s, s.work, 8)
  const lh = 8, top = y + 20, rows = Math.max(4, Math.floor((ch - 26) / lh))
  const tr = 1 + ((k * 3) % (rows - 2)), ty = top + tr * lh, gx = x + 22
  // Target row band: fixed size, only its strength changes.
  const band = seg(p, 0.18, 0.25) * (1 - seg(p, 0.9, 1))
  if (band > 0) { g.fillStyle = rgba(s.work, 0.1 * band); g.fillRect(x + 2, ty - 3, cw - 4, lh) }
  for (let r = 0; r < rows; r++) {
    const yy = top + r * lh
    text(g, String(r + 1).padStart(2), x + 4, yy + 4, s, s.dim, 7, 0.6)
    const ind = [0, 8, 8, 16, 16, 8, 0, 8, 16, 8][(r + k) % 10]
    const ww = (0.25 + 0.5 * hash(r + k * 7)) * (cw - 70)
    if (r !== tr) {
      g.fillStyle = rgba(s.fg, 0.3); g.fillRect(gx + ind, yy, ww, 2)
      g.fillStyle = rgba(s.accent, 0.55); g.fillRect(gx + ind, yy, 8 + 10 * hash(r + k), 2)
      continue
    }
    // Old line: struck, then lifted out to the right.
    const strike = seg(p, 0.28, 0.36), lift = seg(p, 0.38, 0.5)
    if (lift < 1) {
      const off = (s.th === 'gundam' ? snap(lift) : ease(lift)) * (cw * 0.5)
      g.globalAlpha = 1 - lift
      g.fillStyle = rgba(strike > 0 ? s.fail : s.fg, strike > 0 ? 0.8 : 0.3); g.fillRect(gx + ind + off, yy, ww, 2)
      if (strike > 0) { g.fillStyle = rgba(s.fail, 1); g.fillRect(gx + ind + off - 2, yy - 2, (ww + 4) * strike, 1) ; text(g, '−', x + 14, yy + 4, s, s.fail, 8) }
      g.globalAlpha = 1
    }
    // New line types in.
    const typed = seg(p, 0.52, 0.78)
    if (typed > 0) {
      const nw = (0.4 + 0.4 * hash(k + 91)) * (cw - 70) * typed
      text(g, '+', x + 14, yy + 4, s, s.done, 8)
      g.fillStyle = rgba(s.done, 0.9); g.fillRect(gx + ind, yy, nw, 2)
      if (typed < 1 || Math.floor(t * 3) % 2) { g.fillStyle = rgba(s.fg, 1); g.fillRect(gx + ind + nw + 1, yy - 3, s.th === 'cyber' ? 4 : 1.5, 8) }
    }
  }
  // The cursor travels to the target row.
  const tv = seg(p, 0, 0.22), cx0 = x + cw - 16, cy0 = top - 6, cx1 = gx - 4, cy1 = ty + 1
  let cx = cx1, cy = cy1
  if (tv < 1) {
    if (s.th === 'gundam') { const a = servo(seg(tv, 0, 0.5)), b2 = servo(seg(tv, 0.5, 1)); cx = cx0 + (cx1 - cx0) * a; cy = cy0 + (cy1 - cy0) * b2 }
    else if (s.th === 'cyber') { const j = tv < 0.5 ? 0 : 1; cx = j ? cx1 : cx0; cy = j ? cy1 : cy0 }
    else { const e = ease(tv); cx = cx0 + (cx1 - cx0) * e; cy = cy0 + (cy1 - cy0) * e }
  }
  if (p < 0.3) {
    if (s.th === 'gundam') {
      g.strokeStyle = rgba(s.work, 0.35); g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x + 2, cy); g.lineTo(x + cw - 2, cy); g.moveTo(cx, y + 16); g.lineTo(cx, y + ch - 2); g.stroke(); g.setLineDash([])
      g.strokeStyle = rgba(s.work, 1); g.lineWidth = 1.5; g.strokeRect(cx - 4, cy - 4, 8, 8); g.lineWidth = 1
    } else if (s.th === 'cyber') {
      if (tv > 0.45 && tv < 0.65) { g.fillStyle = rgba(s.work, 0.35); g.fillRect(cx0 - 3, cy0 - 3, 6, 6) }
      g.shadowColor = rgba(s.work, 1); g.shadowBlur = 8; g.fillStyle = rgba(s.work, 1); g.fillRect(cx - 3, cy - 3, 6, 6); g.shadowBlur = 0
    } else { g.fillStyle = rgba(s.work, 0.9); g.beginPath(); g.arc(cx, cy, 3, 0, 7); g.fill() }
  }
  // Minimap with change marks.
  const mx = x + cw + 8, my = y
  frame(g, mx, my, mw, ch, s, s.line, '', 0.8)
  for (let r = 0; r < 26; r++) { g.fillStyle = rgba(s.fg, 0.18); g.fillRect(mx + 5, my + 5 + r * ((ch - 10) / 26), 8 + 22 * hash(r * 3.3), 1) }
  const marks = 2 + (k % 6), fresh = seg(p, 0.78, 0.9)
  for (let i = 0; i < marks + 1; i++) {
    const last = i === marks
    if (last && fresh <= 0) break
    const ry = my + 5 + hash(i * 5.1 + 2) * (ch - 14)
    g.fillStyle = rgba(s.done, last ? fresh : 0.75); g.fillRect(mx + 2, ry, 4, 3)
  }
  text(g, `+${marks + (fresh > 0 ? 1 : 0)}`, mx + 6, my + ch - 14, s, s.done, 8)
  text(g, `−${marks + (fresh > 0 ? 1 : 0)}`, mx + 24, my + ch - 14, s, s.fail, 8)
  scanlines(g, w, h, s, t)
}

// Tests: a test bench. Each row is a suite; the head moves cell to cell (gundam: a servo
// carriage; cyber: a scan beam; modern: a soft ring). A failure gets a callout with its file.
const SUITES = ['router', 'cache', 'feed', 'api']
export const tests: Draw = (g, w, h, t, s) => {
  const p = fract(t / 6), C = 12, R = SUITES.length, N = C * R, failAt = 1 * C + 5
  const lx = 10, gx = 50, gy = 10, panel = 70
  const cs = Math.min((w - gx - panel - 10 - (C - 1) * 3) / C, (h - 22 - (R - 1) * 4) / R), pitch = cs + 3
  const run = seg(p, 0, 0.82) * N, cur = Math.min(N - 1, Math.floor(run))
  const cell = (i: number): [number, number] => [gx + (i % C) * pitch, gy + Math.floor(i / C) * (cs + 4)]
  let ok = 0, ko = 0
  for (let r = 0; r < R; r++) {
    const done = run >= (r + 1) * C, hasFail = failAt >= r * C && failAt < (r + 1) * C && run > failAt
    text(g, SUITES[r], lx, gy + r * (cs + 4) + cs / 2 + 3, s, hasFail ? s.fail : done ? s.done : s.dim, 8)
  }
  for (let i = 0; i < N; i++) {
    const [cx, cy] = cell(i), on = i < run, bad = i === failAt
    if (on) bad ? ko++ : ok++
    const c = !on ? s.line : bad ? s.fail : s.done
    g.fillStyle = rgba(c, on ? 0.85 : 0.45)
    if (s.th === 'modern') { g.beginPath(); g.arc(cx + cs / 2, cy + cs / 2, cs / 2.6, 0, 7); g.fill() }
    else if (s.th === 'cyber') { g.shadowColor = rgba(c, on ? 0.8 : 0); g.shadowBlur = on ? 5 : 0; g.fillRect(cx, cy, cs, cs); g.shadowBlur = 0 }
    else { g.fillRect(cx, cy, cs, cs); if (on && bad) { g.strokeStyle = rgba(s.bg, 1); g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx + 2, cy + 2); g.lineTo(cx + cs - 2, cy + cs - 2); g.moveTo(cx + cs - 2, cy + 2); g.lineTo(cx + 2, cy + cs - 2); g.stroke(); g.lineWidth = 1 } }
  }
  // The head.
  if (p < 0.82) {
    const f = fract(run), [ax, ay] = cell(Math.max(0, cur - 1)), [bx, by] = cell(cur)
    let hx = bx, hy = by
    if (s.th === 'gundam') { const e = servo(seg(f, 0, 0.55)); if (ay !== by) { hx = ax + (bx - ax) * servo(seg(f, 0, 0.3)); hy = ay + (by - ay) * servo(seg(f, 0.3, 0.6)) } else hx = ax + (bx - ax) * e }
    else if (s.th === 'modern') { const e = ease(f); hx = ax + (bx - ax) * e; hy = ay + (by - ay) * e }
    if (s.th === 'gundam') {
      g.strokeStyle = rgba(s.work, 1); g.lineWidth = 1.5; const k2 = 4
      for (const [qx, qy, dx, dy] of [[hx - 2, hy - 2, 1, 1], [hx + cs + 2, hy - 2, -1, 1], [hx - 2, hy + cs + 2, 1, -1], [hx + cs + 2, hy + cs + 2, -1, -1]]) { g.beginPath(); g.moveTo(qx, qy + dy * k2); g.lineTo(qx, qy); g.lineTo(qx + dx * k2, qy); g.stroke() }
      g.lineWidth = 1; g.strokeStyle = rgba(s.work, 0.3); g.beginPath(); g.moveTo(hx + cs / 2, gy - 4); g.lineTo(hx + cs / 2, hy - 2); g.stroke()
    } else if (s.th === 'cyber') {
      const gr = g.createLinearGradient(hx - 16, 0, hx + cs, 0); gr.addColorStop(0, rgba(s.work, 0)); gr.addColorStop(1, rgba(s.work, 0.55))
      g.fillStyle = gr; g.fillRect(hx - 16, hy - 2, cs + 16, cs + 4); g.fillStyle = rgba(s.work, 1); g.fillRect(hx + cs + 1, hy - 3, 1, cs + 6)
    } else { g.strokeStyle = rgba(s.work, 0.9); g.lineWidth = 1.5; g.beginPath(); g.arc(hx + cs / 2, hy + cs / 2, cs / 2 + 1, 0, 7); g.stroke(); g.lineWidth = 1 }
  }
  // Fault callout.
  if (run > failAt + 1) {
    const [fx, fy] = cell(failAt), a = Math.min(1, (run - failAt - 1) / 3), ex = gx + C * pitch + 6, ey = h - 12
    g.strokeStyle = rgba(s.fail, 0.8 * a); if (s.th === 'gundam') g.setLineDash([3, 2])
    g.beginPath(); g.moveTo(fx + cs / 2, fy + cs); g.lineTo(fx + cs / 2, ey - 3); g.lineTo(ex, ey - 3); g.stroke(); g.setLineDash([])
    text(g, 'cache.spec:42', ex + 2, ey, s, s.fail, 8, a * (s.th === 'cyber' ? 0.7 + 0.3 * Math.abs(Math.sin(t * 8)) : 1))
  }
  const tx = gx + C * pitch + 10
  g.font = `600 20px ${s.num}`; g.fillStyle = rgba(s.fg, 1); g.fillText(String(ok + ko), tx, gy + 18)
  text(g, `/ ${N}`, tx, gy + 30, s, s.dim, 9)
  text(g, `✓${ok}`, tx, gy + 44, s, s.done, 9)
  if (ko) text(g, `✗${ko}`, tx + 30, gy + 44, s, s.fail, 9)
  text(g, `${(seg(p, 0, 0.82) * 4.2).toFixed(1)}s`, tx, gy + 57, s, s.dim, 8)
}

function along(pts: Array<[number, number]>, k: number): [number, number] {
  const L: number[] = [0]
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const d = k * L[L.length - 1]
  let i = 1
  while (i < pts.length - 1 && L[i] < d) i++
  const f = (d - L[i - 1]) / (L[i] - L[i - 1] || 1)
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]
}

// Git and MR: commits land on a branch, the pipeline stages fill, a pulse rides the merge.
export const git: Draw = (g, w, h, t, s) => {
  const p = fract(t / 6.5), my = h * 0.72, by = h * 0.36, x0 = 16, x1 = w * 0.22, x2 = w * 0.7, x3 = w - 16
  const curve: Array<[number, number]> = []
  for (let i = 0; i <= 12; i++) { const k = i / 12; curve.push([x1 + (x1 + 30 - x1) * k, my + (by - my) * ease(k)]) }
  curve.push([x2 - 30, by])
  for (let i = 0; i <= 12; i++) { const k = i / 12; curve.push([x2 - 30 + 30 * k, by + (my - by) * ease(k)]) }
  g.lineWidth = s.th === 'gundam' ? 2 : 1.5
  g.strokeStyle = rgba(s.dim, 0.7); g.beginPath(); g.moveTo(x0, my); g.lineTo(x3, my); g.stroke()
  g.strokeStyle = rgba(s.work, 0.8); g.beginPath(); curve.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke()
  const dot = (x: number, y: number, c: RGB, r = 3.2) => {
    g.fillStyle = rgba(c, 1); g.beginPath()
    if (s.th === 'gundam') g.rect(x - r, y - r, 2 * r, 2 * r); else g.arc(x, y, r, 0, 7)
    g.fill()
  }
  for (let i = 0; i < 4; i++) dot(x0 + 6 + i * ((x1 - x0) / 4), my, s.dim)
  const commits = Math.floor(seg(p, 0.02, 0.45) * 4)
  for (let i = 0; i < commits; i++) dot(x1 + 40 + i * ((x2 - x1 - 80) / 3), by, s.work)
  // Pipeline stages.
  const stages = ['build', 'test', 'lint'], sw = 30, sx = x2 - 30 - stages.length * (sw + 4), sy = by - 30
  stages.forEach((n, i) => {
    const f = seg(p, 0.45 + i * 0.1, 0.55 + i * 0.1)
    frame(g, sx + i * (sw + 4), sy, sw, 12, s, f >= 1 ? s.done : s.dim)
    g.fillStyle = rgba(f >= 1 ? s.done : s.work, 0.5); g.fillRect(sx + i * (sw + 4) + 1, sy + 1, (sw - 2) * f, 10)
    text(g, n, sx + i * (sw + 4) + 3, sy + 9, s, s.fg, 7)
  })
  const m = seg(p, 0.78, 0.95)
  if (m > 0 && m < 1) { const [px, py] = along(curve.slice(13), m); g.shadowColor = rgba(s.done, 1); g.shadowBlur = 10; dot(px, py, s.done, 4); g.shadowBlur = 0 }
  if (p > 0.95) dot(x2, my, s.done, 4)
  text(g, p < 0.45 ? 'feat/cache' : p < 0.78 ? 'pipeline' : 'merge → main', x1 + 40, by + 14, s, s.work, 8)
}

// Build: a line of stations. Modules ride the conveyor through resolve, compile, bundle and
// emit, change at each one, then land in the output stack (fixed cells light up in order)
// while the artifact size counts. Gundam moves station to station on a servo and dwells.
const STATIONS = ['resolve', 'compile', 'bundle', 'emit']
export const build: Draw = (g, w, h, t, s) => {
  const p = fract(t / 6.5), M = 12, ox = 14, stackW = 58, cy = h * 0.5
  const x0 = ox, x1 = w - stackW - 22, span = (x1 - x0) / STATIONS.length
  const stx = (i: number) => x0 + span * (i + 0.5)
  const tone = [s.dim, s.work, s.accent, s.done]
  // Conveyor.
  g.fillStyle = rgba(s.line, 1); g.fillRect(x0, cy + 7, x1 - x0, 2)
  if (s.th !== 'modern') for (let xx = x0 + ((t * 30) % 10); xx < x1; xx += 10) { g.fillStyle = rgba(s.dim, 0.5); g.fillRect(xx, cy + 10, 3, 1) }
  // Parts.
  const busy = [0, 0, 0, 0]
  let landed = 0
  for (let j = 0; j < M; j++) {
    const q = (p - j * 0.045) / 0.38
    if (q <= 0) continue
    if (q >= 1) { landed++; continue }
    const st = Math.min(3, Math.floor(q * 4)), f = q * 4 - st
    const from = st === 0 ? x0 : stx(st - 1), to = stx(st)
    const e = s.th === 'gundam' ? servo(seg(f, 0, 0.6)) : s.th === 'cyber' ? seg(f, 0, 0.8) : ease(f)
    const px = from + (to - from) * e
    if (e > 0.95) busy[st] = 1
    const c = tone[st], sz = 8
    if (s.th === 'cyber' && e < 0.95) { g.fillStyle = rgba(c, 0.18); g.fillRect(px - 14, cy, 12, sz) }
    if (st === 0) { g.strokeStyle = rgba(c, 1); g.strokeRect(px - sz / 2 + 0.5, cy + 0.5, sz - 1, sz - 1) }
    else {
      g.fillStyle = rgba(c, 0.95)
      if (s.th === 'modern') { rr(g, px - sz / 2, cy, sz, sz, 2); g.fill() } else g.fillRect(px - sz / 2, cy, sz, sz)
      if (st >= 2 && s.th === 'gundam') { g.fillStyle = rgba(s.bg, 0.9); g.fillRect(px - 2, cy + 3, 4, 1) }
    }
  }
  // Stations: a frame above the belt, a lamp lit while a part is inside.
  STATIONS.forEach((n, i) => {
    const sx = stx(i) - span * 0.4, sw = span * 0.8
    frame(g, sx, cy - 30, sw, 22, s, busy[i] ? tone[i] : s.line, '', 1)
    text(g, n, sx + 5, cy - 16, s, busy[i] ? s.fg : s.dim, 8)
    g.fillStyle = rgba(tone[i], busy[i] ? 1 : 0.2)
    if (s.th === 'modern') { g.beginPath(); g.arc(sx + sw - 7, cy - 19, 2.5, 0, 7); g.fill() } else g.fillRect(sx + sw - 9, cy - 21, 5, 5)
    if (s.th === 'gundam') text(g, `ST-${i + 1}`, sx + 5, cy - 34, s, s.dim, 7)
  })
  // Output stack: fixed cells.
  const sx0 = x1 + 10, cols = 3, csz = 12, done = p > 0.9
  frame(g, sx0 - 4, cy - 34, stackW + 8, 60, s, done ? s.done : s.dim, '', 0.9)
  if (s.th === 'gundam') text(g, 'DIST', sx0 - 4, cy - 38, s, s.dim, 7)
  for (let j = 0; j < M; j++) {
    const cx = sx0 + (j % cols) * (csz + 3) + 6, cyy = cy - 26 + Math.floor(j / cols) * (csz - 3 + 2)
    g.fillStyle = rgba(j < landed ? (done ? s.done : s.work) : s.line, j < landed ? 0.9 : 0.5)
    g.fillRect(cx, cyy, csz, csz - 5)
  }
  text(g, `${Math.round((landed / M) * 412)} kB`, sx0, h - 8, s, done ? s.done : s.fg, 9)
  text(g, `mod ${landed}/${M}`, x0, h - 8, s, s.dim, 8)
  scanlines(g, w, h, s, t)
}

// Subagents: drones leave the agent, work at their targets, come back.
export const agents: Draw = (g, w, h, t, s) => {
  const mx = 34, my = h / 2, T = [[w - 40, h * 0.22], [w - 60, h * 0.52], [w - 36, h * 0.82]]
  for (const [tx, ty] of T) { g.strokeStyle = rgba(s.line, 1); g.setLineDash(s.th === 'modern' ? [] : [3, 3]); g.beginPath(); g.moveTo(mx, my); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]) }
  for (const [tx, ty] of T) frame(g, tx - 12, ty - 8, 24, 16, s, s.dim)
  // Mother.
  g.fillStyle = rgba(s.work, 0.25); g.beginPath(); g.arc(mx, my, 14, 0, 7); g.fill()
  g.strokeStyle = rgba(s.work, 1); g.lineWidth = 1.5; g.beginPath()
  if (s.th === 'gundam') { for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.lineTo(mx + 14 * Math.cos(a), my + 14 * Math.sin(a)) } g.closePath() } else g.arc(mx, my, 14, 0, 7)
  g.stroke()
  T.forEach(([tx, ty], i) => {
    const p = fract(t / 5 + i * 0.21)
    let x = mx, y = my
    if (p < 0.25) { const k = ease(p / 0.25); x = mx + (tx - mx) * k; y = my + (ty - my) * k }
    else if (p < 0.78) { const a = t * 5 + i; x = tx + Math.cos(a) * 15; y = ty + Math.sin(a) * 9 }
    else { const k = ease((p - 0.78) / 0.22); x = tx + (mx - tx) * k; y = ty + (my - ty) * k }
    if (p > 0.25 && p < 0.78) {
      g.strokeStyle = rgba(s.accent, 0.9); g.lineWidth = 1.5; g.beginPath(); g.arc(tx, ty, 5, t * 6, t * 6 + 4); g.stroke()
    }
    g.fillStyle = rgba(s.accent, 1); g.beginPath()
    if (s.th === 'modern') g.arc(x, y, 3, 0, 7)
    else { g.moveTo(x, y - 4); g.lineTo(x + 4, y); g.lineTo(x, y + 4); g.lineTo(x - 4, y) }
    g.fill()
  })
  const out = T.filter((_, i) => { const p = fract(t / 5 + i * 0.21); return p > 0.05 && p < 0.95 }).length
  text(g, `×${out}`, mx - 7, my + 4, s, s.fg, 10)
}

// Thinking: a wave of sparks crosses a small network.
export const think: Draw = (g, w, h, t, s) => {
  const N = 26, P = [...Array(N)].map((_, i) => [14 + hash(i) * (w - 28), 10 + hash(i + 50) * (h - 20)])
  const ox = w * 0.15, oy = h * 0.5, R = fract(t / 2.2) * (w * 0.95)
  const glow = (x: number, y: number) => { const d = Math.hypot(x - ox, y - oy); return Math.max(0, 1 - Math.abs(d - R) / 55) }
  g.strokeStyle = rgba(s.accent, 0.35 * (1 - R / w)); g.lineWidth = s.th === 'gundam' ? 2 : 1
  if (s.th === 'gundam') g.setLineDash([6, 4])
  g.beginPath(); g.arc(ox, oy, R, -1.2, 1.2); g.stroke(); g.setLineDash([])
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    const d = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1])
    if (d > 48) continue
    const k = Math.min(glow(P[i][0], P[i][1]), glow(P[j][0], P[j][1]))
    g.strokeStyle = rgba(k > 0.1 ? s.accent : s.line, 0.4 + 0.6 * k); g.lineWidth = 1 + k; g.beginPath(); g.moveTo(P[i][0], P[i][1]); g.lineTo(P[j][0], P[j][1]); g.stroke()
  }
  for (const [x, y] of P) {
    const k = glow(x, y)
    g.fillStyle = rgba(mixc(s.dim, s.accent, k), 0.5 + 0.5 * k)
    if (s.th === 'cyber' && k > 0.2) { g.shadowColor = rgba(s.accent, 1); g.shadowBlur = 8 }
    g.beginPath()
    if (s.th === 'gundam') g.rect(x - 2 - k, y - 2 - k, 4 + 2 * k, 4 + 2 * k); else g.arc(x, y, 2 + 3 * k, 0, 7)
    g.fill(); g.shadowBlur = 0
  }
}

// ---- Activity pulses ----

// Heart-monitor line. `pace` = beats a second, 0 = flat (stalled).
export const ecg = (pace: number): Draw => (g, w, h, t, s) => {
  const mid = h / 2, c = pace ? s.work : s.quiet
  g.strokeStyle = rgba(c, 1); g.lineWidth = s.th === 'gundam' ? 2 : 1.5
  if (s.th === 'cyber') { g.shadowColor = rgba(c, 1); g.shadowBlur = 6 }
  g.beginPath()
  for (let x = 0; x <= w; x += 1) {
    let y = mid
    if (pace) {
      const ph = fract(x / (w / (pace * 2.2)) - t * pace)
      if (ph > 0.6 && ph < 0.66) y = mid - (h * 0.38) * Math.sin(((ph - 0.6) / 0.06) * Math.PI)
      else if (ph > 0.66 && ph < 0.7) y = mid + (h * 0.18) * Math.sin(((ph - 0.66) / 0.04) * Math.PI)
    }
    x ? g.lineTo(x, y) : g.moveTo(x, y)
  }
  g.stroke(); g.shadowBlur = 0
  const head = fract(t * 0.25) * w
  if (pace) { g.fillStyle = rgba(s.bg, 0.8); g.fillRect(head, 0, 14, h) }
}

// ---- Presence: planets and fields ----

function camera(pos: V3, tgt: V3, focal: number, cx: number, cy: number): Cast {
  const f = norm(sub(tgt, pos)), r = norm(cross(V(0, 1, 0), f)), u = cross(f, r)
  return {
    pos, f, focal,
    proj(p: V3) { const v = sub(p, pos), z = dot(v, f); return { x: cx + (focal * dot(v, r)) / z, y: cy - (focal * dot(v, u)) / z, z } },
    ray(sx: number, sy: number) { return norm(add(f, add(mul(r, (sx - cx) / focal), mul(u, -(sy - cy) / focal)))) },
  }
}

// Ray-cast ASCII planets (the Home hero's renderer) on a small grid.
function drawPlanets(g: CanvasRenderingContext2D, w: number, h: number, s: Style, bodies: Body[], dist: number, fov: number) {
  const cw = 4, chh = 7, cols = Math.floor(w / cw), rows = Math.floor(h / chh)
  const n = cols * rows, z = new Float32Array(n).fill(1e9), ch: Array<string | null> = new Array(n).fill(null), col: RGB[] = new Array(n), a = new Float32Array(n)
  const cam = camera(V(0, 0.25, -dist), V(0, 0, 0), fov, (cols * cw) / 2, (rows * chh) / 2)
  castPlanets(cam, cols, rows, cw, chh, bodies, (c, r, zz, chr, cc, aa) => {
    const i = r * cols + c
    if (zz >= z[i]) return
    z[i] = zz; ch[i] = chr; col[i] = cc; a[i] = aa
  })
  g.font = `${chh}px ${s.num}`
  g.textBaseline = 'top'
  for (let i = 0; i < n; i++) {
    if (!ch[i] || ch[i] === ' ') continue
    g.fillStyle = rgba(col[i], a[i])
    g.fillText(ch[i]!, (i % cols) * cw, Math.floor(i / cols) * chh)
  }
  g.textBaseline = 'alphabetic'
}

// One project as a planet: spin = activity, ring = a live run, moons = sessions.
export const planet: Draw = (g, w, h, t, s) => {
  const moons = [0, 1].map((i) => { const a = t * (0.9 + i * 0.4) + i * 3; return { c: V(Math.cos(a) * 1.55, 0.15 * Math.sin(a), Math.sin(a) * 1.55), r: 0.16, col: i ? s.accent : s.work, t: a, R: 1.55 } })
  drawPlanets(g, w, h, s, [{ c: V(0, 0, 0), r: 1, col: s.work, planet: 'bands', tilt: 0.35, spin: t * 0.5, ring: { phase: t * 2 }, moons }], 4, h * 1.05)
  text(g, 'cr-0w · 2 sessions · run live', 6, h - 4, s, s.dim, 8)
}

// Projects strip: every project a planet sized by today's activity; the one waiting on you glows.
export const strip: Draw = (g, w, h, t, s) => {
  const kinds = ['bands', 'terrain', 'rock', 'ice', 'terrain'] as const
  const cols = [s.work, s.done, s.quiet, s.accent, s.need]
  const bodies: Body[] = kinds.map((k, i) => ({
    c: V(-3.6 + i * 1.8, 0, 0), r: [0.62, 0.5, 0.36, 0.44, 0.52][i], col: cols[i], planet: k, tilt: 0.3, spin: t * [0.6, 0.3, 0.05, 0.2, 0.4][i],
    ring: i === 0 ? { phase: t * 2 } : undefined,
    glow: i === 4 ? 0.35 + 0.35 * Math.sin(t * 3) : 0,
    moons: i === 1 ? [{ c: V(-1.8 + Math.cos(t) * 0.8, 0.1, Math.sin(t) * 0.8), r: 0.1, col: s.work }] : [],
  }))
  drawPlanets(g, w, h, s, bodies, 7.5, Math.min(((w / 2 - 24) * 7.5) / 4.2, h * 4.2))
}

// Ambient field: particles = working agents, their speed = activity, an amber one = an ask.
export const field: Draw = (g, w, h, t, s) => {
  const N = 9
  for (let i = 0; i < N; i++) {
    const sp = 6 + hash(i) * 14, ask = i === 0
    let x = fract(hash(i + 3) + (t * sp) / w) * w, y = h * (0.15 + 0.7 * hash(i + 7)) + Math.sin(t * 0.8 + i) * 8
    if (ask) { x = w * 0.7; y = h * 0.5 + Math.sin(t * 1.3) * 4 }
    const c = ask ? s.need : s.work
    if (s.th === 'cyber') {
      g.font = `10px ${s.num}`
      for (let k = 0; k < 5; k++) { g.fillStyle = rgba(c, (1 - k / 5) * 0.8); g.fillText(String.fromCharCode(0x30a0 + ((i * 7 + k + Math.floor(t * 8)) % 90)), x - k * 9, y) }
    } else if (s.th === 'gundam') {
      g.strokeStyle = rgba(c, 0.9); g.lineWidth = ask ? 2 : 1
      const r = ask ? 6 + 2 * Math.sin(t * 4) : 3
      g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke()
      if (ask) g.strokeRect(x - 9, y - 9, 18, 18)
    } else {
      const r = ask ? 7 + 2 * Math.sin(t * 2) : 4 + 2 * hash(i + 1)
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 2.2)
      gr.addColorStop(0, rgba(c, 0.8)); gr.addColorStop(1, rgba(c, 0))
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 2.2, 0, 7); g.fill()
    }
  }
}
