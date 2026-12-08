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

// Editing: a line goes red and folds away, a green line types in with a cursor.
export const edit: Draw = (g, w, h, t, s) => {
  const p = fract(t / 4.5), x = 12, y = 8, cw = w - 24, ch = h - 16
  frame(g, x, y, cw, ch, s, s.dim, 'ED-07')
  const lh = 9, rows = Math.floor((ch - 8) / lh), target = 3
  let yy = y + 8
  for (let r = 0; r < rows; r++) {
    if (r === target) {
      const fold = 1 - ease(seg(p, 0.1, 0.3))
      if (fold > 0.02) {
        g.fillStyle = rgba(s.fail, 0.15 * fold); g.fillRect(x + 2, yy - 2, cw - 4, lh * fold)
        text(g, '−', x + 16, yy + 5, s, s.fail, 9, fold)
        g.fillStyle = rgba(s.fail, 0.7 * fold); g.fillRect(x + 26, yy + 1, (cw - 60) * 0.7, 2 * fold)
        yy += lh * fold
      }
      const grow = ease(seg(p, 0.3, 0.4))
      if (grow > 0) {
        const typed = seg(p, 0.38, 0.75), fade = 1 - seg(p, 0.85, 1)
        g.fillStyle = rgba(s.done, 0.15 * grow * (0.4 + 0.6 * fade)); g.fillRect(x + 2, yy - 2, cw - 4, lh * grow)
        text(g, '+', x + 16, yy + 5, s, s.done, 9, grow)
        const ww = (cw - 60) * 0.8 * typed
        g.fillStyle = rgba(s.done, 0.9); g.fillRect(x + 26, yy + 1, ww, 2)
        if (typed < 1 || Math.floor(t * 3) % 2) { g.fillStyle = rgba(s.fg, 1); g.fillRect(x + 27 + ww, yy - 2, s.th === 'cyber' ? 5 : 1.5, 8) }
        yy += lh * grow
      }
    }
    text(g, String(r + 1).padStart(2), x + 3, yy + 5, s, s.dim, 7, 0.6)
    const ind = [0, 8, 8, 16, 16, 8, 0, 8, 16, 8][r % 10]
    g.fillStyle = rgba(s.fg, 0.35); g.fillRect(x + 26 + ind, yy + 1, (0.25 + 0.5 * hash(r + 3)) * (cw - 60), 2)
    g.fillStyle = rgba(s.accent, 0.6); g.fillRect(x + 26 + ind, yy + 1, 10 + 10 * hash(r), 2)
    yy += lh
    if (yy > y + ch - 4) break
  }
}

// Tests: cells fill in order, a failing one flashes, the tally counts.
export const tests: Draw = (g, w, h, t, s) => {
  const p = fract(t / 5.5), C = 12, R = 4, N = C * R, fail = new Set([29])
  const gx = 12, gy = 14, gw = w * 0.62, cs = Math.min((gw - (C - 1) * 3) / C, (h - 28 - (R - 1) * 3) / R)
  const filled = Math.floor(seg(p, 0, 0.8) * N)
  let ok = 0, ko = 0
  for (let i = 0; i < N; i++) {
    const cx = gx + (i % C) * (cs + 3), cy = gy + Math.floor(i / C) * (cs + 3)
    const on = i < filled, bad = fail.has(i)
    if (on) bad ? ko++ : ok++
    const flash = on && i === filled - 1 ? 1 : 0
    const c = !on ? s.line : bad ? s.fail : s.done
    g.fillStyle = rgba(flash ? mixc(c, [255, 255, 255], 0.5) : c, on ? 0.9 : 0.5)
    if (s.th === 'modern') { g.beginPath(); g.arc(cx + cs / 2, cy + cs / 2, cs / 2.4, 0, 7); g.fill() }
    else if (s.th === 'cyber') { g.shadowColor = rgba(c, on ? 0.9 : 0); g.shadowBlur = on ? 6 : 0; g.fillRect(cx, cy, cs, cs); g.shadowBlur = 0 }
    else { g.fillRect(cx, cy, cs, cs); if (on && bad) { g.strokeStyle = rgba(s.fg, 1); g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + cs, cy + cs); g.stroke() } }
  }
  const tx = gx + C * (cs + 3) + 14
  g.font = `600 22px ${s.num}`; g.fillStyle = rgba(s.fg, 1); g.fillText(String(ok + ko), tx, gy + 20)
  text(g, `/ ${N}`, tx, gy + 34, s, s.dim, 10)
  text(g, `✓ ${ok}`, tx, gy + 50, s, s.done, 10)
  if (ko) text(g, `✗ ${ko}`, tx + 36, gy + 50, s, s.fail, 10, 0.6 + 0.4 * Math.abs(Math.sin(t * 6)))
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

// Build: parts drop into place row by row, a sweep runs over the finished block.
export const build: Draw = (g, w, h, t, s) => {
  const p = fract(t / 5), C = 10, R = 4, N = C * R, bw = (w - 40) / C, bh = (h - 34) / R
  const done = seg(p, 0, 0.78) * N
  for (let i = 0; i < N; i++) {
    const c = i % C, r = R - 1 - Math.floor(i / C)
    const k = clamp(done - i, 0, 1)
    if (k <= 0) continue
    const drop = s.th === 'gundam' ? 1 - servo(k) : 1 - ease(k)
    const x = 20 + c * bw + (r % 2 ? bw / 2 : 0) * 0, y = 12 + r * bh - drop * 30
    g.globalAlpha = Math.min(1, k * 2)
    if (s.th === 'cyber') { g.strokeStyle = rgba(s.work, 0.9); g.shadowColor = rgba(s.work, 0.8); g.shadowBlur = 5; g.strokeRect(x + 1.5, y + 1.5, bw - 3, bh - 3); g.shadowBlur = 0; g.fillStyle = rgba(s.work, 0.18); g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3) }
    else if (s.th === 'gundam') { g.fillStyle = rgba(i % 7 === 3 ? s.need : s.dim, 0.85); g.fillRect(x + 1, y + 1, bw - 2, bh - 2); g.fillStyle = rgba(s.bg, 0.8); g.fillRect(x + 3, y + 3, 4, 1) }
    else { rr(g, x + 2, y + 2, bw - 4, bh - 4, 3); g.fillStyle = rgba(s.work, 0.55); g.fill() }
    g.globalAlpha = 1
  }
  const sw = seg(p, 0.8, 0.98)
  if (sw > 0 && sw < 1) {
    const sx = 20 + sw * (w - 40)
    const gr = g.createLinearGradient(sx - 30, 0, sx, 0)
    gr.addColorStop(0, rgba(s.done, 0)); gr.addColorStop(1, rgba(s.done, 0.5))
    g.fillStyle = gr; g.fillRect(sx - 30, 10, 30, h - 30)
  }
  g.fillStyle = rgba(s.line, 1); g.fillRect(20, h - 14, w - 40, 3)
  g.fillStyle = rgba(p > 0.8 ? s.done : s.work, 1); g.fillRect(20, h - 14, (w - 40) * seg(p, 0, 0.8), 3)
  text(g, `${Math.round(seg(p, 0, 0.8) * 100)}%`, w - 44, h - 17, s, s.fg, 8)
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
