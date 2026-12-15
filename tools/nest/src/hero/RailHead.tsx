import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createHead, liveHeadOk, type HeadGL } from './gl/head'
import { cssColour, readHeadPalette } from './gl/palette'
import { CHARACTER, faceOf, HeadCtl } from './headCtl'
import { watchActive } from './active'
import { keepSlot } from './roam'
import type { Mood } from './model'

type RGB = [number, number, number]

// Head grid of the bake plus its margins (gl/head.ts BAKE and MARGIN), cell ratio 4:7.
const COLS = 216 + 2 * 10
const FONT_PER_CW = 6.65 / 4
const AMBIENT_MS = 33
// Motion D (owner pick 2026-11-25, item_249): a still frame at idle; blinks, asks and face changes
// play; a 2 s burst of ambient motion (breathing, drift, sway, holo scan) every 10-15 s.
export const BURST_MS = 2000, BURST_GAP: [number, number] = [10000, 15000]
const EASE = 0.2 // share of the burst spent easing the ambient clock in and out

// Ambient clock speed during a burst: eases from still to full speed and back to still.
export function burstRate(u: number): number {
  if (u <= 0 || u >= 1) return 0
  const k = Math.min(1, u / EASE, (1 - u) / EASE)
  return k * k * (3 - 2 * k)
}

const cssRgb = (name: string, fb: RGB): RGB => cssColour(getComputedStyle(document.documentElement).getPropertyValue(name), fb)

// The droid head alone, for the butler rail (item_176). Same renderer and controller as the
// Home hero, no table: it holds still, blinks, tilts when a new ask lands and moves in short
// bursts (motion D). Without WebGL or with reduced motion it shows nothing and the rail keeps its
// mood diamond. It stops while off screen, in a hidden tab or an unfocused window.
export function RailHead({ mood, working, asks }: { mood: Mood; working: boolean; asks: number }) {
  const box = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const [on, setOn] = useState(false)
  const cur = useRef({ mood, working, asks })
  cur.current = { mood, working, asks }
  const wake = useRef<() => void>(() => {})
  // The loop sleeps on a still frame: a new mood, work state or ask wakes it.
  useEffect(() => { wake.current() }, [mood, working, asks])

  // Its last box, read before the rail folds it away: the roaming head starts from there (item_420 S1).
  useLayoutEffect(() => {
    const el = box.current
    return () => { if (el?.classList.contains('on')) keepSlot(el.getBoundingClientRect()) }
  }, [])

  useEffect(() => {
    const c = cv.current, el = box.current
    if (!c || !el || !liveHeadOk()) return
    let gl: HeadGL | null = createHead(c, () => { gl = null; setOn(false) })
    if (!gl) return
    setOn(true)
    const ctl = new HeadCtl(CHARACTER.lively)
    let raf = 0, timer = 0, last = 0, seen = -1, lay = '', amb = 0, burstAt = -1e9, nextBurst = -1
    const gap = () => BURST_GAP[0] + Math.random() * (BURST_GAP[1] - BURST_GAP[0])
    let pal = { fail: cssRgb('--c-f', [255, 46, 99]), run: cssRgb('--c-w', [46, 242, 255]) }
    gl.palette(readHeadPalette())

    const place = () => {
      if (!gl) return
      const w = el.clientWidth
      const cw = w / COLS, dpr = window.devicePixelRatio || 1
      const k = `${w},${dpr}`
      if (k === lay) return
      lay = k
      const L = gl.layout({ cw, ch: (cw * 7) / 4, font: cw * FONT_PER_CW, dpr })
      c.style.width = `${L.w}px`; c.style.height = `${L.h}px`
      // Full height with the bake margins: the fin and the waving hands reach into them.
      c.style.left = `${-L.ox}px`; c.style.top = '0px'
      el.style.height = `${L.h}px`
    }
    const frame = (t: number) => {
      if (!gl || gl.lost()) return false
      const dt = last ? Math.min(t - last, 100) : 16
      last = t
      if (nextBurst < 0) nextBurst = t + gap()
      if (t >= nextBurst && t - burstAt >= BURST_MS) { burstAt = t; nextBurst = t + gap() }
      const u = (t - burstAt) / BURST_MS, burst = u >= 0 && u < 1
      amb += dt * burstRate(u)
      const s = cur.current
      if (seen >= 0 && s.asks > seen) ctl.ask(t)
      seen = s.asks
      const face = faceOf(s.mood, s.working)
      const eye = face === 'fail' ? pal.fail : face === 'run' ? pal.run : undefined
      const { frame: f, busy } = ctl.step({ t, dt, glances: [], face, eye, tip: pal.run, amb, quiet: !burst })
      // Shimmer holds with the body; a fail glitch keeps its own clock.
      gl.render(f, (f.glitch > 0 ? t : amb) / 1000)
      return busy || burst
    }
    const kick = () => {
      if (!gl || raf) return
      if (timer) { clearTimeout(timer); timer = 0 }
      raf = requestAnimationFrame((t) => {
        raf = 0
        if (!act.on()) { frame(t); last = 0; return }
        const busy = frame(t)
        // Still: sleep until the next blink or burst.
        const ms = busy ? AMBIENT_MS : Math.max(AMBIENT_MS, Math.min(ctl.wakeAt(), nextBurst) - performance.now())
        timer = window.setTimeout(() => { timer = 0; kick() }, ms)
      })
    }
    wake.current = kick
    const ro = new ResizeObserver(() => { place(); kick() })
    ro.observe(el)
    const mo = new MutationObserver(() => {
      pal = { fail: cssRgb('--c-f', pal.fail), run: cssRgb('--c-w', pal.run) }
      gl?.palette(readHeadPalette())
      kick()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-mode'] })
    const act = watchActive(el, (on) => {
      if (on) { kick(); return }
      cancelAnimationFrame(raf); clearTimeout(timer); raf = 0; timer = 0; last = 0
    })
    place()
    kick()
    return () => {
      wake.current = () => {}
      cancelAnimationFrame(raf); clearTimeout(timer)
      ro.disconnect(); mo.disconnect()
      act.stop()
      gl?.dispose(); gl = null
      setOn(false)
    }
  }, [])

  return (
    <div ref={box} className={`rail-head${on ? ' on' : ''}`} aria-hidden="true">
      <canvas ref={cv} />
    </div>
  )
}
