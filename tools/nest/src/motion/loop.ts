// One animation frame loop for every canvas effect (Motion Lab, req_036). A canvas draws only
// while it is on screen and the tab is visible. Device pixel ratio is capped at 1.5 and the
// frame delta is clamped, so a tab coming back does not jump.
import { useEffect, useRef } from 'react'
import type { RGB } from '../hero/vec'

export type ThemeName = 'cyber' | 'gundam' | 'modern'

// Colours and fonts of the theme the canvas sits in, read from its CSS variables.
export interface Style {
  th: ThemeName
  fg: RGB; dim: RGB; line: RGB; bg: RGB; panel: RGB
  work: RGB; need: RGB; fail: RGB; done: RGB; accent: RGB; quiet: RGB
  num: string; head: string
}

export type Draw = (g: CanvasRenderingContext2D, w: number, h: number, t: number, s: Style) => void

interface Entry { cv: HTMLCanvasElement; draw: Draw; style: Style; seen: boolean; still: () => boolean; t0: number }

const entries = new Set<Entry>()
let raf = 0, last = 0
const DPR_MAX = 1.5

function tick(now: number) {
  raf = 0
  if (document.hidden) return
  const dt = Math.min(50, last ? now - last : 16)
  last = now
  for (const e of entries) {
    if (!e.seen) continue
    if (!e.still()) e.t0 += dt / 1000
    paint(e)
  }
  if (entries.size) raf = requestAnimationFrame(tick)
}

function paint(e: Entry) {
  const g = e.cv.getContext('2d')
  if (!g) return
  const dpr = Math.min(DPR_MAX, devicePixelRatio || 1)
  const w = e.cv.clientWidth, h = e.cv.clientHeight
  if (!w || !h) return
  if (e.cv.width !== Math.round(w * dpr)) { e.cv.width = Math.round(w * dpr); e.cv.height = Math.round(h * dpr) }
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  e.draw(g, w, h, e.t0, e.style)
}

const start = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick) } }
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) start() })

const hex = (v: string, fb: RGB): RGB => {
  const s = v.trim()
  const m = /^#([0-9a-f]{6})$/i.exec(s)
  if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255] }
  const r = /rgba?\(([^)]+)\)/.exec(s)
  if (r) { const p = r[1].split(/[ ,/]+/).map(Number); return [p[0], p[1], p[2]] }
  return fb
}

export function readStyle(el: Element): Style {
  const cs = getComputedStyle(el)
  const v = (n: string, fb: RGB) => hex(cs.getPropertyValue(n), fb)
  const th = (el.closest('[data-theme]')?.getAttribute('data-theme') ?? 'modern') as ThemeName
  return {
    th,
    fg: v('--fg', [230, 230, 230]), dim: v('--dim', [150, 150, 160]), line: v('--line', [50, 50, 60]),
    bg: v('--panel-solid', [20, 20, 24]), panel: v('--panel-solid', [24, 24, 28]),
    work: v('--c-w', [120, 170, 255]), need: v('--c-n-fill', [240, 190, 40]), fail: v('--c-f', [255, 90, 100]),
    done: v('--c-d', [130, 210, 160]), accent: v('--accent', [180, 150, 240]), quiet: v('--c-q', [130, 130, 140]),
    num: cs.getPropertyValue('--font-num').trim() || 'monospace', head: cs.getPropertyValue('--font-head').trim() || 'sans-serif',
  }
}

// A canvas that runs `draw` in the shared loop. `still` freezes time (reduced motion): the
// scene keeps one readable frame.
export function useCanvas(draw: Draw, still = false) {
  const ref = useRef<HTMLCanvasElement>(null)
  const stillRef = useRef(still)
  stillRef.current = still
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const e: Entry = { cv, draw, style: readStyle(cv), seen: false, still: () => stillRef.current, t0: 1.7 }
    entries.add(e)
    const io = new IntersectionObserver(([x]) => { e.seen = x.isIntersecting; if (e.seen) { e.style = readStyle(cv); paint(e); start() } })
    io.observe(cv)
    return () => { io.disconnect(); entries.delete(e) }
  }, [draw])
  return ref
}

// Colour helpers for the scenes.
export const rgba = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
export const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
