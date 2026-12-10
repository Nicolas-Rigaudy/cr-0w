import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { createHead, liveHeadOk, type HeadGL } from './gl/head'
import { cssColour, readHeadPalette } from './gl/palette'
import { CHARACTER, faceOf, HeadCtl, type Look } from './headCtl'
import { watchActive } from './active'
import { dockFor, isNight, lookAt, lookFor, nag, onCue, onReact, OWNER_IDLE_MS, RANK, restFor, slotFor, stopFor, takeSlot, topWant, type Cue, type Spot, type Want } from './roam'
import { motionOn } from '../motion/system'
import { onEvent, type AppEvent, type EvKind } from './events'
import type { Mood } from './model'

type RGB = [number, number, number]
const W = 180, COLS = 236, FONT_PER_CW = 6.65 / 4
const APPEAR_MS = 1100, MORPH_MS = 700, SLOT_WAIT_MS = 400, SMALL = 0.2, FLY_MS = 1500, HOLD_MS = 3600, BACK_MS = 1600, IDLE_MS = 50, BUSY_MS = 16, REST_CHECK_MS = 3000, METER_MS = 2200, FOLLOW_MS = 6000, NIGHT_LID = 0.5, NIGHT_DIM = 0.7
const EV_FLY = 700, EV_HOLD = 1100, EV_BACK = 900, DOWN_DIM = 0.6
// App events that fly the head to their target (item_420 S3); the rest act in place.
const FLIES = new Set<EvKind>(['route', 'launch', 'dispatch', 'mr', 'answered'])
const cssRgb = (name: string, fb: RGB): RGB => cssColour(getComputedStyle(document.documentElement).getPropertyValue(name), fb)
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)

// The rest spot: by the Moving block while a session works on the Desk, else bottom right.
function restSpot(h: number): Spot {
  const mv = document.querySelector('.dk .p-moving')
  const live = mv?.querySelector('.mx-pulse') ? mv.getBoundingClientRect() : null
  return restFor(live, innerWidth, innerHeight, W, h)
}

// Home: the folded rail strip it comes out of and goes back into.
function dockSpot(): Spot {
  const st = document.querySelector('.b-rail.folded .rl-strip')
  return st ? dockFor(st.getBoundingClientRect(), W) : { x: innerWidth - W / 2, y: 64 }
}

// What waits on the owner right now (item_420 S2), read from the page: Needs you rows and the MR
// line on the Desk, the Inbox tab badge, else the Desk tab when the rail mood says something waits.
type Spotted = Want & { el: Element }
function wants(waits: string): Spotted[] {
  const out: Spotted[] = []
  const needs = document.querySelector('.dk .p-needs')
  needs?.querySelectorAll<HTMLElement>('.mrow.unit').forEach((el) => {
    const failed = el.classList.contains('failed'), asks = !!el.querySelector('.mx-need')
    const id = el.dataset.sess ?? el.dataset.run ?? el.textContent ?? ''
    out.push({ kind: failed ? 'fail' : 'ask', rank: failed || asks ? RANK.fail : RANK.other, key: `row:${id}`, el })
  })
  const mr = needs?.querySelector('.mrsum')
  if (mr) out.push({ kind: 'ask', rank: RANK.mr, key: `mr:${[...mr.querySelectorAll('a')].map((a) => a.getAttribute('href')).join(' ')}`, el: mr })
  const inbox = document.querySelector('.top .pills a[href="/inbox"]')
  const ib = inbox?.querySelector<HTMLElement>('.badge-t')?.dataset.n
  if (inbox && ib) out.push({ kind: 'inbox', rank: RANK.inbox, key: `inbox:${ib}`, el: inbox })
  const desk = document.querySelector('.top .pills a[href="/desk"]')
  if (!needs && waits && desk) out.push({ kind: 'inbox', rank: RANK.other, key: `desk:${waits}`, el: desk })
  return out
}

// Hover or click on a pointed target marks its current want seen.
const seenKey = new WeakMap<Element, string>()
function watchSeen(w: Spotted) {
  const had = seenKey.has(w.el)
  seenKey.set(w.el, w.key)
  if (had) return
  const see = () => { const k = seenKey.get(w.el); if (k) nag.see(k) }
  w.el.addEventListener('pointerenter', see)
  w.el.addEventListener('click', see)
}

// The open rail's head slot, once the rail head has laid out.
const railSlot = () => {
  const r = document.querySelector('.b-rail:not(.folded) .rail-head')?.getBoundingClientRect()
  return r && r.width > 0 && r.height > 0 ? r : null
}

// Roaming head (item_405 step 8, ask 20261210-084558-a38b30): with the rail folded, the live GL
// head sits on the page with nothing behind it. A cue flies it to the row or link it is about,
// with the matching gesture, and rings the target; then it goes back to rest. Hover makes it
// think; a click waves and opens the chat. Chat morph (item_420 S1): when the rail opens
// (docked), it flies to the rail head slot and grows to its size, then hands over (done); when
// the rail folds, it starts from the rail head's last box and flies out to rest. Without a slot
// (first load) it comes out of the folded strip.
export function RoamHead({ mood, working, waits, docked, open, done }: { mood: Mood; working: boolean; waits: string; docked: boolean; open: () => void; done: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const tool = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  const cur = useRef({ mood, working, waits, open, done, hover: false, click: 0 })
  cur.current = { ...cur.current, mood, working, waits, open, done }
  const dock = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    const c = cv.current, el = box.current, rg = ring.current, tl = tool.current
    if (!c || !el || !rg || !tl || !liveHeadOk()) return
    let gl: HeadGL | null = createHead(c, () => { gl = null; setOn(false) })
    if (!gl) return
    const ctl = new HeadCtl(CHARACTER.lively, 7, false)
    let pal = { fail: cssRgb('--c-f', [255, 46, 99]), run: cssRgb('--c-w', [46, 242, 255]) }
    gl.palette(readHeadPalette(el))
    const L = gl.layout({ cw: W / COLS, ch: ((W / COLS) * 7) / 4, font: (W / COLS) * FONT_PER_CW, dpr: devicePixelRatio || 1 })
    c.style.width = `${L.w}px`; c.style.height = `${L.h}px`; c.style.left = `${-L.ox}px`
    el.style.height = `${L.h}px`
    const H = L.h
    setOn(true)

    // Flight: from, to, start, length. A queue holds cues that land mid-flight.
    const slot = takeSlot()
    const start = slot ? slotFor(slot, W) : { ...dockSpot(), scale: SMALL }
    let pos: Spot = start, from = pos, to = pos, ts = 0, dur = 1, sc = start.scale, scFrom = sc, scTo = sc
    let look: Look | undefined, face: 'fail' | undefined, busyUntil = 0, docking = false
    let restLook: Look | undefined, waiting = false
    // Small reactions (item_420 S4): a look held for a while, the owner's last input and cursor.
    let glance: { el: Element; until: number } | null = null
    let input = performance.now(), cursor: Spot | null = null, followUntil = 0
    const queue: Cue[] = [], timers: number[] = []
    // App events (item_420 S3): one at a time, the latest wins; a cue visit cancels it.
    const evTimers: number[] = []
    let evOn = false, visiting = false, dimUntil = 0
    const go = (s: Spot, ms: number, size = 1) => { from = pos; to = s; ts = performance.now(); dur = ms; scFrom = sc; scTo = size }
    const later = (f: () => void, ms: number) => { timers.push(window.setTimeout(f, ms)) }
    const hush = () => rg.classList.remove('on')
    const toolOff = () => { tl.className = 'mx-tool'; tl.removeAttribute('style'); tl.removeAttribute('data-t') }
    // While an event plays the head lets clicks through: it never covers what the owner clicks.
    const evStop = () => { evTimers.forEach(clearTimeout); evTimers.length = 0; evOn = false; toolOff(); el.style.pointerEvents = '' }
    const evLater = (f: () => void, ms: number) => { evTimers.push(window.setTimeout(f, ms)) }
    const visit = (q: Cue) => {
      const t = performance.now()
      evStop(); visiting = true
      // A visit counts as pointing at that want: the repeat starts from here.
      for (const w of wants(cur.current.waits)) if (w.el === q.el || w.el.contains(q.el)) nag.pointed(w.key, Date.now())
      busyUntil = t + FLY_MS + HOLD_MS
      hush(); look = undefined; face = undefined
      go(stopFor(q.kind, q.el.getBoundingClientRect(), W, H), FLY_MS)
      later(() => {
        const r = q.el.getBoundingClientRect(), now = performance.now()
        Object.assign(rg.style, { left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` })
        rg.className = `mx-ring on${q.kind === 'fail' ? ' f' : ''}`
        look = lookFor(q.kind)
        if (q.kind === 'fail') face = 'fail'
        else { ctl.present(now); ctl.ask(now) }
      }, FLY_MS)
      later(() => {
        hush(); look = undefined; face = undefined
        const next = queue.shift()
        if (next) visit(next)
        else { visiting = false; go(restSpot(H), BACK_MS); busyUntil = performance.now() + BACK_MS }
      }, FLY_MS + HOLD_MS)
      kick()
    }
    // Out of the rail head slot (or the strip) on mount, to rest.
    go(restSpot(H), slot ? MORPH_MS : APPEAR_MS); busyUntil = performance.now() + (slot ? MORPH_MS : APPEAR_MS)
    // Into the open rail's head slot; the rail head takes over on landing.
    dock.current = () => {
      if (docking) return
      docking = true
      timers.forEach(clearTimeout); timers.length = 0; queue.length = 0; evStop()
      hush(); look = undefined; face = undefined; busyUntil = Infinity
      const since = performance.now()
      const aim = () => {
        const r = railSlot()
        if (!r && performance.now() - since < SLOT_WAIT_MS) { requestAnimationFrame(aim); return }
        if (!r) { cur.current.done(); return }
        const s = slotFor(r, W)
        go(s, MORPH_MS, s.scale); kick()
        later(() => cur.current.done(), MORPH_MS)
      }
      requestAnimationFrame(aim)
    }
    // Small reactions in place: skipped while it flies, visits or docks.
    const offReact = onReact((r) => {
      const t = performance.now()
      if (!motionOn() || t < busyUntil) return
      if (r.kind === 'nod') ctl.nod(t)
      else if (r.kind === 'present') ctl.present(t)
      else if (r.el) glance = { el: r.el, until: t + METER_MS }
      kick()
    })
    // Owner idle 2 minutes: the eyes follow the cursor when it moves again, for a few seconds.
    const moved = (e: PointerEvent) => {
      const t = performance.now()
      if (t - input > OWNER_IDLE_MS && motionOn()) followUntil = t + FOLLOW_MS
      input = t
      cursor = { x: e.clientX, y: e.clientY }
      if (t < followUntil) kick()
    }
    const typed = () => { input = performance.now(); followUntil = 0 }
    addEventListener('pointermove', moved, { passive: true })
    addEventListener('keydown', typed)
    const off = onCue((q) => {
      if (performance.now() < busyUntil && !evOn) { if (queue.length < 3) queue.push(q); return }
      visit(q)
    })
    // The tool drawn for an event: at a box on the page, or as a line from the head to it.
    const toolAt = (name: string, r: { left: number; top: number; width: number; height: number }, text?: string) => {
      Object.assign(tl.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
      if (text) tl.dataset.t = text
      tl.className = `mx-tool on t-${name}`
    }
    const head = () => ({ x: pos.x + (W * sc) / 2, y: pos.y + (H * sc) * 0.55 })
    const wire = (r: DOMRect) => {
      const h = head(), x = r.left + 8, y = r.top + r.height / 2
      Object.assign(tl.style, { left: `${h.x}px`, top: `${h.y}px`, width: `${Math.hypot(x - h.x, y - h.y)}px`, height: '2px', transform: `rotate(${Math.atan2(y - h.y, x - h.x)}rad)` })
      tl.className = 'mx-tool on t-wire'
    }
    const perform = (e: AppEvent, r: DOMRect | null, t: number) => {
      const k = e.kind
      if (k === 'route') ctl.nod(t)
      else if (k === 'load' || k === 'mail') { if (e.el) glance = { el: e.el, until: t + EV_HOLD } }
      else if (k === 'refresh') { const h = head(); toolAt('wrench', { left: h.x + W * 0.3, top: h.y - 30, width: 22, height: 22 }) }
      else if (k === 'launch' && r) { wire(r); ctl.nod(t) }
      else if (k === 'dispatch' && r) toolAt('stamp', r, 'RUN')
      else if (k === 'run') {
        if (e.ok === true) ctl.nod(t)
        else if (e.ok === false) face = 'fail'
        else if (r) toolAt('scan', r)
      } else if (k === 'mr') { if (e.ok) ctl.present(t); else if (r) toolAt('weld', { left: r.left, top: r.top + r.height / 2 - 10, width: 20, height: 20 }); else ctl.nod(t) }
      else if (k === 'answered' && r) toolAt('stamp', r, 'SENT')
      else if (k === 'rail') glance = e.ok && e.el ? { el: e.el, until: Infinity } : null
      else if (k === 'theme') toolAt('sweep', { left: 0, top: 0, width: 3, height: innerHeight })
      else if (k === 'down') { face = 'fail'; dimUntil = t + EV_HOLD * 2 }
    }
    const offEv = onEvent((e) => {
      const t = performance.now()
      if (!motionOn() || docking || visiting) return
      evStop(); look = undefined; face = undefined; glance = null
      evOn = true; el.style.pointerEvents = 'none'
      const b = e.el?.isConnected ? e.el.getBoundingClientRect() : null
      const r = b && b.width > 0 && b.bottom > 0 && b.top < innerHeight ? b : null
      const end = () => { toolOff(); face = undefined; evOn = false; el.style.pointerEvents = ''; kick() }
      if (r && FLIES.has(e.kind)) {
        go(stopFor('ask', r, W, H), EV_FLY)
        busyUntil = t + EV_FLY + EV_HOLD + EV_BACK
        evLater(() => { perform(e, e.el!.getBoundingClientRect(), performance.now()); kick() }, EV_FLY)
        evLater(() => { end(); go(restSpot(H), EV_BACK) }, EV_FLY + EV_HOLD)
      } else {
        busyUntil = e.kind === 'rail' && e.ok ? Infinity : t + EV_HOLD
        perform(e, r, t)
        if (busyUntil !== Infinity) evLater(end, EV_HOLD)
      }
      if (e.kind === 'rail' && !e.ok) { busyUntil = 0; evOn = false; el.style.pointerEvents = '' }
      kick()
    })
    // At rest: the top want first (fly to it when due, else look its way), then the rest spot,
    // which follows the Desk (a session starts or the last one ends).
    const watch = window.setInterval(() => {
      if (performance.now() < busyUntil) return
      const w = topWant(wants(cur.current.waits))
      waiting = !!w
      if (w) {
        watchSeen(w)
        if (nag.due(w.key, Date.now())) { visit({ kind: w.kind, el: w.el }); return }
        const r = w.el.getBoundingClientRect(), hx = pos.x + W / 2, hy = pos.y + H / 2
        restLook = lookAt(r.left + r.width / 2, r.top + r.height / 2, hx, hy)
      } else restLook = undefined
      kick()
      const s = restSpot(H)
      if (Math.hypot(s.x - to.x, s.y - to.y) > 24) { go(s, BACK_MS); busyUntil = performance.now() + BACK_MS; kick() }
    }, REST_CHECK_MS)

    let raf = 0, timer = 0, last = 0, seenClick = 0
    const t0 = performance.now()
    const frame = (t: number) => {
      if (!gl || gl.lost()) return false
      const k = Math.min(1, (t - ts) / dur), e = ease(k), flying = k < 1
      pos = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e }
      sc = scFrom + (scTo - scFrom) * e
      const arc = Math.sin(Math.PI * e) * (docking ? -18 : -36), bob = docking ? 0 : Math.sin((t - t0) / 650) * 3
      el.style.transform = `translate(${pos.x}px, ${pos.y + arc + bob}px) scale(${sc})`
      const night = isNight(new Date()) && motionOn()
      el.style.opacity = String(Math.min(1, (sc - SMALL) / 0.4) * (night ? NIGHT_DIM : 1) * (t < dimUntil ? DOWN_DIM : 1))
      const s = cur.current
      if (s.click !== seenClick) { seenClick = s.click; ctl.wave(t) }
      const dt = last ? Math.min(t - last, 100) : 16
      last = t
      // Working face only when nothing waits on the owner.
      const f = face ?? (waiting && s.mood !== 'fail' ? 'idle' : faceOf(s.mood, s.working))
      const eye = f === 'fail' ? pal.fail : f === 'run' ? pal.run : undefined
      const hx = pos.x + W / 2, hy = pos.y + H / 2
      if (glance && t > glance.until) glance = null
      const gr = glance?.el.getBoundingClientRect()
      const follow = t < followUntil && cursor ? lookAt(cursor.x, cursor.y, hx, hy) : undefined
      const lk = flying ? { yaw: Math.sign(to.x - from.x) * 22, pitch: Math.sign(to.y - from.y) * 5 }
        : look ?? (gr ? lookAt(gr.left + gr.width / 2, gr.top + gr.height / 2, hx, hy) : follow ?? restLook)
      const { frame: fr, busy } = ctl.step({ t, dt, glances: [], face: f, eye, tip: pal.run, look: lk, hover: s.hover })
      if (night) fr.blink = Math.max(fr.blink, NIGHT_LID)
      gl.render(fr, t / 1000)
      return flying || busy || !!glance || t < followUntil
    }
    const kick = () => {
      if (!gl || raf) return
      if (timer) { clearTimeout(timer); timer = 0 }
      raf = requestAnimationFrame((t) => {
        raf = 0
        if (!act.on()) { frame(t); last = 0; return }
        const busy = frame(t)
        timer = window.setTimeout(() => { timer = 0; kick() }, busy ? BUSY_MS : IDLE_MS)
      })
    }
    const mo = new MutationObserver(() => {
      pal = { fail: cssRgb('--c-f', pal.fail), run: cssRgb('--c-w', pal.run) }
      gl?.palette(readHeadPalette(el))
      kick()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-mode'] })
    const act = watchActive(el, (a) => {
      if (a) { kick(); return }
      cancelAnimationFrame(raf); clearTimeout(timer); raf = 0; timer = 0; last = 0
    })
    kick()
    return () => {
      dock.current = null
      off(); offReact(); offEv(); evStop(); removeEventListener('pointermove', moved); removeEventListener('keydown', typed)
      timers.forEach(clearTimeout); clearInterval(watch); mo.disconnect(); act.stop()
      cancelAnimationFrame(raf); clearTimeout(timer)
      gl?.dispose(); gl = null
      setOn(false)
    }
  }, [])

  // Rail opened: fly in, or hand over at once when there is no live head.
  useEffect(() => {
    if (!docked) return
    if (dock.current) dock.current()
    else cur.current.done()
  }, [docked])

  const click = () => {
    if (docked) return
    cur.current.click++
    cur.current.hover = false
    setTimeout(() => cur.current.open(), 600)
  }
  return createPortal(
    <>
      <div ref={ring} className="mx-ring" aria-hidden="true" />
      <div ref={tool} className="mx-tool" aria-hidden="true" />
      <div ref={box} className={`mx-roam${on ? ' on' : ''}`} role="button" tabIndex={-1} title="Open CR-0W" aria-label="Open CR-0W"
        onClick={click} onPointerEnter={() => { cur.current.hover = true }} onPointerLeave={() => { cur.current.hover = false }}>
        <canvas ref={cv} />
      </div>
    </>,
    document.body,
  )
}
