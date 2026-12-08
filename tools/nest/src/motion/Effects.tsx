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

export function Beacon({ still }: { still: boolean }) {
  return (
    <span className={`mx-beacon${still ? ' mx-still' : ''}`}>
      <i className="mx-b-core" /><i className="mx-b-ring" /><i className="mx-b-ring mx-b-r2" />
      <i className="mx-b-br mx-tl" /><i className="mx-b-br mx-tr" /><i className="mx-b-br mx-bl" /><i className="mx-b-br mx-br" />
    </span>
  )
}

// A card that asks for you: its frame moves (marching edge, caution stripes, soft halo).
export function AskFrame({ still, children }: { still: boolean; children: ReactNode }) {
  return <div className={`mx-ask${still ? ' mx-still' : ''}`}><div className="mx-ask-in">{children}</div></div>
}

// ---- D · value change ----

const GLYPHS = '01アイウエオカキクケコ#$%&@'

// A number that changes: cyber decodes, gundam flips in steps, modern eases with a delta chip.
export function Ticker({ values, still, every = 2600, suffix = '' }: { values: number[]; still: boolean; every?: number; suffix?: string }) {
  const [ref, th] = useTheme<HTMLSpanElement>()
  const n = useCycle(every, still)
  const v = values[n % values.length], prev = values[(n + values.length - 1) % values.length]
  const [shown, setShown] = useState(String(v))
  useEffect(() => {
    const to = String(v)
    if (still || n === 0) { setShown(to); return }
    let k = 0, id = 0
    const step = () => {
      k++
      if (th === 'cyber') {
        const fixed = Math.floor((k / 14) * to.length)
        setShown(to.split('').map((c, i) => (i < fixed ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join(''))
        if (k < 14) id = window.setTimeout(step, 40); else setShown(to)
      } else if (th === 'gundam') {
        // Servo count: fast travel, a hair past the target, hard settle.
        const x = k / 16, e = k >= 16 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(5 * x)
        setShown(String(Math.round(prev + (v - prev) * e)))
        if (k < 16) id = window.setTimeout(step, 20)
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
  return (
    <span ref={ref} className="mx-ticker">
      <b key={n} className="mx-t-val">{shown}{suffix}</b>
      {n > 0 && d !== 0 && <em key={'d' + n} className={`mx-t-delta ${d > 0 ? 'up' : 'down'}`}>{d > 0 ? '+' : ''}{d}</em>}
    </span>
  )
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

// A packet runs from the source to the list: where the new thing came from.
export function Packet({ still }: { still: boolean }) {
  return (
    <div className={`mx-packet${still ? ' mx-still' : ''}`}>
      <span className="mx-p-node">run</span><i className="mx-p-wire"><b /></i><span className="mx-p-node">inbox</span>
    </div>
  )
}

// ---- G · outcomes ----

export function Outcome({ kind, still }: { kind: 'ok' | 'fail'; still: boolean }) {
  const n = useCycle(3400, still)
  return (
    <div key={n} className={`mx-out mx-${kind}${still ? ' mx-still' : ''}`}>
      <span className="mx-o-row">{kind === 'ok' ? 'nest build · 41 tests' : 'pipeline · lint'}</span>
      <span className="mx-o-mark">{kind === 'ok' ? <><svg viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9" /></svg><b>CLEARED</b></> : <><svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15" /></svg><b>FAULT</b></>}</span>
    </div>
  )
}

// ---- H · freshness ----

// Data that stopped updating: it fades and says since when.
export function Stale({ still }: { still: boolean }) {
  return (
    <div className={`mx-stale${still ? ' mx-still' : ''}`}>
      <span className="mx-s-body">usage · account A 62%</span>
      <span className="mx-s-tag">offline 12m</span>
    </div>
  )
}

// Each poll that lands gives a small tick: the page is alive.
export function Heartbeat({ still }: { still: boolean }) {
  const n = useCycle(3000, still)
  return <span className={`mx-hb${still ? ' mx-still' : ''}`}><i key={n} />live</span>
}
