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

// ---- Subagents (A7a-c): one shared sortie, four subagents go out, work and come back ----
// Signals: how many are out, tool calls per subagent (and how recent), time out, which one is
// back and whether it came back ok or failed. The calm frame lands mid-sortie: one back, three out.

interface Sub { code: string; task: string; a: number; b: number; fail: boolean; calls: number[] }
const sortie = (code: string, task: string, a: number, b: number, n: number, seed: number, fail = false): Sub =>
  ({ code, task, a, b, fail, calls: [...Array(n)].map((_, j) => hash(seed + j * 7.31)).sort((x, y) => x - y) })
const SUBS: Sub[] = [
  sortie('SA-01', 'scan', 0.02, 0.42, 9, 3),
  sortie('SA-02', 'docs', 0.06, 0.84, 14, 11),
  sortie('SA-03', 'tests', 0.1, 0.64, 6, 23, true),
  sortie('SA-04', 'review', 0.15, 0.9, 11, 37),
]
const CYCLE = 14, SIM = 240, FLY = 0.035, BINS = 8, BIN = 0.012

interface SubNow { sub: Sub; i: number; on: boolean; home: boolean; launch: number; ret: number; n: number; ping: number; el: number; recent: boolean[]; callsAt: number[] }

function subsAt(t: number) {
  const p = fract(t / CYCLE + 0.36)
  const list = SUBS.map((sub, i): SubNow => {
    const work = sub.b - sub.a - FLY, at = sub.calls.map((c) => sub.a + FLY + c * work)
    const pp = Math.min(p, sub.b), done = at.filter((c) => c <= pp)
    const since = done.length && p < sub.b ? (pp - done[done.length - 1]) * CYCLE : 99
    const recent = [...Array(BINS)].map((_, k) => { const hi = pp - (BINS - 1 - k) * BIN; return done.some((c) => c > hi - BIN && c <= hi) })
    return {
      sub, i, on: p >= sub.a, home: p >= sub.b, launch: seg(p, sub.a, sub.a + FLY), ret: seg(p, sub.b, sub.b + FLY),
      n: done.length, ping: Math.exp(-since * 2.5), el: Math.max(0, pp - sub.a) * SIM, recent, callsAt: done,
    }
  })
  return { p, fade: 1 - seg(p, 0.95, 1), list, out: list.filter((x) => x.on && !x.home).length, back: list.filter((x) => x.home).length }
}

const clock = (e: number) => `${Math.floor(e / 60)}:${String(Math.floor(e % 60)).padStart(2, '0')}`
const tone = (x: SubNow, s: Style) => (x.home ? (x.sub.fail ? s.fail : s.done) : x.on ? s.work : s.line)
// Travel curve per theme: gundam is a servo, the others ease.
const go = (s: Style, k: number) => (s.th === 'gundam' ? servo(k) : ease(k))

// A status lamp of fixed size: square (gundam), glowing diamond (cyber), dot (modern). Only its light changes.
function lamp(g: CanvasRenderingContext2D, x: number, y: number, r: number, s: Style, c: RGB, a: number) {
  g.save()
  g.fillStyle = rgba(c, a)
  if (s.th === 'cyber') { g.shadowColor = rgba(c, a); g.shadowBlur = 6 * a; g.beginPath(); g.moveTo(x, y - r - 1); g.lineTo(x + r + 1, y); g.lineTo(x, y + r + 1); g.lineTo(x - r - 1, y); g.fill() }
  else if (s.th === 'gundam') { g.fillRect(x - r, y - r, 2 * r, 2 * r); g.strokeStyle = rgba(s.line, 1); g.lineWidth = 1; g.strokeRect(x - r - 1.5, y - r - 1.5, 2 * r + 3, 2 * r + 3) }
  else { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() }
  g.restore()
}

// The return mark: gundam stamps a part-code plate that slides in along x, cyber decodes OK/ERR
// with a short chromatic split, modern draws a check or a cross.
function returnMark(g: CanvasRenderingContext2D, x: number, y: number, w: number, s: Style, ok: boolean, k: number) {
  const c = ok ? s.done : s.fail
  g.save()
  if (s.th === 'gundam') {
    const label = ok ? 'CLEARED' : 'FAULT', pw = Math.min(w, 52), dx = (1 - servo(k)) * 18
    g.beginPath(); g.rect(x, y - 10, w, 14); g.clip()
    g.fillStyle = rgba(c, 0.9); g.fillRect(x + dx, y - 9, pw, 12)
    g.font = `700 8px ${s.num}`; g.fillStyle = rgba(s.bg, 1); g.fillText(label, x + dx + 4, y)
  } else if (s.th === 'cyber') {
    const label = ok ? 'OK' : 'ERR', glitch = k < 1 ? (1 - k) * 3 : 0
    g.font = `700 11px ${s.num}`
    if (glitch) { g.fillStyle = rgba(s.fail, 0.6); g.fillText(label, x - glitch, y); g.fillStyle = rgba(s.work, 0.6); g.fillText(label, x + glitch, y) }
    g.shadowColor = rgba(c, 1); g.shadowBlur = 6; g.fillStyle = rgba(c, k); g.fillText(label, x, y)
  } else {
    g.strokeStyle = rgba(c, 1); g.lineWidth = 2; g.lineCap = 'round'; g.beginPath()
    if (ok) { const p1 = seg(k, 0, 0.4), p2 = seg(k, 0.4, 1); g.moveTo(x, y - 4); g.lineTo(x + 4 * p1, y - 4 + 4 * p1); if (p2) g.lineTo(x + 4 + 7 * p2, y - 7 * p2) }
    else { const p1 = seg(k, 0, 0.5), p2 = seg(k, 0.5, 1); g.moveTo(x, y - 7); g.lineTo(x + 7 * p1, y - 7 + 7 * p1); if (p2) { g.moveTo(x + 7, y - 7); g.lineTo(x + 7 - 7 * p2, y - 7 + 7 * p2) } }
    g.stroke()
  }
  g.restore()
}

// A7a Squad roster (RTS unit panel): one fixed slot per subagent. The slot is drawn when it
// launches, its lamp flashes on each tool call, a row of lamps shows the last few seconds of
// activity, and a stamp marks who is back and how it went. The big number is the count out.
export const squad: Draw = (g, w, h, t, s) => {
  const { list, out, back, fade } = subsAt(t)
  g.globalAlpha = fade
  const cw = 46
  g.font = `600 30px ${s.num}`; g.fillStyle = rgba(out ? s.work : s.dim, 1); g.fillText(String(out), 12, 42)
  text(g, 'out', 13, 54, s, s.dim, 9)
  if (back) { g.font = `600 16px ${s.num}`; g.fillStyle = rgba(s.done, 1); g.fillText(String(back), 12, 82); text(g, 'back', 13, 94, s, s.dim, 9) }
  const x0 = 12 + cw, gap = 6, y = 8, sh = h - 16, sw = (w - x0 - 10 - gap * 3) / 4
  list.forEach((x) => {
    const sx = x0 + x.i * (sw + gap), k = x.launch, c = tone(x, s)
    // Empty bay before launch.
    g.save()
    g.strokeStyle = rgba(s.line, 1); g.lineWidth = 1; g.setLineDash([3, 3])
    if (s.th === 'modern') { rr(g, sx + 0.5, y + 0.5, sw - 1, sh - 1, 8); g.stroke() } else g.strokeRect(sx + 0.5, y + 0.5, sw - 1, sh - 1)
    g.restore()
    if (k <= 0) { text(g, x.sub.code, sx + 6, y + 13, s, s.dim, 8, 0.7); return }
    // Slot drawn in.
    g.save()
    if (s.th === 'gundam') {
      // Construction lines: width first, then height, then the plate.
      const kx = ease(seg(k, 0, 0.45)), ky = ease(seg(k, 0.45, 0.85))
      g.strokeStyle = rgba(c, 1); g.lineWidth = 1; g.beginPath()
      g.moveTo(sx, y + 0.5); g.lineTo(sx + sw * kx, y + 0.5); g.moveTo(sx + sw, y + sh - 0.5); g.lineTo(sx + sw - sw * kx, y + sh - 0.5)
      g.moveTo(sx + 0.5, y + sh); g.lineTo(sx + 0.5, y + sh - sh * ky); g.moveTo(sx + sw - 0.5, y); g.lineTo(sx + sw - 0.5, y + sh * ky)
      g.stroke()
      g.globalAlpha *= seg(k, 0.85, 1)
    } else if (s.th === 'cyber') {
      g.beginPath(); g.rect(sx - 4, y - 4, sw + 8, (sh + 8) * k); g.clip()
      if (k < 1) { g.fillStyle = rgba(s.work, 0.9); g.fillRect(sx, y + sh * k - 1, sw, 2) }
    } else {
      g.globalAlpha *= k; g.translate(0, (1 - k) * 6)
    }
    frame(g, sx, y, sw, sh, s, c)
    text(g, x.sub.code, sx + 6, y + 13, s, s.dim, 8)
    text(g, x.sub.task, sx + 6, y + 26, s, s.fg, 10)
    lamp(g, sx + sw - 9, y + 9, 3, s, c, x.home ? 1 : 0.35 + 0.65 * x.ping)
    // Recent activity: fixed lamps, newest on the right.
    const ly = y + 36, lw = (sw - 12 - (BINS - 1) * 2) / BINS
    x.recent.forEach((on, b) => {
      g.fillStyle = rgba(on ? (x.home ? c : s.accent) : s.line, on ? (x.home ? 0.55 : 0.95) : 0.8)
      if (s.th === 'modern') { rr(g, sx + 6 + b * (lw + 2), ly, lw, 6, 2); g.fill() } else g.fillRect(sx + 6 + b * (lw + 2), ly, lw, 6)
    })
    g.font = `600 16px ${s.num}`; g.fillStyle = rgba(s.fg, x.home ? 0.6 : 1); g.fillText(String(x.n), sx + 6, ly + 24)
    text(g, 'calls', sx + 8 + g.measureText(String(x.n)).width, ly + 24, s, s.dim, 8)
    if (x.home) returnMark(g, sx + 6, y + sh - 8, sw - 12, s, !x.sub.fail, x.ret)
    else text(g, clock(x.el), sx + 6, y + sh - 7, s, s.work, 9)
    g.restore()
  })
  g.globalAlpha = 1
  scanlines(g, w, h, s, t)
}

// A7b Sortie lanes (torpedo tracks): a bay rack on the left, one lane per subagent with a time
// axis. A subagent leaves its bay and rides its lane as time passes, dropping a tick at every
// tool call. On return it flies back along the lane and its bay lamp lights ok or failed.
export const lanes: Draw = (g, w, h, t, s) => {
  const { list, fade } = subsAt(t)
  g.globalAlpha = fade
  const bx = 10, bw = 40, top = 8, axis = 16, lh = (h - top - axis) / 4, r0 = bx + bw + 10, r1 = w - 14
  const span = 0.8 * SIM, xAt = (e: number) => r0 + (r1 - r0) * clamp(e / span, 0, 1)
  // Time axis.
  g.strokeStyle = rgba(s.line, 1); g.lineWidth = 1; g.beginPath(); g.moveTo(r0, h - axis + 2); g.lineTo(r1, h - axis + 2); g.stroke()
  for (let m = 0; m * 60 <= span; m++) {
    const ax = xAt(m * 60)
    g.beginPath(); g.moveTo(ax, h - axis + 2); g.lineTo(ax, h - axis + 5); g.stroke()
    text(g, m ? `${m}m` : '0', ax - 3, h - 3, s, s.dim, 8)
  }
  // Bay rack.
  if (s.th === 'gundam') { g.fillStyle = rgba(s.panel, 0.9); g.fillRect(bx, top, bw, lh * 4); g.strokeStyle = rgba(s.line, 1); g.strokeRect(bx + 0.5, top + 0.5, bw - 1, lh * 4 - 1) }
  else frame(g, bx, top, bw, lh * 4, s, s.dim)
  list.forEach((x) => {
    const ly = top + x.i * lh + lh / 2, c = tone(x, s)
    text(g, x.sub.code.slice(3), bx + 5, ly + 3, s, s.dim, 8)
    // Rail.
    g.strokeStyle = rgba(s.line, 1); g.lineWidth = 1; g.setLineDash(s.th === 'modern' ? [] : [2, 3])
    g.beginPath(); g.moveTo(r0, ly); g.lineTo(r1, ly); g.stroke(); g.setLineDash([])
    // Bay lamp: lit while parked, dark while out, ok/fail once back.
    lamp(g, bx + bw - 9, ly, 3, s, x.home ? c : x.on ? s.line : s.dim, x.home ? seg(x.ret, 0.7, 1) : 1)
    if (!x.on) return
    // Time out as a bar, tool calls as ticks.
    const xe = xAt(x.el)
    if (s.th === 'gundam') {
      // Fixed cells light along the lane; the bar never grows.
      for (let cx = r0; cx + 5 <= r1; cx += 7) { g.fillStyle = rgba(cx + 5 <= xe ? c : s.line, cx + 5 <= xe ? (x.home ? 0.45 : 0.3) : 0.35); g.fillRect(cx, ly - 3, 5, 6) }
    } else { g.fillStyle = rgba(c, x.home ? 0.35 : 0.18); g.fillRect(r0, ly - 3, xe - r0, 6) }
    x.callsAt.forEach((cp, j) => {
      const tx = xAt((cp - x.sub.a) * SIM), fresh = j === x.n - 1 && !x.home ? x.ping : 0
      g.fillStyle = rgba(fresh > 0.2 ? s.fg : x.home ? c : s.accent, 0.5 + 0.5 * Math.max(fresh, x.home ? 0 : 0.6))
      g.fillRect(tx - 0.5, ly - 6, 1.5, 12)
    })
    // Task and time out on one line above the head of the bar.
    const tx0 = Math.min(xe + 8, r1 - 62)
    text(g, x.sub.task, tx0, ly - 5, s, x.home ? s.dim : s.fg, 9)
    g.font = `9px ${s.num}`
    text(g, clock(x.el), tx0 + g.measureText(x.sub.task).width + 5, ly - 5, s, x.home && x.ret >= 1 ? tone(x, s) : s.work, 8)
    // The subagent itself: out at the head of its bar, flying back along x on return.
    let dx = r0 + (xe - r0) * go(s, x.launch)
    if (x.home) dx = xe + (bx + bw / 2 - xe) * go(s, x.ret)
    if (x.home && x.ret >= 1) return
    const flying = (x.launch > 0 && x.launch < 1) || (x.home && x.ret < 1)
    if (s.th === 'cyber' && flying) for (let k = 1; k <= 3; k++) lamp(g, dx + (x.home ? 1 : -1) * k * 7, ly, 3, s, s.work, 0.5 - k * 0.14)
    if (s.th === 'gundam') {
      g.fillStyle = rgba(c, 1); g.beginPath(); g.moveTo(dx - 5, ly - 5); g.lineTo(dx + 3, ly - 5); g.lineTo(dx + 7, ly); g.lineTo(dx + 3, ly + 5); g.lineTo(dx - 5, ly + 5); g.closePath(); g.fill()
      g.fillStyle = rgba(s.bg, 1); g.fillRect(dx - 3, ly - 1, 4, 2)
    } else lamp(g, dx, ly, 4, s, c, 1)
  })
  g.globalAlpha = 1
  scanlines(g, w, h, s, t)
}

// A7c Contact radar: the agent at the centre, each subagent a blip in its own sector. A blip
// drifts outward the longer it is out, lights when the sweep passes and when it calls a tool,
// and travels back to the centre on return. The contact list on the right names each one.
export const radar: Draw = (g, w, h, t, s) => {
  const { list, out, fade } = subsAt(t)
  g.globalAlpha = fade
  const R = h / 2 - 8, cx = R + 12, cy = h / 2, sweep = (t * (s.th === 'modern' ? 0.8 : 1.6)) % (Math.PI * 2)
  // Scope.
  g.strokeStyle = rgba(s.line, 1); g.lineWidth = 1
  for (const k of [1 / 3, 2 / 3, 1]) { g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke() }
  g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke()
  if (s.th === 'gundam') {
    g.strokeStyle = rgba(s.dim, 1)
    for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2, l = i % 3 ? 3 : 6; g.beginPath(); g.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.lineTo(cx + Math.cos(a) * (R - l), cy + Math.sin(a) * (R - l)); g.stroke() }
  }
  // Sweep: phosphor wedge (cyber), a hard arm (gundam), a soft fan (modern).
  g.save()
  const trail = s.th === 'gundam' ? 0.35 : 1.1
  for (let k = 0; k < 12; k++) {
    const a0 = sweep - trail * (k + 1) / 12, a1 = sweep - trail * k / 12
    g.fillStyle = rgba(s.work, (s.th === 'cyber' ? 0.22 : s.th === 'gundam' ? 0.12 : 0.08) * (1 - k / 12))
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a0, a1); g.closePath(); g.fill()
  }
  g.strokeStyle = rgba(s.work, s.th === 'modern' ? 0.45 : 0.9); g.lineWidth = s.th === 'gundam' ? 2 : 1
  if (s.th === 'cyber') { g.shadowColor = rgba(s.work, 1); g.shadowBlur = 6 }
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R); g.stroke()
  g.restore()
  // Blips.
  const SECT = [-2.3, -0.75, 0.75, 2.3]
  list.forEach((x) => {
    if (!x.on || (x.home && x.ret >= 1)) return
    const a = SECT[x.i], rr0 = R * (0.3 + 0.62 * clamp(x.el / (0.8 * SIM), 0, 1))
    const rad = x.home ? rr0 * (1 - go(s, x.ret)) : rr0 * go(s, x.launch)
    const bx = cx + Math.cos(a) * rad, by = cy + Math.sin(a) * rad
    const since = ((sweep - a) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)
    const lit = Math.max(Math.exp(-since * 1.1), x.ping, x.home ? 1 : 0)
    lamp(g, bx, by, 3, s, tone(x, s), 0.35 + 0.65 * lit)
    if (x.ping > 0.15 && !x.home) {
      // Tool call: a bracket blinks around the blip (fixed size, only its light changes).
      g.strokeStyle = rgba(s.accent, x.ping); g.lineWidth = 1
      if (s.th === 'modern') { g.beginPath(); g.arc(bx, by, 7, 0, 7); g.stroke() } else g.strokeRect(bx - 7, by - 7, 14, 14)
    }
  })
  // The agent at the centre and the count out.
  g.fillStyle = rgba(s.panel, 0.95); g.beginPath(); g.arc(cx, cy, 11, 0, 7); g.fill()
  g.strokeStyle = rgba(s.work, 1); g.lineWidth = 1.5; g.beginPath()
  if (s.th === 'gundam') { for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.lineTo(cx + 11 * Math.cos(a), cy + 11 * Math.sin(a)) } g.closePath() } else g.arc(cx, cy, 11, 0, 7)
  g.stroke()
  g.font = `600 12px ${s.num}`; g.fillStyle = rgba(s.fg, 1); const ow = g.measureText(String(out)).width; g.fillText(String(out), cx - ow / 2, cy + 4)
  // Contact list.
  const lx = cx + R + 18, rh = (h - 16) / 4
  list.forEach((x) => {
    const ry = 8 + x.i * rh + rh / 2 + 3, c = tone(x, s)
    lamp(g, lx + 3, ry - 3, 3, s, c, x.on ? 1 : 0.6)
    text(g, x.sub.code, lx + 12, ry, s, x.on ? s.fg : s.dim, 9)
    if (!x.on) return
    text(g, x.sub.task, lx + 50, ry, s, s.dim, 9)
    if (lx + 170 > w) return
    if (x.home) returnMark(g, lx + 96, ry + 1, Math.min(56, w - lx - 100), s, !x.sub.fail, x.ret)
    else { text(g, clock(x.el), lx + 96, ry, s, s.work, 9); text(g, `${x.n} calls`, lx + 128, ry, s, s.dim, 8) }
  })
  g.globalAlpha = 1
  scanlines(g, w, h, s, t)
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
