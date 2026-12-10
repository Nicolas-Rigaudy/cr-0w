// Motion Lab effects (req_036): small living pieces that each carry one signal. Every piece reads
// its theme from the nearest [data-theme] and moves in that theme's language. `still` is the calm
// mode (reduced motion): one readable frame, no loop. Labels are optional: most effects read
// without words.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useCanvas, type Draw, type ThemeName } from './loop'
import './motion.css'

// Restarts a one-shot effect every `ms` so the Lab can show it again. Still mode shows the end.
export function useCycle(ms: number, still: boolean) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (still) return
    const id = setInterval(() => setN((x) => x + 1), ms)
    return () => clearInterval(id)
  }, [ms, still])
  return n
}

function useTheme<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [th, setTh] = useState<ThemeName>('modern')
  useEffect(() => {
    const t = ref.current?.closest('[data-theme]')?.getAttribute('data-theme') as ThemeName | undefined
    if (t) setTh(t)
  }, [])
  return [ref, th] as const
}

export function Scene({ draw, still, h = 120 }: { draw: Draw; still: boolean; h?: number }) {
  const ref = useCanvas(draw, still)
  return <canvas ref={ref} className="mx-scene" style={{ height: h }} />
}

// ---- B · activity pulse ----

export type Pace = 'active' | 'quiet' | 'stalled'

// A presence dot: fast when the agent acts, slow when it thinks, flat when stalled.
export function Pulse({ pace, still }: { pace: Pace; still: boolean }) {
  return (
    <span className={`mx-pulse mx-${pace}${still ? ' mx-still' : ''}`}>
      <i /><i /><i />
    </span>
  )
}

// ---- C · waiting on you ----

// A session row that waits for you. The beacon says "waiting"; the age and three fixed urgency
// cells say for how long. Past one minute and three minutes the beacon beats faster and the
// next cell lights. Nothing in the row changes size.
const WAIT_LEN = 9

export function Beacon({ still }: { still: boolean }) {
  const [t, setT] = useState(still ? 5 : 0)
  useEffect(() => {
    if (still) { setT(5); return }
    const t0 = performance.now()
    const id = setInterval(() => setT(((performance.now() - t0) / 1000) % WAIT_LEN), 250)
    return () => clearInterval(id)
  }, [still])
  // The lab compresses time: one second of the loop is forty seconds of waiting.
  const wait = Math.floor(t * 40)
  const level = wait < 60 ? 0 : wait < 180 ? 1 : 2
  const age = `${Math.floor(wait / 60)}m ${String(wait % 60).padStart(2, '0')}s`
  return (
    <div className={`mx-wait mx-u${level}${still ? ' mx-still' : ''}`}>
      <span className="mx-beacon">
        <i className="mx-b-core" /><i className="mx-b-ring" /><i className="mx-b-ring mx-b-r2" />
        <i className="mx-b-br mx-tl" /><i className="mx-b-br mx-tr" /><i className="mx-b-br mx-bl" /><i className="mx-b-br mx-br" />
      </span>
      <span className="mx-w-body"><b>nexus</b> asks · merge MR !41?</span>
      <span className="mx-w-age">{age}</span>
      <span className="mx-w-cells">{[0, 1, 2].map((i) => <i key={i} className={i <= level ? 'mx-on' : ''} />)}</span>
    </div>
  )
}

// A card that asks for you: its frame moves (marching edge, caution stripes, soft halo).
export function AskFrame({ still, children }: { still: boolean; children: ReactNode }) {
  return <div className={`mx-ask${still ? ' mx-still' : ''}`}><div className="mx-ask-in">{children}</div></div>
}

// ---- D · value change ----

const GLYPHS = '01アイウエオカキクケコ#$%&@'

// A readout tile: label, value, delta and the recent trace. Cyber decodes the digits, gundam
// rolls an odometer (one fixed drum per digit on a servo), modern eases the count. Every box
// keeps its size: the value is padded to a fixed width and the trace has a fixed frame.
const TRACE = 8

function Odometer({ value, width }: { value: number; width: number }) {
  const digits = String(value).padStart(width, ' ').split('')
  return (
    <span className="mx-odo">
      {digits.map((c, i) => (
        <span key={i} className="mx-drum">
          <span className="mx-drum-in" style={{ transform: `translateY(${c === ' ' ? 1 : -Number(c)}em)`, transitionDelay: `${(digits.length - 1 - i) * 70}ms` }}>
            {'0123456789'.split('').map((d) => <i key={d}>{d}</i>)}
          </span>
        </span>
      ))}
    </span>
  )
}

function Trace({ pts, th }: { pts: number[]; th: ThemeName }) {
  const W = 120, H = 34, lo = Math.min(...pts) - 1, hi = Math.max(...pts) + 1
  const xy = pts.map((v, i) => [4 + (i * (W - 8)) / (TRACE - 1), H - 4 - ((v - lo) / (hi - lo)) * (H - 8)])
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const last = xy[xy.length - 1]
  return (
    <svg className="mx-trace" viewBox={`0 0 ${W} ${H}`} width={W} height={H}>
      {th === 'gundam' && xy.map(([x, y], i) => <line key={'c' + i} x1={x} y1={H} x2={x} y2={y} className="mx-tr-con" />)}
      {th === 'modern' && <polygon points={`${xy[0][0]},${H} ${line} ${last[0]},${H}`} className="mx-tr-area" />}
      <polyline points={line} className="mx-tr-line" />
      {th === 'gundam' ? xy.map(([x, y], i) => <rect key={'p' + i} x={x - 2} y={y - 2} width={4} height={4} className="mx-tr-pt" />) : <circle cx={last[0]} cy={last[1]} r={2.5} className="mx-tr-pt" />}
    </svg>
  )
}

export function Ticker({ values, still, every = 2600, suffix = '', label = 'open MRs' }: { values: number[]; still: boolean; every?: number; suffix?: string; label?: string }) {
  const [ref, th] = useTheme<HTMLDivElement>()
  const n = useCycle(every, still)
  const at = (k: number) => values[((k % values.length) + values.length) % values.length]
  const v = at(n), prev = at(n - 1)
  const width = String(Math.max(...values)).length
  const [shown, setShown] = useState(String(v))
  useEffect(() => {
    const to = String(v)
    if (still || n === 0 || th === 'gundam') { setShown(to); return }
    let k = 0, id = 0
    const step = () => {
      k++
      if (th === 'cyber') {
        const fixed = Math.floor((k / 14) * to.length)
        setShown(to.split('').map((c, i) => (i < fixed ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join(''))
        if (k < 14) id = window.setTimeout(step, 40); else setShown(to)
      } else {
        const e = 1 - Math.pow(1 - k / 24, 3)
        setShown(String(Math.round(prev + (v - prev) * e)))
        if (k < 24) id = window.setTimeout(step, 22)
      }
    }
    step()
    return () => clearTimeout(id)
  }, [n, v, prev, th, still])
  const d = v - prev
  const pts = Array.from({ length: TRACE }, (_, i) => at(n - TRACE + 1 + i))
  return (
    <div ref={ref} className="mx-ticker">
      <span className="mx-t-label">{label}</span>
      <span className="mx-t-row">
        {th === 'gundam'
          ? <b className="mx-t-val"><Odometer value={v} width={width} />{suffix}</b>
          : <b key={n} className="mx-t-val" style={{ minWidth: `${width}ch` }}>{shown}{suffix}</b>}
        <em key={'d' + n} className={`mx-t-delta ${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}`}>{d > 0 ? '+' : d < 0 ? '−' : '±'}{Math.abs(d)}</em>
      </span>
      <Trace pts={pts} th={th} />
    </div>
  )
}

// Live counter (Desk D1, header badges): the Ticker's value change on a plain number. The theme is
// read at change time (the header can switch theme). gundam rolls drums, cyber decodes, modern eases.
export function Roll({ value, on }: { value: number; on: boolean }) {
  const prev = useRef(value)
  const [shown, setShown] = useState(String(value))
  const [th, setTh] = useState<ThemeName>('modern')
  useEffect(() => {
    const from = prev.current
    prev.current = value
    const to = String(value)
    const t = (document.documentElement.dataset.theme as ThemeName) || 'modern'
    setTh(t)
    if (!on || from === value || t === 'gundam') { setShown(to); return }
    let k = 0, id = 0
    const step = () => {
      k++
      if (t === 'cyber') {
        const fixed = Math.floor((k / 10) * to.length)
        setShown(to.split('').map((c, i) => (i < fixed ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join(''))
        if (k < 10) id = window.setTimeout(step, 40); else setShown(to)
      } else {
        const e = 1 - Math.pow(1 - k / 16, 3)
        setShown(String(Math.round(from + (value - from) * e)))
        if (k < 16) id = window.setTimeout(step, 25)
      }
    }
    step()
    return () => clearTimeout(id)
  }, [value, on])
  if (on && th === 'gundam') return <Odometer value={value} width={String(value).length} />
  return <>{shown}</>
}

// ---- E · meters ----

// Gundam gauges are a row of fixed cells that light up one after another: a filled box never
// changes size. Other themes hide the row and use the continuous fill.
function Cells({ v, prev, n = 20 }: { v: number; prev: number; n?: number }) {
  const on = Math.round(v * n), was = Math.round(prev * n)
  return (
    <span className="mx-cells">
      {Array.from({ length: n }, (_, i) => {
        const d = on >= was ? i - was : was - 1 - i
        return <i key={i} className={i < on ? 'on' : ''} style={{ transitionDelay: `${Math.max(0, d) * 35}ms` }} />
      })}
    </span>
  )
}

// Quota meter: segments, ticks at 75/85/95, the fill drifts to show it live.
export function Meter({ seq, still, label }: { seq: number[]; still: boolean; label?: string }) {
  const n = useCycle(2200, still)
  const v = seq[n % seq.length], prev = seq[(n + seq.length - 1) % seq.length]
  const lvl = v >= 95 ? 'crit' : v >= 85 ? 'warn' : v >= 75 ? 'soon' : 'ok'
  return (
    <div className={`mx-meter mx-${lvl}${still ? ' mx-still' : ''}`} style={{ ['--v' as string]: v / 100, ['--p' as string]: prev / 100 }}>
      <div className="mx-m-track">
        <div className="mx-m-ghost" />
        <div key={n} className="mx-m-fill" />
        <Cells v={v / 100} prev={prev / 100} />
        {[75, 85, 95].map((x) => <i key={x} className="mx-m-tick" style={{ left: `${x}%` }} />)}
      </div>
      {label !== undefined && <span className="mx-m-label">{label} {v}%</span>}
    </div>
  )
}

// Context bar to 150k (auto-compact) with the 120k split mark.
export function Context({ seq, still }: { seq: number[]; still: boolean }) {
  const n = useCycle(1800, still)
  const v = seq[n % seq.length], prev = seq[(n + seq.length - 1) % seq.length]
  return (
    <div className={`mx-ctx${v >= 120 ? ' mx-over' : ''}${still ? ' mx-still' : ''}`} style={{ ['--v' as string]: v / 150 }}>
      <div className="mx-c-fill" />
      <Cells v={v / 150} prev={prev / 150} n={30} />
      <i className="mx-c-mark" />
      <span className="mx-c-num">{v}k</span>
    </div>
  )
}

// Time to the quota reset: a ring that drains.
export function Drain({ still }: { still: boolean }) {
  return (
    <span className={`mx-drain${still ? ' mx-still' : ''}`}>
      <svg viewBox="0 0 36 36"><circle className="mx-d-bg" cx="18" cy="18" r="15" /><circle className="mx-d-arc" cx="18" cy="18" r="15" pathLength="100" /></svg>
      <b>1h12</b>
    </span>
  )
}

// ---- F · arrivals ----

const ARRIVALS = ['MR !412 ready for review', 'run finished: nest build', 'ask: pick a theme for Lab', 'mail: weekly digest', 'pipeline green on main']

// A new row lands at the top of a list.
export function Arrival({ still }: { still: boolean }) {
  const n = useCycle(2800, still)
  const rows = [0, 1, 2].map((i) => ARRIVALS[(n + ARRIVALS.length - i) % ARRIVALS.length])
  return (
    <div className={`mx-arrive${still ? ' mx-still' : ''}`}>
      {rows.map((r, i) => (
        <div key={n - i} className={`mx-a-row${i === 0 ? ' mx-new' : ''}`}>
          <span className="mx-a-code">{`IN-${String(400 + n - i).padStart(3, '0')}`}</span>{r}
        </div>
      ))}
    </div>
  )
}

// ---- G · outcomes ----

// A run that resolves: its stages light in order, then the verdict lands. On a fault the failing
// stage flags red, the rest are skipped, and the reason line names where it broke. Every stage
// is a fixed cell; nothing resizes.
const STAGES = ['lint', 'test', 'build', 'deploy']
const STAGE_MS = 380

export function Outcome({ kind, still }: { kind: 'ok' | 'fail'; still: boolean }) {
  const n = useCycle(4200, still)
  const failAt = kind === 'fail' ? 1 : -1
  const end = failAt >= 0 ? failAt + 1 : STAGES.length
  const [k, setK] = useState(still ? end : 0)
  useEffect(() => {
    if (still) { setK(end); return }
    setK(0)
    const id = setInterval(() => setK((x) => (x >= end ? x : x + 1)), STAGE_MS)
    return () => clearInterval(id)
  }, [n, still, end])
  const done = k >= end
  const state = (i: number) => (i === failAt && done ? 'fail' : failAt >= 0 && i > failAt && done ? 'skip' : i < k ? 'ok' : i === k && !done ? 'run' : 'wait')
  return (
    <div className={`mx-out mx-${kind}${done ? ' mx-done' : ''}${still ? ' mx-still' : ''}`}>
      <span className="mx-o-row">{kind === 'ok' ? 'nest · main @ 8f2c1' : 'nest · mr !41 @ c03e9'}</span>
      <span className="mx-o-mark">{done && (kind === 'ok' ? <><svg viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9" /></svg><b>CLEARED</b></> : <><svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15" /></svg><b>FAULT</b></>)}</span>
      <span className="mx-o-stages">
        {STAGES.map((st, i) => <span key={st} className={`mx-o-st mx-${state(i)}`}><i />{st}</span>)}
      </span>
      <span className="mx-o-why">{done ? (kind === 'ok' ? '41 tests · 1m 12s' : 'test · cache.spec:42 · 2 failed') : `${STAGES[Math.min(k, STAGES.length - 1)]}…`}</span>
    </div>
  )
}

// ---- H · freshness ----

// Data that stopped updating. The cycle shows the whole story: live (lamp on, value ticks with
// each poll), then the link drops (lamp off, value freezes), then a "last seen" age counts up
// while the theme's stale look settles in. Still mode shows the frozen state.
const STALE_LIVE = 2.6, STALE_LEN = 8

export function Stale({ still }: { still: boolean }) {
  const [t, setT] = useState(still ? STALE_LEN - 1 : 0)
  useEffect(() => {
    if (still) { setT(STALE_LEN - 1); return }
    const t0 = performance.now()
    const id = setInterval(() => setT(((performance.now() - t0) / 1000) % STALE_LEN), 100)
    return () => clearInterval(id)
  }, [still])
  const live = t < STALE_LIVE
  const polls = Math.floor(Math.min(t, STALE_LIVE) / 0.65)
  const value = 58 + (polls % 4)
  // The lab compresses time: one second of the loop is about two minutes of real age.
  const age = live ? 0 : Math.floor((t - STALE_LIVE) * 130)
  const ageTxt = age < 60 ? `${age}s` : `${Math.floor(age / 60)}m ${String(age % 60).padStart(2, '0')}s`
  return (
    <div className={`mx-stale ${live ? 'mx-live' : 'mx-lost'}${still ? ' mx-still' : ''}`}>
      <i key={live ? 'p' + polls : 'off'} className="mx-s-lamp" />
      <span className="mx-s-body">usage · account A <b>{value}%</b></span>
      <span className="mx-s-tag">{live ? 'live' : <>last seen <b>{ageTxt}</b></>}</span>
    </div>
  )
}

// Each poll that lands lights the next lamp of a fixed strip; the sweep wraps like a scope.
// A missed poll leaves its lamp red. The age since the last good poll sits beside it.
const HB_LAMPS = 16

export function Heartbeat({ still }: { still: boolean }) {
  const n = useCycle(900, still)
  const head = n % HB_LAMPS
  const missed = (i: number) => (n - ((head - i + HB_LAMPS) % HB_LAMPS)) % 11 === 7
  const lastOk = missed(head) ? 1 : 0
  return (
    <span className={`mx-hb${still ? ' mx-still' : ''}`}>
      <span className="mx-hb-strip">
        {Array.from({ length: HB_LAMPS }, (_, i) => {
          const age = (head - i + HB_LAMPS) % HB_LAMPS
          return <i key={i} className={missed(i) ? 'mx-miss' : ''} style={{ opacity: n === 0 && i > 0 ? 0.15 : Math.max(0.15, 1 - age / 10) }} />
        })}
        <b className="mx-hb-head" style={{ transform: `translateX(${head * 9}px)` }} />
      </span>
      <span className="mx-hb-txt">{lastOk ? 'missed · retry' : 'live · 0.9s'}</span>
    </span>
  )
}
