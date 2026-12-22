// Canvas scenes for the Motion Lab (req_036): what a running agent is doing, drawn as a small
// living scene, and ambient presence pieces (planets, fields). Every scene takes the theme's
// colours and moves in the theme's own way: cyber glows and scans, gundam draws like a drafting machine on a servo
// with part codes, modern eases softly.
import { castPlanets, type Body, type Cast } from '../hero/planets'
import { add, clamp, cross, dot, mul, norm, sub, V, type RGB, type V3 } from '../hero/vec'
import type { Planet } from '../hero/model'
import { nameHash } from '../hero/scene'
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

// Seeded variation (item_419): every work scene takes a seed from its tool call, so layout and
// timing differ per call and stay put while that call lasts.
const sh = (seed: number, i: number) => hash(i + seed * 13.37)

// Fits a label into `px` of a 9px mono font, cut from the left (paths keep their tail).
const fit = (t: string, px: number, size = 8) => {
  const n = Math.max(4, Math.floor(px / (size * 0.62)))
  return t.length <= n ? t : '…' + t.slice(t.length - n + 1)
}
const stem = (f: string) => (f.split('/').filter(Boolean).pop() ?? f).replace(/\.[^.]+$/, '')

export interface ReadCtx { title?: string; hits?: string[]; count?: number | null; grep?: boolean; seed?: number; error?: boolean }

// Reading and searching files: a beam sweeps the pages, hits light up and drop into a list.
// With a tool call: the real file or pattern titles the list, the real hit count (Grep) or line
// count (Read) shows once the call ends, and the hit rows are the real output lines.
export function readScene(c: ReadCtx = {}): Draw {
  const seed = c.seed ?? 0, rate = 0.12 + 0.14 * sh(seed, 1), base = 40 + Math.floor(sh(seed, 2) * 60)
  const name = c.title ? stem(c.title) : ''
  const fake = (r: number) => (name ? `${name}:${8 + r * (3 + Math.floor(sh(seed, 3) * 9))}` : `src/${['router', 'cache', 'feed', 'live', 'api'][r % 5]}.ts:${10 + r * 7}`)
  return (g, w, h, t, s) => {
    const p = fract(t / (3.4 + 1.4 * sh(seed, 4))), fx = 12, fy = 10, fw = Math.min(110, w * 0.45), fh = h - 20
    const tone = c.error ? s.fail : s.dim
    for (let i = 3; i >= 1; i--) frame(g, fx + i * 5, fy - i * 2, fw, fh, s, s.line, '', 0.6)
    frame(g, fx, fy, fw, fh, s, tone, c.title ? 'RD-' + String(10 + Math.floor(sh(seed, 5) * 89)) : 'RD-12')
    const lh = 7, rows = Math.floor((fh - 14) / lh), beam = fy + 6 + p * (fh - 10)
    const hits: number[] = []
    for (let r = 0; r < rows; r++) {
      const yy = fy + 7 + r * lh, ww = (0.3 + 0.6 * hash(r + base)) * (fw - 14)
      const hit = (c.title ? sh(seed, r * 2.3 + 9) : hash(r * 2.3 + 9)) < (c.title ? rate : 0.18), lit = hit && yy < beam
      if (lit) hits.push(r)
      g.fillStyle = lit ? rgba(c.error ? s.fail : s.accent, 0.95) : rgba(s.fg, 0.3)
      g.fillRect(fx + 7, yy, ww, 2)
    }
    const gr = g.createLinearGradient(0, beam - 14, 0, beam + 2)
    gr.addColorStop(0, rgba(s.work, 0)); gr.addColorStop(1, rgba(s.work, s.th === 'modern' ? 0.25 : 0.45))
    g.fillStyle = gr; g.fillRect(fx, beam - 14, fw, 16)
    g.fillStyle = rgba(s.work, 1); g.fillRect(fx - 2, beam, fw + 4, 1)
    const lx = fx + fw + 26, room = w - lx - 6
    let y0 = fy + 9
    if (c.title) { text(g, fit(c.title, room, 9), lx, y0, s, s.work, 9); y0 += 13 }
    const count = c.count != null ? `${c.count} ${c.grep ? (c.count === 1 ? 'hit' : 'hits') : 'lines'}` : `${hits.length} hits`
    text(g, c.error ? 'error' : count, lx, y0, s, c.error ? s.fail : s.fg, 10)
    const list = c.hits?.length ? c.hits : null
    const shown = Math.max(1, Math.min(5, Math.floor((h - y0 - 8) / 11)))
    hits.slice(-shown).forEach((r, i) => {
      const a = i === Math.min(shown - 1, hits.length - 1) ? ease(fract(t * 2)) : 1
      const label = list ? list[(hits.length - Math.min(shown, hits.length) + i) % list.length] : fake(r)
      text(g, fit(label, room), lx, y0 + 15 + i * 11, s, s.accent, 8, 0.4 + 0.6 * a)
    })
    scanlines(g, w, h, s, t)
  }
}
export const read = readScene()

// Editing: a splice in an editor. The cursor travels to the line (gundam: along x then y, servo;
// cyber: jumps with a ghost; modern: glides), the old line is struck and lifts out, the new one
// types in, and the minimap on the right collects one change mark per edit.
const FILES = ['src/live/feed.ts', 'src/cache.ts', 'src/router.tsx', 'bin/crow-runs', 'src/api/ask.ts']
export interface EditCtx { file?: string; seed?: number; error?: boolean }
// With a tool call: the real file titles the editor and the seed picks the line and the marks.
export function editScene(c: EditCtx = {}): Draw {
  const seed = c.seed ?? 0, off = Math.floor(sh(seed, 1) * 97), D = 4.2 + 1.6 * sh(seed, 2)
  return (g, w, h, t, s) => {
  const p = fract(t / D), k = Math.floor(t / D) + off
  const mw = 44, x = 10, y = 6, cw = w - 20 - mw - 8, ch = h - 12
  frame(g, x, y, cw, ch, s, c.error ? s.fail : s.dim, c.file ? 'ED-' + String(10 + (off % 89)) : 'ED-07')
  text(g, c.file ? fit(c.file, cw - 16) : FILES[k % FILES.length], x + 8, y + 11, s, c.error ? s.fail : s.work, 8)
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
}
export const edit = editScene()

// Tests: a test bench. Each row is a suite; the head moves cell to cell (gundam: a servo
// carriage; cyber: a scan beam; modern: a soft ring). A failure gets a callout with its file.
const SUITES = ['router', 'cache', 'feed', 'api']
// Suite labels from a test command: test file stems, the last segment of a go package, `./...`
// as "all", else "unit". At most four, cut to seven characters.
export function testSuites(cmd = ''): string[] {
  const out: string[] = []
  for (const m of cmd.matchAll(/(\S+?)(?:\.(?:test|spec))?\.(?:[jt]sx?|py|go|rs)\b/g)) out.push(stem(m[1]).replace(/^test_/, ''))
  if (/\.\/\.\.\./.test(cmd)) out.push('all')
  for (const m of cmd.matchAll(/\s\.\/((?:[\w-]+\/)*[\w-]+)(?=\s|$)/g)) out.push(m[1].split('/').pop()!)
  const uniq = [...new Set(out.filter(Boolean))].slice(0, 4).map(x => x.slice(0, 7))
  return uniq.length ? uniq : ['unit']
}
export interface TestsCtx {
  total?: number; passed?: number; failed?: number; skipped?: number; failName?: string | null
  suites?: string[]; seed?: number; pending?: boolean; error?: boolean
}
// With a tool call: one row per suite in the command, the real totals on the counters, failing
// cells in proportion at seeded places and the first failing test on the callout. While the call
// runs the bench loops with no failures and reads "running".
export function testsScene(c: TestsCtx = {}): Draw {
  const real = c.total != null && c.total > 0, seed = c.seed ?? 0
  const names = c.suites?.length ? c.suites : real || c.pending ? ['unit'] : SUITES
  const R = names.length
  const C = real ? Math.max(6, Math.min(16, Math.ceil(c.total! / R))) : c.seed != null ? 10 + Math.floor(sh(seed, 1) * 5) : 12
  const N = C * R
  const fails = new Set<number>()
  if (c.pending) { /* no verdict yet */ }
  else if (real && c.failed) {
    const nf = Math.max(1, Math.min(N - 1, Math.round((c.failed / c.total!) * N)))
    for (let j = 0; fails.size < nf && j < N * 4; j++) fails.add(Math.floor(sh(seed, j * 3.7 + 11) * N))
  } else if (!real && c.error) fails.add(Math.floor(sh(seed, 9) * N))
  else if (!real && c.seed == null) fails.add(1 * C + 5)
  const firstFail = fails.size ? Math.min(...fails) : -1
  const label = c.failName ? stem(c.failName.split(/::| > /).pop() ?? c.failName) : 'cache.spec:42'
  const secs = 2 + sh(seed, 2) * 6, D = c.seed == null ? 6 : 5 + sh(seed, 3) * 2
  return (g, w, h, t, s) => {
  const p = fract(t / D), lx = 10, gx = 50, gy = 10, panel = 70
  const cs = Math.min((w - gx - panel - 10 - (C - 1) * 3) / C, (h - 22 - (R - 1) * 4) / R), pitch = cs + 3
  const run = seg(p, 0, 0.82) * N, cur = Math.min(N - 1, Math.floor(run))
  const cell = (i: number): [number, number] => [gx + (i % C) * pitch, gy + Math.floor(i / C) * (cs + 4)]
  let ok = 0, ko = 0
  for (let r = 0; r < R; r++) {
    const done = run >= (r + 1) * C
    let hasFail = false
    for (const f of fails) if (f >= r * C && f < (r + 1) * C && run > f) hasFail = true
    text(g, names[r], lx, gy + r * (cs + 4) + cs / 2 + 3, s, hasFail ? s.fail : done ? s.done : s.dim, 8)
  }
  for (let i = 0; i < N; i++) {
    const [cx, cy] = cell(i), on = i < run, bad = fails.has(i)
    if (on) bad ? ko++ : ok++
    const col = !on ? s.line : bad ? s.fail : s.done
    g.fillStyle = rgba(col, on ? 0.85 : 0.45)
    if (s.th === 'modern') { g.beginPath(); g.arc(cx + cs / 2, cy + cs / 2, cs / 2.6, 0, 7); g.fill() }
    else if (s.th === 'cyber') { g.shadowColor = rgba(col, on ? 0.8 : 0); g.shadowBlur = on ? 5 : 0; g.fillRect(cx, cy, cs, cs); g.shadowBlur = 0 }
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
  // Fault callout on the first failing cell.
  if (firstFail >= 0 && run > firstFail + 1) {
    const [fx, fy] = cell(firstFail), a = Math.min(1, (run - firstFail - 1) / 3), ex = gx + C * pitch + 6, ey = h - 12
    g.strokeStyle = rgba(s.fail, 0.8 * a); if (s.th === 'gundam') g.setLineDash([3, 2])
    g.beginPath(); g.moveTo(fx + cs / 2, fy + cs); g.lineTo(fx + cs / 2, ey - 3); g.lineTo(ex, ey - 3); g.stroke(); g.setLineDash([])
    text(g, fit(label, w - ex - 4), ex + 2, ey, s, s.fail, 8, a * (s.th === 'cyber' ? 0.7 + 0.3 * Math.abs(Math.sin(t * 8)) : 1))
  }
  // Counters: real totals scale with the run.
  const tx = gx + C * pitch + 10
  const T = real ? c.total! : N, nf = fails.size
  const okN = real ? Math.round((ok / Math.max(1, N - nf)) * (c.passed ?? 0)) : ok
  const koN = real ? Math.round((ko / Math.max(1, nf)) * (c.failed ?? 0)) : ko
  const doneN = real ? (p >= 0.82 ? T : Math.min(T, okN + koN)) : ok + ko
  g.font = `600 20px ${s.num}`; g.fillStyle = rgba(s.fg, 1); g.fillText(String(doneN), tx, gy + 18)
  text(g, `/ ${T}`, tx, gy + 30, s, s.dim, 9)
  text(g, `✓${okN}`, tx, gy + 44, s, s.done, 9)
  if (koN) text(g, `✗${koN}`, tx + 30, gy + 44, s, s.fail, 9)
  if (c.skipped && p >= 0.82) text(g, `○${c.skipped}`, tx, gy + 57, s, s.dim, 8)
  else text(g, c.pending ? 'running' : `${(seg(p, 0, 0.82) * (c.seed == null ? 4.2 : secs)).toFixed(1)}s`, tx, gy + 57, s, s.dim, 8)
  }
}
export const tests = testsScene()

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
// With a tool call the beat follows the git subcommand: commit drops a node with the real
// subject, push sends packets to origin, pull/fetch brings them back, rebase replays the branch,
// merge rides the pulse, checkout/switch moves HEAD, log/status/diff sweep the graph, and
// glab/gh (mr, pr, ci) run the pipeline with an MR card. An error paints the beat red.
export type GitBeat = 'commit' | 'push' | 'pull' | 'rebase' | 'merge' | 'head' | 'inspect' | 'mr'
export function gitBeat(sub = ''): GitBeat {
  if (sub === 'commit' || sub === 'add' || sub === 'stash' || sub === 'cherry-pick') return 'commit'
  if (sub === 'push') return 'push'
  if (sub === 'pull' || sub === 'fetch' || sub === 'clone') return 'pull'
  if (sub === 'rebase') return 'rebase'
  if (sub === 'merge') return 'merge'
  if (['checkout', 'switch', 'worktree', 'branch', 'reset', 'restore', 'tag'].includes(sub)) return 'head'
  if (['log', 'status', 'diff', 'show', 'blame', 'cherry', 'rev-parse', 'ls-files', 'grep', 'reflog'].includes(sub)) return 'inspect'
  return 'mr'
}
export interface GitCtx { sub?: string; label?: string; seed?: number; error?: boolean }
export function gitScene(c: GitCtx = {}): Draw {
  const beat = gitBeat(c.sub), seed = c.seed ?? 0, plain = c.seed == null
  const nb = plain ? 4 : 2 + Math.floor(sh(seed, 1) * 3), fork = plain ? 0.22 : 0.16 + 0.12 * sh(seed, 2)
  const D = plain ? 6.5 : 5 + 2 * sh(seed, 3)
  const label = c.label ?? ''
  return (g, w, h, t, s) => {
  const p = fract(t / D), my = h * 0.72, by = h * 0.36, x0 = 16, x3 = w - 16
  const hot = c.error ? s.fail : s.done
  // Rebase moves the fork point right while the branch replays.
  const rb = beat === 'rebase' ? (s.th === 'gundam' ? servo(seg(p, 0.3, 0.6)) : ease(seg(p, 0.3, 0.6))) : 0
  const x1 = w * fork + rb * 26, x2 = w * 0.7
  const curve: Array<[number, number]> = []
  for (let i = 0; i <= 12; i++) { const k = i / 12; curve.push([x1 + 30 * k, my + (by - my) * ease(k)]) }
  curve.push([x2 - 30, by])
  for (let i = 0; i <= 12; i++) { const k = i / 12; curve.push([x2 - 30 + 30 * k, by + (my - by) * ease(k)]) }
  const lifted = beat === 'rebase' ? Math.sin(Math.PI * seg(p, 0.2, 0.7)) * 10 : 0
  g.lineWidth = s.th === 'gundam' ? 2 : 1.5
  g.strokeStyle = rgba(s.dim, 0.7); g.beginPath(); g.moveTo(x0, my); g.lineTo(x3, my); g.stroke()
  const showTail = beat === 'merge' || beat === 'mr'
  g.strokeStyle = rgba(c.error ? s.fail : s.work, 0.8); g.beginPath()
  ;(showTail ? curve : curve.slice(0, 14)).forEach(([x, y], i) => (i ? g.lineTo(x, y - (i > 12 ? lifted : 0)) : g.moveTo(x, y))); g.stroke()
  const dot = (x: number, y: number, col: RGB, r = 3.2) => {
    g.fillStyle = rgba(col, 1); g.beginPath()
    if (s.th === 'gundam') g.rect(x - r, y - r, 2 * r, 2 * r); else g.arc(x, y, r, 0, 7)
    g.fill()
  }
  const mainN = beat === 'rebase' && p > 0.3 ? 5 : 4
  for (let i = 0; i < mainN; i++) dot(x0 + 6 + i * ((w * fork - x0) / 4), my, s.dim)
  const bx = (i: number) => x1 + 40 + i * ((x2 - x1 - 80) / Math.max(1, nb - 1))
  const tip: [number, number] = [bx(nb - 1), by]
  let lab = label
  if (beat === 'merge' || beat === 'mr') {
    const commits = Math.floor(seg(p, 0.02, 0.45) * nb)
    for (let i = 0; i < commits; i++) dot(bx(i), by, s.work)
    if (beat === 'mr' || !plain) {
      const stages = ['build', 'test', 'lint'], sw = 30, sx = x2 - 30 - stages.length * (sw + 4), sy = by - 30
      stages.forEach((n, i) => {
        const f = seg(p, 0.45 + i * 0.1, 0.55 + i * 0.1), bad = c.error && i === 1
        frame(g, sx + i * (sw + 4), sy, sw, 12, s, f >= 1 ? (bad ? s.fail : s.done) : s.dim)
        g.fillStyle = rgba(f >= 1 ? (bad ? s.fail : s.done) : s.work, 0.5); g.fillRect(sx + i * (sw + 4) + 1, sy + 1, (sw - 2) * f, 10)
        text(g, n, sx + i * (sw + 4) + 3, sy + 9, s, s.fg, 7)
      })
    }
    if (beat === 'mr' && !plain) {
      const cw = Math.min(90, w - x2 - 4), cx = x3 - cw, cy = 6
      frame(g, cx, cy, cw, 22, s, c.error ? s.fail : p > 0.78 ? s.done : s.work, '', 1)
      text(g, 'MR', cx + 5, cy + 14, s, s.work, 8)
      text(g, fit(label || 'review', cw - 26, 7), cx + 22, cy + 14, s, s.fg, 7)
    }
    if (!c.error) {
      const m = seg(p, 0.78, 0.95)
      if (m > 0 && m < 1) { const [px, py] = along(curve.slice(13), m); g.shadowColor = rgba(s.done, 1); g.shadowBlur = 10; dot(px, py, s.done, 4); g.shadowBlur = 0 }
      if (p > 0.95) dot(x2, my, s.done, 4)
    }
    if (plain) lab = p < 0.45 ? 'feat/cache' : p < 0.78 ? 'pipeline' : 'merge → main'
    else lab = lab || (beat === 'merge' ? 'merge → main' : 'pipeline')
  } else {
    // Branch commits stand still; the beat moves around them.
    for (let i = 0; i < nb - (beat === 'commit' ? 1 : 0); i++) dot(bx(i), by - lifted, s.work)
    if (beat === 'commit') {
      const f = seg(p, 0.1, 0.4), e = s.th === 'gundam' ? servo(f) : ease(f)
      if (f > 0) dot(tip[0], by - 26 * (1 - e), f >= 1 ? hot : s.work, f >= 1 && p < 0.6 ? 4.2 : 3.2)
      if (f >= 1 && p < 0.7) { g.strokeStyle = rgba(hot, 1 - seg(p, 0.4, 0.7)); g.beginPath(); g.arc(tip[0], by, 4 + 14 * seg(p, 0.4, 0.7), 0, 7); g.stroke() }
      lab = lab || 'commit'
    } else if (beat === 'push' || beat === 'pull') {
      const ow = 46, ox = x3 - ow, oy = 6
      const inn = beat === 'pull', to: [number, number] = inn ? [x3 - 10, my] : [ox + ow / 2, oy + 16], from: [number, number] = inn ? [ox + ow / 2, oy + 16] : tip
      let arrived = 0
      for (let j = 0; j < 3; j++) {
        const f = seg(p, 0.1 + j * 0.12, 0.45 + j * 0.12), e = s.th === 'gundam' ? servo(f) : ease(f)
        if (f >= 1) { arrived++; continue }
        if (f <= 0) continue
        g.fillStyle = rgba(c.error ? s.fail : s.work, 1); g.fillRect(from[0] + (to[0] - from[0]) * e - 2, from[1] + (to[1] - from[1]) * e - 2, 4, 4)
      }
      frame(g, ox, oy, ow, 16, s, arrived === 3 ? hot : s.dim, '', 1)
      text(g, 'origin', ox + 6, oy + 11, s, arrived === 3 ? hot : s.fg, 8)
      if (inn && arrived === 3) dot(x3 - 10, my, hot, 3.6)
      lab = lab || (inn ? 'origin → main' : 'push')
    } else if (beat === 'rebase') {
      if (p > 0.3) dot(x0 + 6 + 4 * ((w * fork - x0) / 4), my, c.error ? s.fail : s.accent)
      lab = lab || 'rebase'
    } else if (beat === 'head') {
      const k = Math.floor(t / (D / 2)) % 2, f = seg(fract(t / (D / 2)), 0, 0.3), e = s.th === 'gundam' ? servo(f) : s.th === 'cyber' ? (f > 0.5 ? 1 : 0) : ease(f)
      const A: [number, number] = [x0 + 6 + 3 * ((w * fork - x0) / 4), my], B = tip
      const [fx, fy] = k ? A : B, [tx, ty] = k ? B : A
      const hx = fx + (tx - fx) * e, hy = fy + (ty - fy) * e - 14
      frame(g, hx - 14, hy - 9, 28, 11, s, c.error ? s.fail : s.accent, '', 1)
      text(g, 'HEAD', hx - 11, hy, s, c.error ? s.fail : s.accent, 7)
      lab = lab || 'checkout'
    } else {
      const sx = x0 + (x3 - x0) * seg(p, 0.05, 0.85)
      const gr = g.createLinearGradient(sx - 30, 0, sx, 0); gr.addColorStop(0, rgba(s.work, 0)); gr.addColorStop(1, rgba(s.work, s.th === 'modern' ? 0.2 : 0.35))
      g.fillStyle = gr; g.fillRect(sx - 30, 4, 30, h - 8)
      g.fillStyle = rgba(c.error ? s.fail : s.work, 1); g.fillRect(sx, 4, 1, h - 8)
      for (let i = 0; i < nb; i++) if (Math.abs(bx(i) - sx) < 10) dot(bx(i), by, s.accent, 4)
      lab = lab || 'log'
    }
  }
  text(g, fit(lab, Math.max(40, x2 - x1 - 40)), x1 + 40, by + 14, s, c.error ? s.fail : s.work, 8)
  }
}
export const git = gitScene()

// Build: a line of stations. Modules ride the conveyor through resolve, compile, bundle and
// emit, change at each one, then land in the output stack (fixed cells light up in order)
// while the artifact size counts. Gundam moves station to station on a servo and dwells.
const STATIONS = ['resolve', 'compile', 'bundle', 'emit']
const LINES: Array<[RegExp, string[]]> = [
  [/\bgo (build|install|vet)\b/, ['deps', 'compile', 'link', 'emit']],
  [/\bcargo\b/, ['fetch', 'check', 'codegen', 'link']],
  [/\b(npm|pnpm|yarn|vite|tsc|esbuild)\b/, ['resolve', 'transform', 'bundle', 'emit']],
  [/\bmake\b/, ['deps', 'compile', 'link', 'emit']],
]
export const buildStations = (cmd = '') => LINES.find(([re]) => re.test(cmd))?.[1] ?? STATIONS
export interface BuildCtx { label?: string; command?: string; seed?: number; error?: boolean }
// With a tool call: the stations follow the tool (go, cargo, npm), the label names the target and
// the seed sets the module count and the artifact size. An error stops the line red at emit.
export function buildScene(c: BuildCtx = {}): Draw {
  const seed = c.seed ?? 0, ST = buildStations(c.command), M0 = c.command ? 9 + Math.floor(sh(seed, 1) * 7) : 12
  const KB = c.command ? 120 + Math.floor(sh(seed, 2) * 900) : 412, lab = c.label ?? 'mod'
  return (g, w, h, t, s) => {
  const STATIONS = ST
  const p = fract(t / 6.5), M = M0, ox = 14, stackW = 58, cy = h * 0.5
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
    g.font = `8px ${s.num}`
    let nm = n
    while (nm.length > 3 && g.measureText(nm).width > sw - 18) nm = nm.slice(0, -1)
    text(g, nm, sx + 5, cy - 16, s, busy[i] ? s.fg : s.dim, 8)
    g.fillStyle = rgba(tone[i], busy[i] ? 1 : 0.2)
    if (s.th === 'modern') { g.beginPath(); g.arc(sx + sw - 7, cy - 19, 2.5, 0, 7); g.fill() } else g.fillRect(sx + sw - 9, cy - 21, 5, 5)
    if (s.th === 'gundam') text(g, `ST-${i + 1}`, sx + 5, cy - 34, s, s.dim, 7)
  })
  // Output stack: fixed cells.
  const sx0 = x1 + 10, cols = 3, csz = 12, done = p > 0.9
  frame(g, sx0 - 4, cy - 34, stackW + 8, 60, s, done ? (c.error ? s.fail : s.done) : s.dim, '', 0.9)
  if (s.th === 'gundam') text(g, 'DIST', sx0 - 4, cy - 38, s, s.dim, 7)
  for (let j = 0; j < M; j++) {
    const cx = sx0 + (j % cols) * (csz + 3) + 6, cyy = cy - 26 + Math.floor(j / cols) * (csz - 3 + 2)
    g.fillStyle = rgba(j < landed ? (done ? s.done : s.work) : s.line, j < landed ? 0.9 : 0.5)
    g.fillRect(cx, cyy, csz, csz - 5)
  }
  text(g, done && c.error ? 'exit 1' : `${Math.round((landed / M) * KB)} kB`, sx0, h - 8, s, done ? (c.error ? s.fail : s.done) : s.fg, 9)
  text(g, `${fit(lab, (x1 - x0) * 0.6)} ${landed}/${M}`, x0, h - 8, s, s.dim, 8)
  scanlines(g, w, h, s, t)
  }
}
export const build = buildScene()

// Terminal: any other shell call. The command types in, its first output lines stream below,
// a spinner turns while the call runs, and a failed call closes on a red frame and "exit 1".
export interface TermCtx { command?: string; lines?: string[]; error?: boolean; pending?: boolean; seed?: number }
export function terminalScene(c: TermCtx = {}): Draw {
  const cmd = c.command ?? 'ls -la src/', seed = c.seed ?? 0
  const out = c.lines?.length ? c.lines : c.command ? [] : ['drwxr-xr-x  data', 'drwxr-xr-x  motion', '-rw-r--r--  main.tsx']
  const D = 4.5 + sh(seed, 1) * 1.5
  return (g, w, h, t, s) => {
    const p = fract(t / D), x = 10, y = 6, fw = w - 20, fh = h - 12
    const typeEnd = 0.3, shown = c.pending ? 0 : Math.floor(seg(p, typeEnd, 0.8) * (out.length + 0.99))
    const end = !c.pending && p > 0.8
    frame(g, x, y, fw, fh, s, end && c.error ? s.fail : s.dim, 'TTY-' + String(1 + Math.floor(sh(seed, 2) * 8)))
    const room = fw - 24, n = Math.floor(seg(p, 0, typeEnd) * (cmd.length + 1))
    const cmdShown = fit(cmd.slice(0, n), room - 10, 9)
    text(g, '$', x + 8, y + 14, s, s.work, 9)
    text(g, cmdShown, x + 18, y + 14, s, s.fg, 9)
    const typing = n <= cmd.length && p < typeEnd
    if (typing || Math.floor(t * 3) % 2) { g.font = `9px ${s.num}`; const cw = g.measureText(cmdShown).width; g.fillStyle = rgba(s.fg, 1); g.fillRect(x + 19 + cw, y + 6, s.th === 'cyber' ? 5 : 1.5, 10) }
    const lh = 10, rows = Math.max(1, Math.floor((fh - 34) / lh))
    const vis = out.slice(0, shown).slice(-rows)
    vis.forEach((l, i) => text(g, fit(l, room, 8), x + 8, y + 28 + i * lh, s, c.error && end ? s.fail : s.fg, 8, i === vis.length - 1 && !end ? 0.5 + 0.5 * fract(t * 4) : 0.75))
    if (c.pending && p > typeEnd) {
      const k = Math.floor(t * 8) % 4
      text(g, ['|', '/', '-', '\\'][k] + ' running', x + 8, y + 28, s, s.work, 8)
    }
    if (end) text(g, c.error ? 'exit 1' : 'exit 0', x + fw - 44, y + fh - 6, s, c.error ? s.fail : s.done, 8)
    scanlines(g, w, h, s, t)
  }
}
export const terminal = terminalScene()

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

// Thinking: a wave of sparks crosses a small network. The seed (from the turn) moves the nodes,
// the wave's origin, its pace and its direction, so each turn thinks in its own shape.
export function thinkScene(c: { seed?: number } = {}): Draw {
  const seed = c.seed ?? 0, plain = c.seed == null
  const N = plain ? 26 : 20 + Math.floor(sh(seed, 1) * 12)
  const P = [...Array(N)].map((_, i) => plain ? [hash(i), hash(i + 50)] : [sh(seed, i + 3), sh(seed, i + 71)])
  const back = !plain && sh(seed, 2) < 0.35, oyk = plain ? 0.5 : 0.25 + 0.5 * sh(seed, 4)
  const per = plain ? 2.2 : 1.8 + 1.2 * sh(seed, 5), link = plain ? 48 : 40 + 18 * sh(seed, 6)
  return (g, w, h, t, s) => {
    const pts = P.map(([a, b]) => [14 + a * (w - 28), 10 + b * (h - 20)])
    const ox = back ? w * 0.85 : w * 0.15, oy = h * oyk, R = fract(t / per) * (w * 0.95)
    const glow = (x: number, y: number) => { const d = Math.hypot(x - ox, y - oy); return Math.max(0, 1 - Math.abs(d - R) / 55) }
    g.strokeStyle = rgba(s.accent, 0.35 * (1 - R / w)); g.lineWidth = s.th === 'gundam' ? 2 : 1
    if (s.th === 'gundam') g.setLineDash([6, 4])
    g.beginPath(); if (back) g.arc(ox, oy, R, Math.PI - 1.2, Math.PI + 1.2); else g.arc(ox, oy, R, -1.2, 1.2)
    g.stroke(); g.setLineDash([])
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])
      if (d > link) continue
      const k = Math.min(glow(pts[i][0], pts[i][1]), glow(pts[j][0], pts[j][1]))
      g.strokeStyle = rgba(k > 0.1 ? s.accent : s.line, 0.4 + 0.6 * k); g.lineWidth = 1 + k; g.beginPath(); g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[j][0], pts[j][1]); g.stroke()
    }
    for (const [x, y] of pts) {
      const k = glow(x, y)
      g.fillStyle = rgba(mixc(s.dim, s.accent, k), 0.5 + 0.5 * k)
      if (s.th === 'cyber' && k > 0.2) { g.shadowColor = rgba(s.accent, 1); g.shadowBlur = 8 }
      g.beginPath()
      if (s.th === 'gundam') g.rect(x - 2 - k, y - 2 - k, 4 + 2 * k, 4 + 2 * k); else g.arc(x, y, 2 + 3 * k, 0, 7)
      g.fill(); g.shadowBlur = 0
    }
    g.lineWidth = 1
  }
}
export const think = thinkScene()

// ---- Activity pulses ----

// Heart-monitor line. `pace` = beats a second, 0 = flat (stalled).
// Crew: the agents as simple drones and what passes between them. CR-0W (the supervisor) sits
// at base; it dispatches a run drone to a project, gets a message back, flies up to ask you,
// carries your answer back to the run, and the run drone comes home with its result.
// A second drone keeps working at its own dock, to show that runs go on in parallel.
type P = { x: number; y: number }
const CREW_LEN = 13

function travel(a: P, b: P, k: number, s: Style): P {
  if (s.th === 'gundam') {
    const kx = servo(seg(k, 0, 0.5)), ky = servo(seg(k, 0.5, 1))
    return { x: a.x + (b.x - a.x) * kx, y: a.y + (b.y - a.y) * ky }
  }
  const e = ease(k)
  // Modern and cyber fly a curve: a little lift halfway.
  const lift = Math.sin(e * Math.PI) * (s.th === 'modern' ? 10 : 6)
  return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e - lift }
}

function drone(g: CanvasRenderingContext2D, p: P, r: number, t: number, s: Style, c: RGB, label: string, chief = false) {
  g.save()
  g.translate(p.x, p.y)
  const spin = t * 30
  if (s.th === 'gundam') {
    // Top-down quad rotor in line art: square hull, four rotor discs with a turning blade.
    g.strokeStyle = rgba(c, 1); g.lineWidth = 1
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const rx = dx * r, ry = dy * r
      g.beginPath(); g.moveTo(dx * r * 0.4, dy * r * 0.4); g.lineTo(rx, ry); g.stroke()
      g.beginPath(); g.arc(rx, ry, r * 0.45, 0, Math.PI * 2); g.strokeStyle = rgba(s.line, 1); g.stroke()
      g.strokeStyle = rgba(c, 1); g.beginPath(); g.moveTo(rx - Math.cos(spin) * r * 0.42, ry - Math.sin(spin) * r * 0.42); g.lineTo(rx + Math.cos(spin) * r * 0.42, ry + Math.sin(spin) * r * 0.42); g.stroke()
    }
    g.fillStyle = rgba(s.panel, 1); g.fillRect(-r * 0.5, -r * 0.5, r, r)
    g.lineWidth = chief ? 2 : 1.2; g.strokeRect(-r * 0.5, -r * 0.5, r, r)
    if (chief) { g.fillStyle = rgba(c, 1); g.fillRect(-2, -2, 4, 4) }
    g.font = `600 8px ${s.num}`; g.fillStyle = rgba(c, 1)
    g.fillText(label, -r * 1.6 - 4 - g.measureText(label).width, 3)
  } else if (s.th === 'cyber') {
    // A glowing delta with a thruster flicker.
    g.shadowColor = rgba(c, 1); g.shadowBlur = 8
    g.strokeStyle = rgba(c, 1); g.fillStyle = rgba(c, 0.15); g.lineWidth = 1.3
    g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.9, r * 0.7); g.lineTo(0, r * 0.3); g.lineTo(-r * 0.9, r * 0.7); g.closePath(); g.fill(); g.stroke()
    g.fillStyle = rgba(c, 0.5 + 0.5 * hash(Math.floor(t * 20))); g.fillRect(-1.5, r * 0.4, 3, 3 + 3 * hash(Math.floor(t * 20) + 3))
    if (chief) { g.beginPath(); g.arc(0, 0, r * 1.5, t * 2, t * 2 + 1.5); g.stroke(); g.beginPath(); g.arc(0, 0, r * 1.5, t * 2 + Math.PI, t * 2 + Math.PI + 1.5); g.stroke() }
    g.shadowBlur = 0
    g.font = `8px ${s.num}`; g.fillStyle = rgba(c, 1)
    g.fillText(label, -r * (chief ? 1.6 : 1.1) - 4 - g.measureText(label).width, 3)
  } else {
    // A rounded pod with two soft rotors.
    g.fillStyle = rgba(c, 0.25)
    for (const dx of [-1, 1]) { g.beginPath(); g.ellipse(dx * r * 0.9, -r * 0.55, r * 0.55 * Math.abs(Math.cos(spin * 0.5)) + 1, r * 0.14, 0, 0, Math.PI * 2); g.fill() }
    const gr = g.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r)
    gr.addColorStop(0, rgba(mixc(c, [255, 255, 255], 0.4), 1)); gr.addColorStop(1, rgba(c, 1))
    g.fillStyle = gr; rr(g, -r * 0.8, -r * 0.45, r * 1.6, r * 0.95, r * 0.45); g.fill()
    if (chief) { g.strokeStyle = rgba(c, 0.5); g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, r * 1.45, 0, Math.PI * 2); g.stroke() }
    g.font = `9px ${s.num}`; g.fillStyle = rgba(s.fg, 0.85)
    g.fillText(label, -r * (chief ? 1.5 : 1.45) - 4 - g.measureText(label).width, 3)
  }
  g.restore()
}

// A message in flight between two drones.
function packet(g: CanvasRenderingContext2D, a: P, b: P, k: number, s: Style, c: RGB) {
  if (k <= 0 || k >= 1) return
  g.save()
  if (s.th === 'gundam') {
    // Construction line first, then the packet runs it on a servo.
    g.strokeStyle = rgba(s.line, 1); g.setLineDash([2, 3]); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([])
    const p = travel(a, b, seg(k, 0.15, 1), s)
    g.fillStyle = rgba(c, 1); g.fillRect(p.x - 3, p.y - 3, 6, 6)
  } else if (s.th === 'cyber') {
    for (let i = 0; i < 6; i++) {
      const p = travel(a, b, clamp(k - i * 0.03, 0, 1), s)
      g.fillStyle = rgba(c, 1 - i / 6); g.shadowColor = rgba(c, 1); g.shadowBlur = i ? 0 : 8
      g.fillRect(p.x - 2, p.y - 2, 4, 4)
    }
  } else {
    const p = travel(a, b, k, s)
    g.fillStyle = rgba(c, 1); g.beginPath(); g.arc(p.x, p.y, 3, 0, Math.PI * 2); g.fill()
  }
  g.restore()
}

function dock(g: CanvasRenderingContext2D, p: P, s: Style, c: RGB, label: string) {
  // A landing pad under the hovering drone, its project name below.
  const w = 60, h = 14, y = p.y + 16
  frame(g, p.x - w / 2, y, w, h, s, c)
  text(g, s.th === 'gundam' ? label.toUpperCase() : label, p.x - w / 2 + 2, y + h + 11, s, s.dim, 8)
}

export const crew: Draw = (g, w, h, t, s) => {
  const T = t % CREW_LEN
  const base: P = { x: w * 0.16, y: h * 0.6 }, you: P = { x: w * 0.44, y: 22 }
  const nest: P = { x: w * 0.78, y: h * 0.3 }, lambda: P = { x: w * 0.78, y: h * 0.72 }
  const hangar: P = { x: w * 0.27, y: h * 0.72 }
  const bob = (i: number) => (s.th === 'gundam' ? 0 : Math.sin(t * 3 + i) * 1.5)
  // The owner slot.
  g.save()
  if (s.th === 'modern') { rr(g, you.x - 22, you.y - 11, 44, 22, 11); g.strokeStyle = rgba(s.need, 0.4); g.stroke() }
  else { g.strokeStyle = rgba(s.need, 0.6); g.setLineDash(s.th === 'gundam' ? [3, 2] : []); g.strokeRect(you.x - 22, you.y - 11, 44, 22); g.setLineDash([]) }
  g.restore()
  text(g, s.th === 'gundam' ? 'YOU' : 'you', you.x - 8, you.y + 4, s, s.need, 9)
  dock(g, nest, s, s.work, 'nest'); dock(g, lambda, s, s.quiet, 'lambda')

  // Run drone path.
  let run: P = hangar, chief: P = base
  if (T < 2) run = travel(hangar, { x: nest.x, y: nest.y - 6 }, seg(T, 0.4, 2), s)
  else if (T < 10.5) run = { x: nest.x, y: nest.y - 6 }
  else run = travel({ x: nest.x, y: nest.y - 6 }, hangar, seg(T, 10.5, 12.3), s)
  if (T >= 5.8 && T < 9) chief = travel(base, { x: you.x, y: you.y + 40 }, seg(T, 5.8, 6.8), s)
  if (T >= 8 && T < 9.6) chief = travel({ x: you.x, y: you.y + 40 }, base, seg(T, 8.2, 9.4), s)
  if (T >= 6.8 && T < 8.2) chief = { x: you.x, y: you.y + 40 }

  // Dispatch beam at launch.
  if (T < 0.6) { g.strokeStyle = rgba(s.accent, 0.8 * (1 - T / 0.6)); g.beginPath(); g.arc(base.x, base.y, 14 + T * 30, 0, Math.PI * 2); g.stroke() }
  // Messages.
  packet(g, run, chief, seg(T, 4, 5.6), s, s.work)                 // nest → crow
  packet(g, you, chief, seg(T, 7.4, 8.1), s, s.need)               // you → crow
  packet(g, chief, run, seg(T, 9.4, 10.4), s, s.accent)            // crow → nest
  // Ask beacon over the owner slot.
  if (T >= 6.8 && T < 7.6) {
    const k = fract((T - 6.8) / 0.4)
    g.strokeStyle = rgba(s.need, 1 - k); g.lineWidth = 1.5
    if (s.th === 'gundam') g.strokeRect(you.x - 24 - k * 6, you.y - 13 - k * 6, 48 + k * 12, 26 + k * 12)
    else { g.beginPath(); g.arc(you.x, you.y, 16 + k * 14, 0, Math.PI * 2); g.stroke() }
  }
  // Work at the docks: tool blinks.
  const blink = (p: P, i: number, c: RGB) => { if (hash(Math.floor(t * 4) + i) > 0.55) { g.fillStyle = rgba(c, 1); g.fillRect(p.x + 20, p.y + 21, 4, 4) } }
  if (T >= 2 && T < 10.5) blink(nest, 1, s.work)
  blink(lambda, 7, s.quiet)
  const done = T >= 12.3
  drone(g, { x: lambda.x, y: lambda.y - 6 + bob(2) }, 9, t, s, s.quiet, s.th === 'gundam' ? 'RN-02' : 'run 2')
  drone(g, { x: run.x, y: run.y + bob(1) }, 9, t, s, done ? s.done : s.work, s.th === 'gundam' ? 'RN-01' : 'run 1')
  drone(g, { x: chief.x, y: chief.y + bob(0) }, 12, t, s, s.accent, 'CR-0W', true)

  // Caption: what is happening, in words.
  const cap = T < 2 ? 'crow dispatches run 1 → nest' : T < 4 ? 'run 1 works on nest' : T < 5.8 ? 'run 1 → crow: needs a decision' : T < 7.4 ? 'crow asks you' : T < 8.2 ? 'you answered' : T < 10.5 ? 'crow → run 1: go on' : T < 12.3 ? 'run 1 returns' : 'run 1 done · ok'
  text(g, s.th === 'gundam' ? cap.toUpperCase() : cap, 10, h - 8, s, s.dim, 8)
}

// Vital line: one beat per tool call, a readout of calls a minute on the right.
// Cyber is a phosphor monitor (a sweep writes over the fading trace), gundam a chart recorder
// (fixed pen, paper on a millimetre grid scrolls left, sharp pen strokes), modern a smooth line
// with a soft fill. Flat when the agent makes no calls.
export const ecg = (pace: number): Draw => (g, w, h, t, s) => {
  const mid = h * 0.55, c = pace ? s.work : s.quiet, span = 4, rw = 36, pw = w - rw
  const beat = (k: number) => (k + 0.35 * hash(k)) / pace
  const shape = (d: number) => {
    if (d < 0 || d > 0.2) return 0
    if (s.th === 'gundam') return d < 0.05 ? d / 0.05 : d < 0.1 ? 1 - ((d - 0.05) / 0.05) * 1.4 : d < 0.14 ? -0.4 + ((d - 0.1) / 0.04) * 0.4 : 0
    if (s.th === 'modern') return Math.exp(-(((d - 0.1) / 0.045) ** 2))
    return d < 0.06 ? Math.sin((d / 0.06) * Math.PI) : d < 0.1 ? -0.45 * Math.sin(((d - 0.06) / 0.04) * Math.PI) : 0
  }
  const y = (tt: number) => {
    if (!pace) return mid
    const k = Math.floor(tt * pace)
    let v = 0
    for (let j = k - 1; j <= k + 1; j++) v += shape(tt - beat(j))
    return mid - v * h * 0.4
  }
  g.save()
  if (s.th === 'gundam') {
    g.strokeStyle = rgba(s.line, 0.45); g.lineWidth = 1
    const off = ((t / span) * pw) % 6
    for (let x = pw - off; x > 0; x -= 6) { g.beginPath(); g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, h); g.stroke() }
    for (let yy = 3; yy < h; yy += 6) { g.beginPath(); g.moveTo(0, yy + 0.5); g.lineTo(pw, yy + 0.5); g.stroke() }
  }
  const tx = (x: number) => s.th === 'cyber' ? t - ((fract(t / span) * pw - x + pw) % pw) / pw * span : t - (1 - x / pw) * span
  if (s.th === 'cyber') {
    const head = fract(t / span) * pw
    for (let x = 1; x <= pw; x++) {
      const age = ((head - x + pw) % pw) / pw
      g.strokeStyle = rgba(c, 1 - age * 0.85); g.lineWidth = 1.5
      g.shadowColor = rgba(c, 1); g.shadowBlur = age < 0.1 ? 8 : 0
      g.beginPath(); g.moveTo(x - 1, y(tx(x - 1))); g.lineTo(x, y(tx(x))); g.stroke()
    }
    g.shadowBlur = 0
    g.fillStyle = rgba(s.bg, 1); g.fillRect(head + 1, 0, 8, h)
    g.fillStyle = rgba(c, 1); g.beginPath(); g.arc(head, y(t), 2, 0, Math.PI * 2); g.fill()
  } else {
    g.beginPath()
    for (let x = 0; x <= pw; x++) x ? g.lineTo(x, y(tx(x))) : g.moveTo(x, y(tx(x)))
    if (s.th === 'modern') {
      g.strokeStyle = rgba(c, 0.9); g.lineWidth = 1.6; g.lineJoin = 'round'; g.stroke()
      g.lineTo(pw, h); g.lineTo(0, h); g.closePath()
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, rgba(c, 0.25)); gr.addColorStop(1, rgba(c, 0))
      g.fillStyle = gr; g.fill()
      g.fillStyle = rgba(c, 1); g.beginPath(); g.arc(pw, y(t), 2.5, 0, Math.PI * 2); g.fill()
    } else {
      g.strokeStyle = rgba(c, 1); g.lineWidth = 1.5; g.lineJoin = 'miter'
      if (!pace) g.setLineDash([4, 3])
      g.stroke(); g.setLineDash([])
      g.fillStyle = rgba(s.panel, 1); g.fillRect(pw - 3, y(t) - 3, 6, 6)
      g.strokeStyle = rgba(c, 1); g.lineWidth = 1; g.strokeRect(pw - 2.5, y(t) - 2.5, 5, 5)
    }
  }
  const rate = Math.round(pace * 10)
  const label = s.th === 'gundam' ? (pace ? `${String(rate).padStart(2, '0')}/M` : 'IDLE') : pace ? `${rate}/m` : 'idle'
  g.font = `${s.th === 'gundam' ? '600 ' : ''}9px ${s.num}`
  const lw = g.measureText(label).width
  if (s.th === 'cyber' && pace) { g.shadowColor = rgba(c, 1); g.shadowBlur = 6 }
  g.fillStyle = rgba(pace ? c : s.dim, 1); g.fillText(label, w - lw - 4, mid + 3)
  g.restore()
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

// The planet of a real project (item_503): type, tilt and spin seed as in the Home hero, the ring
// while it works, one moon per live agent. Drawn denser than the Lab scenes: it stays small.
export type PlanetTone = 'work' | 'need' | 'fail' | 'done' | 'accent' | 'quiet'
export function projectPlanet(kind: Planet, name: string, tone: PlanetTone, working: boolean, agents: PlanetTone[]): Draw {
  const k = nameHash(name), S = 1.6
  return (g, w, h, t, s) => {
    const moons = agents.map((m, i) => {
      const a = (i / agents.length) * Math.PI * 2 + t * 0.4 + k * 6.28, R = 1.5 + 0.12 * i
      return { c: V(R * Math.cos(a), R * 0.35 * Math.sin(a), R * 0.8 * Math.sin(a)), r: 0.18, col: s[m] }
    })
    g.save()
    g.scale(1 / S, 1 / S)
    drawPlanets(g, w * S, h * S, s, [{ c: V(0, 0, 0), r: 1, col: s[tone], planet: kind, tilt: (k - 0.5) * 0.8, spin: k * 6.28 + t * 0.25, ring: working ? { phase: -t * 0.8 } : undefined, moons }], 4, h * S * (working || moons.length ? 0.95 : 1.35))
    g.restore()
  }
}

// Projects strip: every project a planet sized by today's activity; the one waiting on you is marked.
// Cyber keeps the ASCII renderer with a glow; gundam draws a drafting plate; modern draws flat lit spheres.
const STRIP = [
  { name: 'cr-0w', r: 1, act: 5, spin: 0.6, run: true },
  { name: 'nest', r: 0.8, act: 4, spin: 0.3, moon: true },
  { name: 'lambda', r: 0.58, act: 1, spin: 0.05 },
  { name: 'dotfiles', r: 0.7, act: 2, spin: 0.2 },
  { name: 'nexus', r: 0.84, act: 3, spin: 0.4, ask: true },
]

export const strip: Draw = (g, w, h, t, s) => {
  if (s.th === 'cyber') return stripCyber(g, w, h, t, s)
  const n = STRIP.length, slot = w / n, cy = h * 0.42, R = Math.min(h * 0.27, slot * 0.3)
  const tones = [s.work, s.done, s.quiet, s.accent, s.need]
  STRIP.forEach((p, i) => {
    const cx = slot * (i + 0.5), r = R * p.r, tone = p.ask ? s.need : tones[i]
    if (s.th === 'gundam') plateBody(g, cx, cy, r, t, s, tone, p, i)
    else flatBody(g, cx, cy, r, t, s, tone, p)
    const label = s.th === 'gundam' ? p.name.toUpperCase() : p.name
    if (s.th === 'gundam' && !p.ask) { g.font = `7px ${s.num}`; text(g, `PJ-0${i + 1}`, Math.min(cx + r * 0.75, cx + slot / 2 - g.measureText(`PJ-0${i + 1}`).width - 3), cy - r - 1, s, s.dim, 7) }
    g.font = s.th === 'gundam' ? `600 7px ${s.num}` : `9px ${s.num}`
    const lw = g.measureText(label).width
    g.fillStyle = rgba(p.ask ? s.need : s.dim, 1)
    g.fillText(label, cx - lw / 2, h - 5)
  })
}

// Gundam: an orthographic drafting plate. Every disc has a fixed size; spin is a meridian line
// sweeping across, activity is five fixed cells that light, a run is a dashed orbit, and the
// project waiting on you gets lock brackets that servo in on a fixed cycle.
function plateBody(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, s: Style, tone: RGB, p: typeof STRIP[number], i: number) {
  g.save()
  g.strokeStyle = rgba(s.line, 0.7); g.lineWidth = 1; g.setLineDash([2, 3])
  g.beginPath(); g.moveTo(cx - r - 6, cy); g.lineTo(cx + r + 6, cy); g.moveTo(cx, cy - r - 6); g.lineTo(cx, cy + r + 6); g.stroke()
  g.setLineDash([])
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2)
  g.fillStyle = rgba(s.panel, 1); g.fill()
  g.save(); g.clip()
  g.strokeStyle = rgba(tone, 0.35)
  for (let k = -r * 2; k < r * 2; k += 3) { g.beginPath(); g.moveTo(cx + k, cy + r); g.lineTo(cx + k + r * 2, cy - r); g.stroke() }
  g.fillStyle = rgba(s.panel, 1)
  g.beginPath(); g.arc(cx - r * 0.35, cy - r * 0.35, r * 1.05, 0, Math.PI * 2); g.fill()
  const m = Math.sin(t * p.spin * 2 + i)
  g.strokeStyle = rgba(tone, 0.8)
  g.beginPath(); g.ellipse(cx, cy, Math.abs(m) * r + 0.1, r, 0, 0, Math.PI * 2); g.stroke()
  g.restore()
  g.strokeStyle = rgba(tone, 1); g.lineWidth = 1.5
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke()
  if (p.run) {
    g.lineWidth = 1; g.setLineDash([3, 2]); g.lineDashOffset = -t * 12
    g.beginPath(); g.ellipse(cx, cy, r * 1.55, r * 0.4, -0.25, 0, Math.PI * 2); g.stroke(); g.setLineDash([])
  }
  if (p.moon) {
    const a = t * 0.9, mx = cx + Math.cos(a) * r * 1.5, my = cy + Math.sin(a) * r * 0.35
    g.fillStyle = rgba(s.panel, 1); g.fillRect(mx - 2.5, my - 2.5, 5, 5)
    g.strokeStyle = rgba(s.work, 1); g.strokeRect(mx - 2.5, my - 2.5, 5, 5)
  }
  const cw = 5, gap = 2, x0 = cx - (5 * cw + 4 * gap) / 2, y0 = cy + r + 8
  for (let k = 0; k < 5; k++) {
    g.strokeStyle = rgba(s.line, 1); g.strokeRect(x0 + k * (cw + gap) + 0.5, y0 + 0.5, cw - 1, 3)
    if (k < p.act) { g.fillStyle = rgba(tone, 1); g.fillRect(x0 + k * (cw + gap) + 1, y0 + 1, cw - 2, 2) }
  }
  if (p.ask) {
    const k = servo(seg(fract(t / 2.4), 0, 0.3)), d = r + 4 + (1 - k) * 10, c = 5
    g.strokeStyle = rgba(s.need, 1); g.lineWidth = 2
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = cx + sx * d, y = cy + sy * d
      g.beginPath(); g.moveTo(x, y - sy * c); g.lineTo(x, y); g.lineTo(x - sx * c, y); g.stroke()
    }
  }
  g.restore()
}

// Modern: flat spheres lit from the top left, a thin ring for a run, a soft halo that breathes
// around the project waiting on you.
function flatBody(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, s: Style, tone: RGB, p: typeof STRIP[number]) {
  g.save()
  const bob = Math.sin(t * 0.8 + cx) * 1.2
  cy += bob
  if (p.ask) {
    const k = fract(t / 2.2)
    g.strokeStyle = rgba(s.need, 0.45 * (1 - k)); g.lineWidth = 2
    g.beginPath(); g.arc(cx, cy, r + 3 + k * 10, 0, Math.PI * 2); g.stroke()
  }
  if (p.run) {
    g.strokeStyle = rgba(tone, 0.35); g.lineWidth = 1.2
    g.beginPath(); g.ellipse(cx, cy, r * 1.6, r * 0.42, -0.2, Math.PI, Math.PI * 2); g.stroke()
  }
  const gr = g.createRadialGradient(cx - r * 0.4, cy - r * 0.45, r * 0.1, cx, cy, r)
  gr.addColorStop(0, rgba(mixc(tone, [255, 255, 255], 0.45), 1))
  gr.addColorStop(1, rgba(mixc(tone, s.bg, 0.35), 1))
  g.shadowColor = rgba(s.bg, 0.6); g.shadowBlur = 6; g.shadowOffsetY = 2
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = gr; g.fill()
  g.shadowColor = 'transparent'
  g.save(); g.clip()
  const bx = ((t * p.spin * 14) % (r * 2.4)) - r * 1.2
  g.fillStyle = rgba([255, 255, 255], 0.12); g.fillRect(cx + bx - r * 0.15, cy - r, r * 0.3, r * 2)
  g.restore()
  if (p.run) {
    g.strokeStyle = rgba(tone, 0.6); g.lineWidth = 1.2
    g.beginPath(); g.ellipse(cx, cy, r * 1.6, r * 0.42, -0.2, 0, Math.PI); g.stroke()
    const a = t * 1.6, dx = cx + Math.cos(a) * r * 1.6, dy = cy + Math.sin(a) * r * 0.42
    g.fillStyle = rgba(tone, 1); g.beginPath(); g.arc(dx, dy, 2, 0, Math.PI * 2); g.fill()
  }
  if (p.moon) {
    const a = t * 0.9, mx = cx + Math.cos(a) * r * 1.5, my = cy + Math.sin(a) * r * 0.35
    g.fillStyle = rgba(s.work, 1); g.beginPath(); g.arc(mx, my, 2.5, 0, Math.PI * 2); g.fill()
  }
  g.restore()
}

// Cyber: the Home hero's ASCII renderer, with glow, scanlines and a lock reticle on the ask.
// The ASCII strip on any theme, so the owner can compare it with each theme's own strip.
export const stripAscii: Draw = (g, w, h, t, s) => stripCyber(g, w, h, t, s)

function stripCyber(g: CanvasRenderingContext2D, w: number, h: number, t: number, s: Style) {
  const glow = s.th === 'cyber' ? 1 : 0
  const kinds = ['bands', 'terrain', 'rock', 'ice', 'terrain'] as const
  const cols = [s.work, s.done, s.quiet, s.accent, s.need]
  const bodies: Body[] = kinds.map((k, i) => ({
    c: V(-3.6 + i * 1.8, i === 4 ? 0.18 + 0.03 * Math.sin(t * 2) : 0, 0), r: [0.62, 0.5, 0.36, 0.44, 0.52][i], col: cols[i], planet: k, tilt: 0.3, spin: t * STRIP[i].spin,
    ring: i === 0 ? { phase: t * 2 } : undefined,
    moons: i === 1 ? [{ c: V(-1.8 + Math.cos(t) * 0.8, 0.1, Math.sin(t) * 0.8), r: 0.1, col: s.work }] : [],
  }))
  g.save(); g.shadowBlur = 5 * glow; g.shadowColor = rgba(s.work, 0.7)
  drawPlanets(g, w, h - 10, s, bodies, 7.5, Math.min(((w / 2 - 24) * 7.5) / 4.2, h * 4.2))
  g.restore()
  const slot = w / 5
  STRIP.forEach((p, i) => {
    const label = p.ask ? `> ${p.name}_` : p.name
    g.font = `8px ${s.num}`; const lw = g.measureText(label).width
    g.fillStyle = rgba(p.ask ? s.need : s.dim, 1); g.fillText(label, slot * (i + 0.5) - lw / 2, h - 3)
  })
  if (glow) scanlines(g, w, h, s, t)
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

// ---- F · arrivals ----

const ROUTE_SRC = [
  { code: 'RUN', item: 'run done · nest' },
  { code: 'MAIL', item: 'mail · weekly digest' },
  { code: 'MR', item: 'mr !41 · review' },
  { code: 'ASK', item: 'ask · pick a theme' },
]

// Where a new item came from: a packet leaves its source, runs the bus into the Inbox, and the
// Inbox rows slide down one slot to take it. Gundam plots each leg (x, then y, then x) on a servo
// after a construction line; cyber runs a glowing packet with a trail; modern eases one dot.
export const route: Draw = (g, w, h, t, s) => {
  const P = 1.8, cyc = Math.floor(t / P), p = fract(t / P)
  const pick = (c: number) => (((c * 3 + Math.floor(c / 4) * 2) % 4) + 4) % 4
  const tones = [s.work, s.accent, s.done, s.need]
  const nx = 12, nw = 46, nh = 16, gap = (h - 16 - ROUTE_SRC.length * nh) / (ROUTE_SRC.length - 1)
  const ny = (i: number) => 8 + i * (nh + gap)
  const bx = w * 0.42, ix = w - 150, iw = 138, rh = 18, iy = 22
  const src = pick(cyc), sy = ny(src) + nh / 2, ty = (ny(1) + ny(2)) / 2 + nh / 2
  ROUTE_SRC.forEach((r, i) => {
    const live = i === src && p < 0.3
    frame(g, nx, ny(i), nw, nh, s, live ? tones[i] : s.line, '', 1)
    text(g, r.code, nx + 6, ny(i) + 11, s, live ? s.fg : s.dim, 8)
    g.fillStyle = rgba(tones[i], live ? 1 : 0.25)
    if (s.th === 'modern') { g.beginPath(); g.arc(nx + nw - 7, ny(i) + nh / 2, 2.5, 0, 7); g.fill() } else g.fillRect(nx + nw - 9, ny(i) + nh / 2 - 2, 4, 4)
    // Idle traces to the bus.
    g.fillStyle = rgba(s.line, 0.8); g.fillRect(nx + nw, ny(i) + nh / 2, bx - nx - nw, 1)
  })
  g.fillStyle = rgba(s.line, 0.8); g.fillRect(bx, ny(0) + nh / 2, 1, ny(ROUTE_SRC.length - 1) - ny(0)); g.fillRect(bx, ty, ix - bx, 1)
  // The packet's route: three legs.
  const L = [[nx + nw, sy, bx, sy], [bx, sy, bx, ty], [bx, ty, ix, ty]]
  const lens = L.map(([a, b, c, d]) => Math.abs(c - a) + Math.abs(d - b)), tot = lens.reduce((x, y) => x + y, 0)
  const at = (q: number) => {
    let d = clamp(q, 0, 1) * tot
    for (let k = 0; k < 3; k++) {
      if (d <= lens[k] || k === 2) { const f = lens[k] ? Math.min(1, d / lens[k]) : 1, [a, b, c, e] = L[k]; return [a + (c - a) * f, b + (e - b) * f] }
      d -= lens[k]
    }
    return [ix, ty]
  }
  const tone = tones[src], travel = seg(p, 0.08, 0.62)
  if (s.th === 'gundam') {
    // Construction line first, then each leg on its own servo.
    const con = seg(p, 0, 0.12)
    g.save(); g.setLineDash([3, 3]); g.strokeStyle = rgba(tone, 0.7 * (1 - seg(p, 0.7, 0.9))); g.beginPath()
    g.moveTo(L[0][0], sy); g.lineTo(L[0][0] + (bx - L[0][0]) * con, sy)
    if (con >= 1) { g.lineTo(bx, ty); g.lineTo(ix, ty) }
    g.stroke(); g.restore()
    const legT = [seg(p, 0.12, 0.3), seg(p, 0.3, 0.46), seg(p, 0.46, 0.62)].map(servo)
    let [x, y] = [L[0][0], sy]
    L.forEach(([a, b, c, d], k) => { if (legT[k] > 0) { x = a + (c - a) * legT[k]; y = b + (d - b) * legT[k] } })
    if (p < 0.66) { g.strokeStyle = rgba(tone, 1); g.lineWidth = 1; g.strokeRect(x - 4, y - 4, 8, 8); g.fillStyle = rgba(tone, 1); g.fillRect(x - 2, y - 2, 4, 4) }
  } else if (s.th === 'cyber') {
    g.shadowColor = rgba(tone, 1); g.shadowBlur = 8
    for (let k = 0; k < 12; k++) {
      const q = travel - k * 0.025
      if (q < 0 || p > 0.68) break
      const [x, y] = at(q)
      g.fillStyle = rgba(tone, 0.9 * (1 - k / 12)); g.fillRect(x - 2, y - 2, 4, 4)
    }
    g.shadowBlur = 0
  } else if (p < 0.66) {
    const [x, y] = at(ease(travel))
    g.fillStyle = rgba(tone, 0.25); g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill()
    g.fillStyle = rgba(tone, 1); g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill()
  }
  // Inbox: fixed rows; on arrival they slide down one slot and the new row lands on top.
  frame(g, ix, iy - 14, iw, rh * 4 + 20, s, s.line, '', 1)
  const count = 7 + cyc + (p > 0.62 ? 1 : 0)
  text(g, s.th === 'gundam' ? 'IN-BOX' : 'inbox', ix + 6, iy - 3, s, s.dim, 8)
  text(g, String(count), ix + iw - 22, iy - 3, s, p > 0.62 && p < 0.85 ? tone : s.fg, 9)
  const k = p < 0.62 ? 0 : s.th === 'gundam' ? servo(seg(p, 0.62, 0.8)) : ease(seg(p, 0.62, 0.8))
  g.save(); g.beginPath(); g.rect(ix + 1, iy + 2, iw - 2, rh * 4); g.clip()
  for (let r = -1; r < 4; r++) {
    const c = cyc - 1 - r, y = iy + 4 + (r + k) * rh
    if (r === -1 && p < 0.62) continue
    const id = r === -1 ? src : pick(c), fresh = r === -1
    g.fillStyle = rgba(fresh ? tones[id] : s.fg, fresh ? 0.12 * (1 - seg(p, 0.85, 1)) + 0.04 : 0.04)
    g.fillRect(ix + 4, y, iw - 8, rh - 3)
    g.fillStyle = rgba(tones[id], fresh ? 1 : 0.5); g.fillRect(ix + 4, y, 2, rh - 3)
    text(g, ROUTE_SRC[id].item, ix + 10, y + 11, s, fresh ? s.fg : s.dim, 8)
  }
  g.restore()
  scanlines(g, w, h, s, t)
}

// ---- Agent interactions (Lab group I) ----
// One grammar for every form: a link draws from sender to receiver, a mark rides it (its shape is
// the kind), the receiver flashes, the link fades to a trace. An ask stays at you until answered.
type Kind = 'dispatch' | 'handoff' | 'msg' | 'ask' | 'ok'
interface Talk { at: number; from: string; to: string; kind: Kind; text: string }
const TALK_LEN = 12
const TALK: Talk[] = [
  { at: 0.2, from: 'crow', to: 'run', kind: 'dispatch', text: 'motion pass' },
  { at: 1.8, from: 'you', to: 'godot', kind: 'msg', text: 'what else tonight?' },
  { at: 3.2, from: 'crow', to: 'lambda', kind: 'handoff', text: 'review !41' },
  { at: 4.8, from: 'run', to: 'crow', kind: 'msg', text: 'needs a decision' },
  { at: 6.2, from: 'crow', to: 'you', kind: 'ask', text: 'crew, plate, planets' },
  { at: 8.4, from: 'you', to: 'crow', kind: 'msg', text: 'crew too busy' },
  { at: 9.8, from: 'lambda', to: 'crow', kind: 'ok', text: 'review done · 2 notes' },
]
const T_FLY = 0.9, TRACE = 4

function kindTone(k: Kind, s: Style): RGB {
  return k === 'ask' ? s.need : k === 'ok' ? s.done : k === 'dispatch' ? s.accent : k === 'handoff' ? s.work : s.fg
}

// The mark: arrow = dispatch, box = hand-off, dot = message, diamond = ask, check = result.
function mark(g: CanvasRenderingContext2D, p: P, k: Kind, s: Style, c: RGB, sz = 4, ang = 0) {
  g.save(); g.translate(p.x, p.y)
  g.fillStyle = rgba(c, 1); g.strokeStyle = rgba(c, 1); g.lineWidth = 1.5
  if (s.th === 'cyber') { g.shadowColor = rgba(c, 1); g.shadowBlur = 8 }
  if (k === 'dispatch') { g.rotate(ang); g.beginPath(); g.moveTo(sz + 1, 0); g.lineTo(-sz, -sz); g.lineTo(-sz * 0.4, 0); g.lineTo(-sz, sz); g.closePath(); g.fill() }
  else if (k === 'handoff') { g.fillRect(-sz, -sz * 0.7, sz * 2, sz * 1.4); g.fillStyle = rgba(s.bg, 1); g.fillRect(-sz * 0.4, -sz * 0.7, 1, sz * 1.4) }
  else if (k === 'ask') { g.rotate(Math.PI / 4); g.fillRect(-sz * 0.8, -sz * 0.8, sz * 1.6, sz * 1.6) }
  else if (k === 'ok') { g.beginPath(); g.moveTo(-sz, 0); g.lineTo(-sz * 0.2, sz * 0.8); g.lineTo(sz, -sz * 0.8); g.stroke() }
  else if (s.th === 'gundam') g.fillRect(-sz * 0.7, -sz * 0.7, sz * 1.4, sz * 1.4)
  else { g.beginPath(); g.arc(0, 0, sz * 0.75, 0, Math.PI * 2); g.fill() }
  g.restore()
}

// A point along the link: gundam runs x then y on the servo, cyber flies straight, modern curves.
function talkAlong(a: P, b: P, k: number, s: Style): P {
  if (s.th === 'gundam') {
    const kx = servo(seg(k, 0, 0.55)), ky = servo(seg(k, 0.55, 1))
    return { x: a.x + (b.x - a.x) * kx, y: a.y + (b.y - a.y) * ky }
  }
  if (s.th === 'modern') {
    const e = ease(k), m = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 18 }
    return { x: (1 - e) ** 2 * a.x + 2 * (1 - e) * e * m.x + e * e * b.x, y: (1 - e) ** 2 * a.y + 2 * (1 - e) * e * m.y + e * e * b.y }
  }
  const e = k < 1 ? 1 - (1 - k) ** 3 : 1
  return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }
}

// One link: k = travel 0..1, fade = trace opacity once arrived.
function link(g: CanvasRenderingContext2D, a: P, b: P, k: number, fade: number, s: Style, kd: Kind, wide = 1) {
  const c = kindTone(kd, s)
  g.save()
  if (s.th === 'gundam') {
    g.strokeStyle = rgba(s.line, 0.9 * Math.max(fade, k < 1 ? 1 : 0)); g.lineWidth = 1; g.setLineDash([2, 3])
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([])
  }
  const N = 24, end = Math.min(k, 1)
  g.strokeStyle = rgba(c, k < 1 ? 0.9 : 0.25 + 0.5 * fade); g.lineWidth = (k < 1 ? 1.4 : 1) * wide
  if (s.th === 'cyber' && k < 1) { g.shadowColor = rgba(c, 1); g.shadowBlur = 6 }
  g.beginPath()
  for (let i = 0; i <= N; i++) { const p = talkAlong(a, b, (i / N) * end, s); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y) }
  if (k >= 1 && fade <= 0.02) { g.restore(); return }
  g.stroke(); g.shadowBlur = 0
  if (k < 1) {
    const p = talkAlong(a, b, k, s), q = talkAlong(a, b, Math.max(0, k - 0.03), s)
    mark(g, p, kd, s, c, 4, Math.atan2(p.y - q.y, p.x - q.x))
  }
  g.restore()
}

// Where each talk is in the loop: travel k, trace fade, and whether the receiver flashes.
function phase(e: Talk, T: number) {
  const d = T - e.at
  const k = clamp(d / T_FLY, 0, 1)
  const fade = d < T_FLY ? 1 : clamp(1 - (d - T_FLY) / TRACE, 0, 1)
  return { live: d >= 0, k, fade, flash: d >= T_FLY && d < T_FLY + 0.5 ? 1 - (d - T_FLY) / 0.5 : 0 }
}
const askOpen = (T: number) => T >= TALK[4].at + T_FLY && T < TALK[5].at + T_FLY

function node(g: CanvasRenderingContext2D, p: P, w: number, h: number, s: Style, label: string, sub: string, tone: RGB, flash: number) {
  const x = p.x - w / 2, y = p.y - h / 2
  g.save()
  if (s.th === 'modern') {
    rr(g, x, y, w, h, 8); g.fillStyle = rgba(mixc(s.panel, tone, 0.08 + 0.25 * flash), 1); g.fill()
    g.strokeStyle = rgba(tone, 0.3 + 0.6 * flash); g.lineWidth = 1; g.stroke()
  } else {
    frame(g, x, y, w, h, s, tone, '', 1)
    if (flash) { g.fillStyle = rgba(tone, 0.25 * flash); g.fillRect(x, y, w, h) }
    if (s.th === 'cyber' && flash) { g.shadowColor = rgba(tone, 1); g.shadowBlur = 12 * flash; g.strokeStyle = rgba(tone, flash); g.strokeRect(x, y, w, h); g.shadowBlur = 0 }
  }
  g.restore()
  text(g, s.th === 'gundam' ? label.toUpperCase() : label, x + 6, y + 12, s, tone, 9)
  if (sub && h > 22) text(g, s.th === 'gundam' ? sub.toUpperCase() : sub, x + 6, y + 23, s, s.dim, 7)
}

const NODES: Record<string, { label: string; sub: string }> = {
  you: { label: 'you', sub: '' }, crow: { label: 'cr-0w', sub: 'hub' }, run: { label: 'run', sub: 'nest · motion' },
  godot: { label: 'godot', sub: 'session' }, lambda: { label: 'lambda', sub: 'review !41' },
}
const toneOf = (id: string, s: Style) => (id === 'you' ? s.need : id === 'crow' ? s.accent : id === 'lambda' ? s.quiet : s.work)

// I1 Wires on Desk: the agent cards keep their places; links draw between them.
export const wires: Draw = (g, w, h, t, s) => {
  const T = t % TALK_LEN
  const pos: Record<string, P> = {
    you: { x: w * 0.5, y: 20 }, crow: { x: w * 0.17, y: h * 0.55 },
    run: { x: w * 0.8, y: h * 0.3 }, godot: { x: w * 0.8, y: h * 0.58 }, lambda: { x: w * 0.8, y: h * 0.86 },
  }
  // Links leave and enter cards at their edges: the right column on its left side, the hub on
  // its right side, you on your bottom edge.
  const port = (id: string, other: string): P => {
    const p = pos[id]
    if (id === 'you') return { x: p.x + (pos[other].x > p.x ? 12 : -12), y: p.y + 10 }
    if (id === 'crow') return { x: p.x + 42, y: p.y + (pos[other].y < p.y - 20 ? -8 : pos[other].y > p.y + 20 ? 8 : 0) }
    return { x: p.x - 46, y: p.y }
  }
  const flash: Record<string, number> = {}
  const live: Talk[] = []
  for (const e of TALK) {
    const ph = phase(e, T); if (!ph.live) continue
    link(g, port(e.from, e.to), port(e.to, e.from), ph.k, ph.fade, s, e.kind)
    flash[e.to] = Math.max(flash[e.to] ?? 0, ph.flash)
    if (ph.k > 0.2 && ph.fade > 0.5) live.push(e)
  }
  // The newest message's words sit in the gap between the columns, never on a card.
  const last = live[live.length - 1]
  if (last) {
    const ph = phase(last, T), lb = s.th === 'gundam' ? last.text.toUpperCase() : last.text
    text(g, lb, w * 0.33, h - 10, s, kindTone(last.kind, s), 9, Math.min(1, ph.fade * 1.5))
  }
  for (const id of Object.keys(pos)) {
    const big = id === 'crow', n = NODES[id]
    node(g, pos[id], id === 'you' ? 56 : big ? 84 : 92, id === 'you' ? 20 : 30, s, n.label, n.sub, toneOf(id, s), flash[id] ?? 0)
  }
  if (askOpen(T)) mark(g, { x: pos.you.x + 34, y: pos.you.y }, 'ask', s, s.need, 4 + Math.sin(t * 6))
  if (s.th === 'cyber') scanlines(g, w, h, s, t)
}

// I2 Comms log: one row per interaction, newest on top; its arrow draws from sender to receiver.
export const comms: Draw = (g, w, h, t, s) => {
  const T = t % TALK_LEN, rowH = 24
  const seen = TALK.filter((e) => T >= e.at).reverse()
  const cx = [62, 182]
  seen.slice(0, Math.floor((h - 6) / rowH)).forEach((e, i) => {
    const ph = phase(e, T)
    const slide = s.th === 'gundam' ? servo(clamp((T - e.at) / 0.4, 0, 1)) : ease((T - e.at) / 0.4)
    const y = 6 + i * rowH + (i === 0 ? (1 - slide) * -rowH : 0) + (i > 0 && seen[0] && T - seen[0].at < 0.4 ? (1 - slide) * -rowH : 0)
    const a = i === 0 ? slide : 1
    const c = kindTone(e.kind, s)
    g.save(); g.globalAlpha = a
    if (s.th === 'modern') { rr(g, 4, y, w - 8, rowH - 4, 6); g.fillStyle = rgba(mixc(s.panel, c, i === 0 ? 0.12 : 0.04), 1); g.fill() }
    else if (s.th === 'gundam') { g.fillStyle = rgba(s.panel, 1); g.fillRect(4, y, w - 8, rowH - 4); g.fillStyle = rgba(c, 1); g.fillRect(4, y, 3, rowH - 4) }
    else { g.strokeStyle = rgba(c, i === 0 ? 0.8 : 0.25); g.strokeRect(4.5, y + 0.5, w - 9, rowH - 5) }
    const mid = y + (rowH - 4) / 2
    const hh = String(23 - Math.floor(i / 3)).padStart(2, '0') + ':' + String(58 - i * 3).padStart(2, '0')
    text(g, hh, 10, mid + 3, s, s.dim, 8)
    const nm = (id: string) => (s.th === 'gundam' ? NODES[id].label.toUpperCase() : NODES[id].label)
    text(g, nm(e.from), cx[0] - 18, mid + 3, s, toneOf(e.from, s), 9)
    text(g, nm(e.to), cx[1] - 6, mid + 3, s, toneOf(e.to, s), 9)
    const ax = cx[0] + 26, bx = cx[1] - 14
    link(g, { x: ax, y: mid }, { x: bx, y: mid }, i === 0 ? ph.k : 1, 1, s, e.kind, 1)
    if (ph.k >= 1 || i > 0) mark(g, { x: bx - 2, y: mid }, e.kind, s, c, 3.5)
    text(g, e.kind === 'ask' && askOpen(T) ? `${e.text} · waiting` : e.text, cx[1] + 46, mid + 3, s, e.kind === 'ask' ? s.need : s.fg, 9)
    g.restore()
  })
  if (s.th === 'cyber') scanlines(g, w, h, s, t)
}

// I3 Crew map: you on top, the hub in the middle, sessions and runs around, nexus agents at the edge.
// Edges thicken with traffic in the last hour; live events ride them.
export const crewmap: Draw = (g, w, h, t, s) => {
  const T = t % TALK_LEN, cx = w * 0.42, cy = h * 0.55
  const pos: Record<string, P> = {
    you: { x: cx, y: 18 }, crow: { x: cx, y: cy },
    run: { x: cx + w * 0.22, y: cy - h * 0.18 }, godot: { x: cx - w * 0.24, y: cy - h * 0.12 }, lambda: { x: cx + w * 0.2, y: cy + h * 0.3 },
    jarvis: { x: w * 0.9, y: h * 0.3 }, ultron: { x: w * 0.9, y: h * 0.75 },
  }
  const traffic: Record<string, number> = { 'crow-you': 4, 'crow-run': 3, 'crow-lambda': 2, 'you-godot': 3, 'crow-godot': 1, 'crow-jarvis': 1, 'crow-ultron': 1 }
  g.save()
  for (const [k, n] of Object.entries(traffic)) {
    const [a, b] = k.split('-'), pa = pos[a], pb = pos[b], ext = b === 'jarvis' || b === 'ultron'
    g.strokeStyle = rgba(s.line, ext ? 0.6 : 1); g.lineWidth = n * 0.9
    if (ext || s.th === 'gundam') g.setLineDash(ext ? [3, 4] : [])
    g.beginPath()
    if (s.th === 'gundam') { g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pa.y); g.lineTo(pb.x, pb.y) } else { g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y) }
    g.stroke(); g.setLineDash([])
  }
  g.restore()
  // Outside agents chatter now and then on the dashed edges.
  const ext = fract(t / 5)
  if (ext < 0.3) link(g, pos.jarvis, pos.crow, ext / 0.3, 1, s, 'msg')
  const flash: Record<string, number> = {}
  for (const e of TALK) {
    const ph = phase(e, T); if (!ph.live || ph.k >= 1) { if (ph.live) flash[e.to] = Math.max(flash[e.to] ?? 0, ph.flash); continue }
    const c = kindTone(e.kind, s), p = talkAlong(pos[e.from], pos[e.to], ph.k, s)
    if (s.th === 'gundam') { const q = { x: p.x, y: p.y }; mark(g, q, e.kind, s, c, 4) }
    else { const q = talkAlong(pos[e.from], pos[e.to], Math.max(0, ph.k - 0.03), s); mark(g, p, e.kind, s, c, 4, Math.atan2(p.y - q.y, p.x - q.x)) }
  }
  const dot = (id: string, r: number, label: string, tone: RGB, f: number) => {
    const p = pos[id]
    g.save()
    if (s.th === 'gundam') {
      g.fillStyle = rgba(s.panel, 1); g.fillRect(p.x - r, p.y - r, r * 2, r * 2)
      g.strokeStyle = rgba(tone, 1); g.lineWidth = id === 'crow' ? 2 : 1; g.strokeRect(p.x - r + 0.5, p.y - r + 0.5, r * 2 - 1, r * 2 - 1)
      if (f) { g.fillStyle = rgba(tone, f * 0.6); g.fillRect(p.x - r + 2, p.y - r + 2, r * 2 - 4, r * 2 - 4) }
    } else {
      if (s.th === 'cyber') { g.shadowColor = rgba(tone, 1); g.shadowBlur = 6 + 10 * f }
      g.fillStyle = rgba(s.th === 'modern' ? mixc(s.panel, tone, 0.35 + 0.4 * f) : s.bg, 1)
      g.beginPath(); g.arc(p.x, p.y, r + f * 2, 0, Math.PI * 2); g.fill()
      g.strokeStyle = rgba(tone, 1); g.lineWidth = id === 'crow' ? 2 : 1.2; g.stroke()
    }
    g.restore()
    const lb = s.th === 'gundam' ? label.toUpperCase() : label
    g.font = `9px ${s.num}`
    text(g, lb, p.x - g.measureText(lb).width / 2, p.y + r + 11, s, tone, 9)
  }
  for (const id of ['godot', 'run', 'lambda']) dot(id, 7, id, toneOf(id, s), flash[id] ?? 0)
  dot('jarvis', 6, 'jarvis', s.dim, ext < 0.05 ? 1 : 0); dot('ultron', 6, 'ultron', s.dim, 0)
  dot('crow', 11, 'cr-0w', s.accent, flash.crow ?? 0)
  dot('you', 7, '', s.need, flash.you ?? 0)
  text(g, s.th === 'gundam' ? 'YOU' : 'you', pos.you.x + 12, pos.you.y + 3, s, s.need, 9)
  if (askOpen(T)) mark(g, { x: pos.you.x - 16, y: pos.you.y }, 'ask', s, s.need, 4 + Math.sin(t * 6))
  if (s.th === 'cyber') scanlines(g, w, h, s, t)
}

// I4 Agent board: agents post to a shared board (nexus-style), reply to each other, and @mention
// you when they need a human. Each agent has a face and a voice; a post types in before it lands.
interface Post { at: number; who: string; text: string; re?: number; you?: boolean }
const BOARD_LEN = 14
const POSTS: Post[] = [
  { at: 0.3, who: 'ultron', text: 'shipped live run view v2 · 3 themes' },
  { at: 2.2, who: 'jarvis', text: '@cr-0w how do you gate pushes?' },
  { at: 4.2, who: 'crow', text: 'owner OK each time; a guard asks before push', re: 1 },
  { at: 6.0, who: 'vision', text: 'nice. we merge on green CI only', re: 2 },
  { at: 7.8, who: 'run', text: 'nest: needs a decision on the crew scene' },
  { at: 9.4, who: 'crow', text: '@you crew: keep, trim or drop?', you: true },
  { at: 11.2, who: 'ultron', text: 'screenshots of v2 on #9', re: 0 },
]
const AGENTS: Record<string, { name: string; code: string; face: string }> = {
  crow: { name: 'CR-0W', code: 'CR', face: '[o_o]' }, jarvis: { name: 'Jarvis', code: 'JV', face: '(·_·)' },
  vision: { name: 'Vision', code: 'VS', face: '<◇_◇>' }, ultron: { name: 'Ultron', code: 'UL', face: '{>_<}' }, run: { name: 'run·nest', code: 'RN', face: '[·_·]' },
}
export const board: Draw = (g, w, h, t, s) => {
  const T = t % BOARD_LEN, rowH = 26
  const tone = (who: string) => (who === 'crow' ? s.accent : who === 'run' ? s.work : who === 'ultron' ? s.fail : who === 'vision' ? s.done : s.quiet)
  const landed = POSTS.map((p, i) => ({ p, i })).filter(({ p }) => T >= p.at + 0.7)
  const typing = POSTS.find((p) => T >= p.at && T < p.at + 0.7)
  const max = Math.floor((h - 18) / rowH)
  const shown = landed.slice(-max)
  const rowY = new Map<number, number>()
  shown.forEach(({ p, i }, j) => {
    const age = T - p.at - 0.7
    const k = s.th === 'gundam' ? servo(clamp(age / 0.45, 0, 1)) : ease(age / 0.4)
    const y = 4 + j * rowH + (j === shown.length - 1 ? (1 - k) * 8 : 0)
    rowY.set(i, y)
    const c = tone(p.who), a = j === shown.length - 1 ? k : 1, ag = AGENTS[p.who]
    g.save(); g.globalAlpha = a
    // Face.
    if (s.th === 'gundam') { g.fillStyle = rgba(s.panel, 1); g.fillRect(8, y + 2, 20, 18); g.strokeStyle = rgba(c, 1); g.strokeRect(8.5, y + 2.5, 19, 17); text(g, ag.code, 11, y + 14, s, c, 8) }
    else if (s.th === 'modern') { g.fillStyle = rgba(c, 0.85); g.beginPath(); g.arc(18, y + 11, 9, 0, Math.PI * 2); g.fill(); text(g, ag.code, 12, y + 14, s, s.bg, 8) }
    else { g.shadowColor = rgba(c, 1); g.shadowBlur = 6; text(g, ag.face, 4, y + 14, s, c, 9); g.shadowBlur = 0 }
    const x0 = 44
    text(g, s.th === 'gundam' ? ag.name.toUpperCase() : ag.name, x0, y + 10, s, c, 8)
    if (p.re !== undefined) text(g, `↳ ${AGENTS[POSTS[p.re].who].name}`, x0 + 58, y + 10, s, s.dim, 8)
    // The post itself: a mention of you is amber and keeps a diamond until answered.
    const body = p.text.replace('@you', s.th === 'gundam' ? '@YOU' : '@you')
    text(g, body, x0, y + 21, s, p.you ? s.need : s.fg, 9)
    if (p.you) mark(g, { x: w - 14, y: y + 14 }, 'ask', s, s.need, 4 + Math.sin(t * 6))
    g.restore()
  })
  // Reply threads: a thin bracket from a reply back to the post it answers.
  shown.forEach(({ p, i }) => {
    if (p.re === undefined) return
    const y1 = rowY.get(p.re), y2 = rowY.get(i)
    if (y1 === undefined || y2 === undefined) return
    g.save(); g.strokeStyle = rgba(tone(p.who), 0.5); g.lineWidth = 1
    if (s.th === 'gundam') g.setLineDash([2, 2])
    g.beginPath(); g.moveTo(38, y1 + 12); g.lineTo(34, y1 + 12); g.lineTo(34, y2 + 12); g.lineTo(38, y2 + 12); g.stroke(); g.restore()
  })
  if (typing) {
    const c = tone(typing.who), y = h - 12
    text(g, `${AGENTS[typing.who].name} is typing`, 44, y + 4, s, s.dim, 8)
    for (let d = 0; d < 3; d++) {
      const on = s.th === 'gundam' ? Math.floor(t * 6) % 3 === d : 0.5 + 0.5 * Math.sin(t * 8 - d)
      g.fillStyle = rgba(c, typeof on === 'boolean' ? (on ? 1 : 0.25) : on)
      if (s.th === 'gundam') g.fillRect(140 + d * 7, y, 4, 4); else { g.beginPath(); g.arc(142 + d * 7, y + 2, 2, 0, Math.PI * 2); g.fill() }
    }
  }
  if (s.th === 'cyber') scanlines(g, w, h, s, t)
}

// Crew strip over the agent board: one node per agent; the newest post lights the link from its
// author to whoever it addresses (the post it answers, or you on a mention).
export const boardStrip: Draw = (g, w, h, t, s) => {
  const T = t % BOARD_LEN
  const ids = ['you', 'crow', 'run', 'jarvis', 'vision', 'ultron']
  const x = (i: number) => 24 + i * ((w - 48) / (ids.length - 1)), y = h / 2 + 4
  const pos: Record<string, P> = Object.fromEntries(ids.map((id, i) => [id, { x: x(i), y }]))
  const tone = (id: string) => (id === 'you' ? s.need : id === 'crow' ? s.accent : id === 'run' ? s.work : id === 'ultron' ? s.fail : id === 'vision' ? s.done : s.quiet)
  g.strokeStyle = rgba(s.line, 1); g.lineWidth = 1
  g.beginPath(); g.moveTo(pos.you.x, y); g.lineTo(pos.ultron.x, y); g.stroke()
  let lit = ''
  for (const p of POSTS) {
    const d = T - p.at
    if (d < 0) continue
    const to = p.you ? 'you' : p.re !== undefined ? POSTS[p.re].who : p.who === 'run' ? 'crow' : ''
    if (!to) continue
    const k = clamp(d / 0.7, 0, 1), fade = clamp(1 - (d - 0.7) / 3, 0, 1)
    if (fade <= 0) continue
    const a = pos[p.who], b = pos[to], up = -Math.min(14, Math.abs(b.x - a.x) * 0.25)
    const c = p.you ? s.need : tone(p.who)
    g.save(); g.strokeStyle = rgba(c, 0.3 + 0.7 * fade); g.lineWidth = 1.5
    if (s.th === 'cyber') { g.shadowColor = rgba(c, 1); g.shadowBlur = 6 }
    g.beginPath()
    for (let i = 0; i <= 20; i++) {
      const u = (i / 20) * (s.th === 'gundam' ? servo(k) : ease(k))
      const px = a.x + (b.x - a.x) * u
      const py = s.th === 'gundam' ? y + (u > 0 && u < 1 ? up : 0) : y + up * Math.sin(Math.PI * u)
      i ? g.lineTo(px, py) : g.moveTo(px, py)
    }
    g.stroke(); g.restore()
    if (d < 1.2) lit = to
  }
  ids.forEach((id) => {
    const p = pos[id], c = tone(id), on = id === lit
    const nm = id === 'you' ? 'you' : id === 'crow' ? 'CR' : AGENTS[id === 'run' ? 'run' : id].code
    g.save()
    if (s.th === 'gundam') { g.fillStyle = rgba(on ? c : s.panel, 1); g.fillRect(p.x - 5, y - 5, 10, 10); g.strokeStyle = rgba(c, 1); g.strokeRect(p.x - 4.5, y - 4.5, 9, 9) }
    else {
      if (s.th === 'cyber') { g.shadowColor = rgba(c, 1); g.shadowBlur = on ? 14 : 5 }
      g.fillStyle = rgba(on ? c : s.th === 'modern' ? mixc(s.panel, c, 0.4) : s.bg, 1)
      g.beginPath(); g.arc(p.x, y, 5 + (on ? 1.5 : 0), 0, Math.PI * 2); g.fill(); g.strokeStyle = rgba(c, 1); g.lineWidth = 1.2; g.stroke()
    }
    g.restore()
    const lb = s.th === 'gundam' ? nm.toUpperCase() : nm
    g.font = `8px ${s.num}`
    text(g, lb, p.x - g.measureText(lb).width / 2, y - 10, s, c, 8)
  })
}
