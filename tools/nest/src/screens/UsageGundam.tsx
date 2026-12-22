import { useState, type ReactNode } from 'react'
import { offLimits } from '../data/home'
import type { CostDay, UsageData, UsageLimit, UsageSession } from '../data/usage'
import {
  bars, bySession, cachePct, cellsLabel, cut, dayLimits, dayShort, dow, floorOf, accountsInUse, limitAccounts, localDay, modelName, modelsOf, niceMax,
  PERIODS, periodLabel, resetAt, resetText, sessionsIn, sumGroups, TABS, tiles, tok, topRuns, UNITS, usd, weekOf, window5h,
  type Bar, type Period, type Tab, type Unit,
} from '../data/usageView'
import { time } from '../format'
import { Link, useKeepQuery, useQuery, usagePath } from '../router'
import { dayTicks, hourTicks, useFit } from './usageCharts'

// Usage in gundam (item_304, design-system/usage). Laptop: Accounts and Readouts on the left;
// the 5h window (readout strip, two % free charts) and Analysis on the right. Phone: the window
// and the readouts stacked, Analysis on its own page with ‹ Usage.

type Days = CostDay[]
export interface UsageGProps { data: UsageData; lim?: UsageLimit; now: Date; period: Period; setPeriod: (p: Period) => void; laptop: boolean }

const pct = (v: number) => `${Math.round(v)}%`
const burnOf = (l: UsageLimit) => (typeof l.burn_5h_pct_per_h === 'number' && l.burn_5h_pct_per_h > 0 ? l.burn_5h_pct_per_h : null)
const weekReset = (d: Date) => `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${time(d)}`
const Sep = () => <span className="sep" />
const code = (i: number) => `A-0${i + 1}`

// Empty before the 5h reset at the current burn.
function emptyAt(l: UsageLimit): Date | null {
  if (!l.empty_at || !l.reset_5h_at) return null
  const e = new Date(l.empty_at)
  const r = resetAt(l.reset_5h_at)
  return r && e < r ? e : null
}

export function UsageG({ data, lim, now, period, setPeriod, laptop }: UsageGProps) {
  const q = useQuery()
  const days = data.cost.data?.by_day ?? []
  const stale = data.cost.stale && data.cost.error ? <div className="og-empty c-f">Cost audit: {data.cost.error}</div> : null
  const ap = { data, lim, now, period, setPeriod }
  if (!laptop && (q.get('view') === 'analysis' || q.has('tab') || q.has('unit'))) {
    return (
      <div className="og og-m og-page ug ug-m">
        <Link className="og-back" href={usagePath(lim?.account)}>‹ Usage</Link>
        <div className="og-dh"><h1>Analysis</h1><span className="pc">U-03</span></div>
        <div className="ug-meta">{lim ? <>{lim.account}<Sep /></> : null}{periodLabel(period)}</div>
        {stale}
        <GAnalysis {...ap} phone />
      </div>
    )
  }
  const t = tiles(data, period, now)
  const tabs = data.limits.length > 0 && (
    <nav className={laptop ? 'og-seg ug-acc' : 'og-tabs ug-acc'} aria-label="Accounts">
      {data.limits.map((l) => (
        <Link key={l.account} href={usagePath(l.account)} className={l === lim ? 'on' : undefined} aria-current={l === lim ? 'page' : undefined}>{l.account}</Link>
      ))}
    </nav>
  )
  if (!laptop) {
    return (
      <div className="og og-m ug ug-m">
        <div className="og-head"><h1>Usage</h1><span className="pc">U-00</span><span className="og-sum"><span className="k">{periodLabel(period)}</span> {usd(t.cost)}</span></div>
        {tabs}
        {stale}
        {lim ? <WindowPlate lim={lim} now={now} days={days} phone /> : <section className="og-pn"><div className="og-empty">No account limits yet.</div></section>}
        <Readouts t={t} period={period} more={lim ? `${usagePath(lim.account)}?view=analysis` : '/usage?view=analysis'} />
      </div>
    )
  }
  const weekCost = cut(days, 'W').reduce((s, d) => s + d.cost_usd, 0)
  return (
    <div className="og ug ug-lp">
      <div className="og-head">
        <h1>Usage</h1><span className="pc">U-00</span>{tabs}
        <span className="og-sum"><span className="k">week</span> {usd(weekCost)}<Sep />{data.limits.length} account{data.limits.length === 1 ? '' : 's'}{lim?.reset_5h_at ? <><Sep /><span className="k">5h resets</span> {resetText(lim.reset_5h_at, time)}</> : null}</span>
      </div>
      {stale}
      <div className="og-col">
        <section className="og-pn ug-accts" aria-label="Accounts">
          <h2 className="og-ph">Accounts <span className="n">{data.limits.length}</span><span className="pc">U-01</span><span className="side">Free share</span></h2>
          {data.limits.map((l, i) => <AccountRow key={l.account} l={l} i={i} on={l === lim} />)}
          {!data.limits.length && <div className="og-empty">No account limits yet.</div>}
        </section>
        <Readouts t={t} period={period} all />
      </div>
      <div className="og-col">
        {lim ? <WindowPlate lim={lim} now={now} days={days} /> : <section className="og-pn"><h2 className="og-ph">5h window <span className="pc">U-02</span></h2><div className="og-empty">No account limits yet.</div></section>}
        <GAnalysis {...ap} />
      </div>
    </div>
  )
}

// A free-share meter: 20 ticks, the free ones lit.
function Ticks({ free, label }: { free: number; label: string }) {
  const on = Math.round(Math.max(0, Math.min(100, free)) / 5)
  return <span className="ug-tk" role="img" aria-label={`${label} ${pct(free)} free`}>{Array.from({ length: 20 }, (_, i) => <i key={i} className={i < on ? 'on' : undefined} />)}</span>
}

function Meters({ l }: { l: UsageLimit }) {
  return (
    <div className="ug-ms">
      <span className="k">5h</span><Ticks free={l.remaining_5h_pct} label="5h" /><span className="v">{pct(l.remaining_5h_pct)} free</span>
      <span className="k">week</span><Ticks free={l.remaining_week_pct} label="week" /><span className="v">{pct(l.remaining_week_pct)} free</span>
    </div>
  )
}

function Forecast({ l }: { l: UsageLimit }) {
  if (offLimits(l)) return <div className="ug-fc dim"><span className="og-tag" data-tone="x">OFF LIMITS</span>For watching only</div>
  const e = emptyAt(l)
  if (e) return <div className="ug-fc"><span className="og-tag" data-tone="n">LOW</span>Empty at {time(e)}, resets {resetText(l.reset_5h_at, time)}</div>
  return <div className="ug-fc dim">{burnOf(l) ? 'Lasts past the reset' : 'Idle'}</div>
}

function AccountRow({ l, i, on }: { l: UsageLimit; i: number; on: boolean }) {
  const b = burnOf(l)
  return (
    <Link href={usagePath(l.account)} className={`ug-ar${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
      <span className="ug-ah"><span className="og-tag" data-tone="x">{code(i)}</span><b>{l.account}</b><span className="ug-burn">{b ? `${b}%/h burn` : 'idle'}</span></span>
      <Meters l={l} />
      <Forecast l={l} />
    </Link>
  )
}

function Readouts({ t, period, all, more }: { t: ReturnType<typeof tiles>; period: Period; all?: boolean; more?: string }) {
  const rows: Array<[string, string, string, boolean?]> = [
    [periodLabel(period), usd(t.cost), `${t.turns.toLocaleString('en-GB')} turns`, true],
    ['cache hit', t.cache === null ? '–' : `${t.cache}%`, 'of context read'],
    ['cache saved', usd(t.saved), `${t.savedFrom} session${t.savedFrom === 1 ? '' : 's'}`],
    ['week forecast', usd(t.forecast), `by Sunday, ${usd(t.weekSoFar)} so far`],
    ['hub start ctx', t.startCtx === null ? '–' : tok(t.startCtx), `median, ${t.startSessions} sessions`],
  ]
  return (
    <section className="og-pn ug-rd" aria-label="Readouts">
      <h2 className="og-ph">Readouts <span className="pc">U-04</span>{more ? <Link className="side" href={more}>Analysis ›</Link> : <span className="side">{periodLabel(period)}</span>}</h2>
      <dl>
        {(all ? rows : rows.slice(0, 4)).map(([k, v, s, a]) => (
          <div key={k}><dt>{k}<span>{s}</span></dt><dd className={a ? 'acc' : undefined}>{v}</dd></div>
        ))}
      </dl>
    </section>
  )
}

function WindowPlate({ lim, now, days, phone }: { lim: UsageLimit; now: Date; days: Days; phone?: boolean }) {
  const burn = burnOf(lim)
  const e = emptyAt(lim)
  const cells: Array<[string, string, boolean?]> = [
    ['5h free', pct(lim.remaining_5h_pct), true], ['burn', burn ? `${burn}%/h` : 'idle'], ['empty at', e ? time(e) : '–'],
  ]
  if (!phone) {
    cells.push(['resets', lim.reset_5h_at ? resetText(lim.reset_5h_at, time) : '–'], ['week free', pct(lim.remaining_week_pct), true],
      ['week resets', lim.reset_week_at ? resetText(lim.reset_week_at, weekReset) : '–'])
  }
  return (
    <section className="og-pn ug-win" aria-label="5h window">
      <h2 className="og-ph">5h window {!phone && <span className="n">{lim.account}</span>}<span className="pc">U-02</span><span className="side">{phone ? `now ${time(now)}` : `Paris time, now ${time(now)}`}</span></h2>
      <dl className="ug-strip">{cells.map(([k, v, a]) => <div key={k}><dt>{k}</dt><dd className={a ? 'acc' : undefined}>{v}</dd></div>)}</dl>
      {phone && <Meters l={lim} />}
      {offLimits(lim) && <Forecast l={lim} />}
      <div className="ug-charts">
        <FiveHour lim={lim} now={now} phone={phone} />
        {!phone && <WeekFree lim={lim} now={now} days={days} />}
      </div>
    </section>
  )
}

function FiveHour({ lim, now, phone }: { lim: UsageLimit; now: Date; phone?: boolean }) {
  const win = window5h(lim, now)
  if (!win) return <div className="og-empty">No 5h window yet.</div>
  const free = lim.remaining_5h_pct
  const burn = burnOf(lim)
  const ahead: Array<[Date, number]> = [[now, free]]
  if (burn !== null) {
    const zero = new Date(now.getTime() + (free / burn) * 3600e3)
    if (zero < win.to) ahead.push([zero, 0], [win.to, 0])
    else ahead.push([win.to, Math.max(0, free - (burn * (win.to.getTime() - now.getTime())) / 3600e3)])
  }
  const e = emptyAt(lim)
  const atReset = ahead[ahead.length - 1][1]
  const note = phone ? `resets ${time(win.to)}` : e ? `empty ${Math.round((win.to.getTime() - e.getTime()) / 60e3)} min before reset` : burn !== null ? `${pct(atReset)} left at reset` : 'idle'
  const ticks = hourTicks(win.from, win.to).map(([d, s]) => [d, phone ? `${s.slice(0, 2)}h` : s] as [Date, string])
  return (
    <FreeChart title="5h, % free" note={note} w={phone ? 330 : 520} h={phone ? 190 : 230} from={win.from} to={win.to} now={now}
      points={[[win.from, 100], [now, free]]} ahead={ahead} empty={e} floor={floorOf(lim)} ticks={ticks} fit={phone} label={`${lim.account} 5h`} />
  )
}

function WeekFree({ lim, now, days }: { lim: UsageLimit; now: Date; days: Days }) {
  const wk = weekOf(lim, days, now)
  if (!wk) return <div className="og-empty">No week window yet.</div>
  const ahead: Array<[Date, number]> = wk.proj === null ? [] : [[now, 100 - wk.used], [wk.to, 100 - wk.proj]]
  return (
    <FreeChart title="Week, % free" note={wk.proj === null ? '' : `${100 - wk.proj}% left at reset`} w={520} h={230} from={wk.from} to={wk.to} now={now}
      points={wk.points.map(([d, u]) => [d, 100 - u])} ahead={ahead} empty={null} floor={floorOf(lim)} ticks={dayTicks(wk.from, wk.to)} label={`${lim.account} week`} />
  )
}

// % free over a window: the line to now, a dashed projection, the now line with a triangle,
// the square marker, the empty marker and the red floor.
function FreeChart({ title, note, w: w0, h, from, to, now, points, ahead, empty, floor, ticks, fit, label }: {
  title: string; note: string; w: number; h: number; from: Date; to: Date; now: Date; points: Array<[Date, number]>; ahead: Array<[Date, number]>
  empty: Date | null; floor: number; ticks: Array<[Date, string]>; fit?: boolean; label: string
}) {
  const [ref, w] = useFit(w0, fit)
  const L = 38, R = 14, T = 16, B = 26, iw = w - L - R, ih = h - T - B
  const span = to.getTime() - from.getTime()
  const X = (d: Date) => L + Math.min(1, Math.max(0, (d.getTime() - from.getTime()) / span)) * iw
  const Y = (p: number) => T + ih * (1 - Math.max(0, Math.min(100, p)) / 100)
  const line = (pts: Array<[Date, number]>) => pts.map(([d, p], i) => `${i ? 'L' : 'M'}${X(d).toFixed(1)},${Y(p).toFixed(1)}`).join('')
  const nx = X(now)
  const free = points[points.length - 1][1]
  const right = nx - L > iw * 0.7
  return (
    <figure className="ug-fig">
      <figcaption><b>{title}</b>{note && <span>{note}</span>}</figcaption>
      <svg ref={ref} className="ug-ch" viewBox={`0 0 ${w} ${h}`} height={fit ? h : undefined} role="img" aria-label={`${label}: ${pct(free)} free now${note ? `, ${note}` : ''}`}>
        {[0, 50, 100].map((p) => <g key={p}><line x1={L} x2={w - R} y1={Y(p)} y2={Y(p)} className="gr" /><text x={L - 6} y={Y(p) + 4} textAnchor="end">{p}</text></g>)}
        <line x1={L} x2={w - R} y1={Y(0)} y2={Y(0)} className="ax" />
        {ticks.map(([d, s], i) => <text key={i} x={X(d)} y={h - 6} textAnchor={i === ticks.length - 1 ? 'end' : i ? 'middle' : 'start'}>{s}</text>)}
        <line x1={L} x2={w - R} y1={Y(floor)} y2={Y(floor)} className="fl" />
        <text x={L + 8} y={Y(floor) - 6} className="fl-t">floor {floor}%</text>
        <path d={line(points)} className="ln" />
        {ahead.length > 1 && <path d={line(ahead)} className="pj" />}
        <line x1={nx} x2={nx} y1={T - 4} y2={Y(0)} className="nw" />
        <path d={`M${nx - 5},${T - 10}L${nx + 5},${T - 10}L${nx},${T - 3}Z`} className="nw-t" />
        <rect x={nx - 4} y={Y(free) - 4} width="8" height="8" className="mk" />
        <text x={right ? nx - 10 : nx + 10} y={Y(free) - 10} textAnchor={right ? 'end' : 'start'} className="vl">{pct(free)} free</text>
        {empty && (
          <>
            <rect x={X(empty) - 5} y={Y(0) - 5} width="10" height="10" className="em" />
            <text x={X(empty) - 10} y={Y(0) - 26} textAnchor="end" className="vl">empty {time(empty)}</text>
          </>
        )}
      </svg>
    </figure>
  )
}

// ── Analysis ──

function GSeg<T extends string>({ label, items, on, set, cls = 'og-seg' }: { label: string; items: Array<[T, string]>; on: T; set: (v: T) => void; cls?: string }) {
  return (
    <nav className={cls} aria-label={label}>
      {items.map(([k, t]) => <button key={k} type="button" className={k === on ? 'on' : undefined} aria-pressed={k === on} onClick={() => set(k)}>{t}</button>)}
    </nav>
  )
}

const UNIT_NAME: Record<Unit, string> = { usd: '$', tok: 'Tokens', lim: 'Limits' }

function GAnalysis({ data, lim, now, period, setPeriod, phone }: { data: UsageData; lim?: UsageLimit; now: Date; period: Period; setPeriod: (p: Period) => void; phone?: boolean }) {
  const q = useQuery()
  const [tab, setTab] = useState<Tab>(TABS.find(([k]) => k === q.get('tab'))?.[0] ?? 'day')
  const [unit, setUnit] = useState<Unit>(UNITS.find(([k]) => k === q.get('unit'))?.[0] ?? 'usd')
  useKeepQuery({ tab: tab === 'day' ? null : tab, unit: unit === 'usd' ? null : unit })
  const all = data.cost.data?.by_day ?? []
  const days = cut(all, period)
  const sess = sessionsIn(data.sessions, days)
  const tabs = TABS.map(([k, t, s]) => [k, phone ? s : t] as [Tab, string])
  const segs = (
    <span className="ug-ctl">
      {tab === 'day' && <GSeg label="Unit" items={UNITS.map(([k]) => [k, UNIT_NAME[k]] as [Unit, string])} on={unit} set={setUnit} />}
      <GSeg label="Period" items={PERIODS.map(([k]) => [k, k] as [Period, string])} on={period} set={setPeriod} />
    </span>
  )
  let body: ReactNode
  let side: ReactNode = null
  if (!days.length && tab !== 'session' && tab !== 'runs') body = <div className="og-empty">No cost audit yet.</div>
  else if (tab === 'day') {
    const proj = sumGroups(days, (x) => x.by_project).map(([k, g]) => [k, g.cost_usd] as [string, number])
    body = <PerDay days={days} lim={lim} limits={data.limits} unit={unit} now={now} phone={phone} />
    side = <Rank title="By project" sub={periodLabel(period)} rows={proj} fmt={usd} />
  } else if (tab === 'project') body = <Split rows={sumGroups(days, (d) => d.by_project)} period={period} what="project" />
  else if (tab === 'model') body = <Split rows={sumGroups(days, (d) => d.by_model)} period={period} what="model" name={modelName} />
  else if (tab === 'kind') body = <Split rows={sumGroups(days, (d) => d.by_kind)} period={period} what="kind" />
  else if (tab === 'session') body = <Sessions rows={bySession(sess)} period={period} phone={phone} />
  else body = <Sessions rows={topRuns(sess)} period={period} phone={phone} runs />
  if (phone) {
    return (
      <section className="ug-an" aria-label="Analysis">
        <GSeg label="Analysis" items={tabs} on={tab} set={setTab} cls="og-tabs ug-chips" />
        {segs}
        <section className="og-pn" aria-label={TABS.find(([k]) => k === tab)![1]}>{body}</section>
        {side && <section className="og-pn" aria-label="By project">{side}</section>}
      </section>
    )
  }
  return (
    <section className="og-pn ug-an" aria-label="Analysis">
      <h2 className="og-ph">Analysis <span className="pc">U-03</span>{lim && <span className="side">{lim.account}</span>}</h2>
      <div className="ug-top"><GSeg label="Analysis" items={tabs} on={tab} set={setTab} cls="og-seg ug-tabs" />{segs}</div>
      {side ? <div className="ug-split"><div className="ug-main">{body}</div><div className="ug-side">{side}</div></div> : body}
    </section>
  )
}

// Stack k takes series colour k (--s1..--s6, then --s-other), drawn as lit cells:
// a dim tint with a 1 px outline in the tone (req_085 round E).
const sc = (k: number) => (k < 6 ? `var(--s${k + 1})` : 'var(--s-other)')

function Swatch({ k }: { k: number }) {
  return <i className="ug-sw" style={{ ['--sc' as string]: sc(k) }} />
}

// The value of one cell: the smallest 1-2-5 step that keeps a cell at least 12 px tall.
function cellOf(mx: number, ih: number): number {
  const min = (12 * mx) / Math.max(1, ih)
  const e = 10 ** Math.floor(Math.log10(min || 1))
  return [1, 2, 5, 10].map((m) => m * e).find((c) => c >= min) ?? 10 * e
}

function PerDay({ days, lim, limits, unit, now, phone }: { days: Days; lim?: UsageLimit; limits: UsageLimit[]; unit: Unit; now: Date; phone?: boolean }) {
  const [pickDate, setPick] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const every = limitAccounts(days, limits)
  const inUse = accountsInUse(days, every)
  const accounts = showAll || !inUse.length ? every : inUse
  const b = bars(days, unit, accounts)
  const found = days.findIndex((d) => d.date === pickDate)
  const pick = found >= 0 ? found : days.length - 1
  const d = days[pick]
  const names = unit === 'usd' ? modelsOf(days).map(modelName) : unit === 'tok' ? ['cache read', 'cache write', 'input + output'] : accounts
  const cells = lim ? days.map((x) => { const l = dayLimits(x, lim.account); return l === null ? null : l?.windows_5h }) : undefined
  const fmt = unit === 'usd' ? usd : unit === 'tok' ? tok : pct
  return (
    <>
      <div className="ug-leg">
        {names.map((n, k) => <span key={n}><Swatch k={k} />{n}</span>)}
        {cells && <><span><i className="ug-bl full" />{phone ? 'full 5h' : 'full 5h window'}</span><span><i className="ug-bl" />{phone ? 'partial' : 'partial window'}</span></>}
        {unit === 'lim' && <span className="dim">100% = one account-week</span>}
        {unit === 'lim' && every.length > inUse.length && inUse.length > 0 && (
          <button type="button" className={showAll ? 'on' : undefined} aria-pressed={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? 'in use only' : `show all ${every.length}`}
          </button>
        )}
      </div>
      <GBars w={phone ? 330 : 700} h={phone ? 240 : 300} bars={b} fmt={fmt} pick={pick} onPick={(k) => setPick(days[k]?.date ?? null)} today={localDay(now)} cells={cells} fit={phone} />
      {d && <DayFoot d={d} account={lim?.account} />}
    </>
  )
}

function DayFoot({ d, account }: { d: CostDay; account?: string }) {
  const parts: Array<[string, string]> = [['tokens', tok(d.tokens)]]
  const c = cachePct(d)
  if (c !== null) parts.push(['cache', `${c}%`])
  const l = dayLimits(d, account)
  if (l === null) parts.push(['limits', 'no data'])
  else if (l) parts.push(['week', `-${Math.round(l.week_used_pct)}%`], ['5h', cellsLabel(l.windows_5h)])
  return (
    <div className="ug-foot" aria-live="polite">
      <span><span className="k">{dayShort(d.date)}</span> {usd(d.cost_usd)}</span>
      {parts.map(([k, v]) => <span key={k}><span className="k">{k}</span> {v}</span>)}
    </div>
  )
}

// Per day bars: stacks as lit cells in the series colours, a tick ruler on the value axis,
// value labels, today in the accent with reticle corners, the 5h windows as square blips.
function GBars({ w: w0, h, bars: bs, fmt, pick, onPick, today, cells, fit }: {
  w: number; h: number; bars: Bar[]; fmt: (v: number) => string; pick: number; onPick: (i: number) => void; today: string
  cells?: Array<number[] | null | undefined>; fit?: boolean
}) {
  const [ref, w] = useFit(w0, fit)
  const C = cells ? 18 : 0
  const L = 48, R = 10, T = 24, B = 24 + C, iw = w - L - R, ih = h - T - B
  const mx = niceMax(1.12 * Math.max(0, ...bs.map((b) => b.total)))
  const bw = iw / Math.max(1, bs.length)
  const Y = (v: number) => T + ih * (1 - v / mx)
  const cell = cellOf(mx, ih)
  const top = bs.reduce((m, b, i) => (b.total > (bs[m]?.total ?? -1) ? i : m), 0)
  const few = bs.length <= 10 && bw >= 36
  const step = bs.length > 14 ? Math.ceil(bs.length / 10) : 1
  return (
    <svg ref={ref} className="ug-ch ug-bars" viewBox={`0 0 ${w} ${h}`} height={fit ? h : undefined} role="img" aria-label={`per day, ${bs.length} days`}>
      {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={w - R} y1={Y(mx * f)} y2={Y(mx * f)} className="gr" /><text x={L - 10} y={Y(mx * f) + 4} textAnchor="end">{fmt(mx * f)}</text></g>)}
      <line x1={L} x2={L} y1={Y(mx)} y2={Y(0)} className="ax" />
      {[0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map((f) => <line key={f} x1={f % 0.5 === 0 ? L - 6 : L - 3} x2={L} y1={Y(mx * f)} y2={Y(mx * f)} className="tk" />)}
      <line x1={L} x2={w - R} y1={Y(0)} y2={Y(0)} className="ax" />
      {bs.map((b, i) => {
        const bwi = Math.min(48, bw * 0.55)
        const x = L + i * bw + (bw - bwi) / 2
        const isToday = b.date === today
        // Cells are rounded on the running total, so the stack top matches the bar value.
        let acc = 0
        let n = 0
        const parts = b.stacks.flatMap((s, k) => {
          acc += s.value
          const c = Math.max(0, Math.round(acc / cell) - n)
          const out = Array.from({ length: c }, (_, j) => (
            <rect key={`${s.key}-${j}`} x={x + 0.5} y={Y((n + j + 1) * cell) + 1.5} width={bwi - 1} height={Math.max(1, Y(0) - Y(cell) - 2)} className="st" style={{ ['--sc' as string]: sc(k) }} />
          ))
          n += c
          return out
        })
        const yt = n > 0 ? Math.min(Y(b.total), Y(n * cell)) : Y(b.total)
        const r = 8, g = 5
        return (
          <g key={b.date} className={`ug-bar${isToday ? ' today' : ''}${i === pick ? ' pk' : ''}`} onMouseEnter={() => onPick(i)} onClick={() => onPick(i)}>
            <rect x={L + i * bw} y={T - 20} width={bw} height={ih + 40 + C} className="hit" />
            {parts}
            {b.none && <text x={x + bwi / 2} y={Y(0) - 6} textAnchor="middle" className="nd">no data</text>}
            {(few || i === top || i === pick || isToday) && b.total > 0 && <text x={x + bwi / 2} y={yt - (isToday ? 24 : 6)} textAnchor="middle" className="vl">{fmt(b.total)}</text>}
            {isToday && b.total > 0 && (
              <path className="ret" d={[
                `M${x - g},${yt - 18 + r}V${yt - 18}H${x - g + r}`, `M${x + bwi + g - r},${yt - 18}H${x + bwi + g}V${yt - 18 + r}`,
                `M${x - g},${Y(0) + 2 - r}V${Y(0) + 2}H${x - g + r}`, `M${x + bwi + g - r},${Y(0) + 2}H${x + bwi + g}V${Y(0) + 2 - r}`,
              ].join('')} />
            )}
            {(i % step === 0 || i === bs.length - 1) && <text x={x + bwi / 2} y={T + ih + 16} textAnchor="middle" className="dl">{bs.length > 10 ? b.date.slice(8, 10) : dow(b.date)}</text>}
            {cells && <Blips cx={x + bwi / 2} y={T + ih + 26} w={bw - 4} cells={cells[i]} />}
          </g>
        )
      })}
    </svg>
  )
}

// One day's 5h windows as square blips: filled when the window ran out, empty when partial.
function Blips({ cx, y, w, cells }: { cx: number; y: number; w: number; cells?: number[] | null }) {
  if (cells === null) return <text x={cx} y={y + 8} textAnchor="middle" className="nd">–</text>
  if (!cells?.length) return null
  const s = 7, gap = 3
  const n = Math.min(cells.length, Math.max(1, Math.floor((w + gap) / (s + gap))))
  const x0 = cx - (n * s + (n - 1) * gap) / 2
  return (
    <g aria-label={cellsLabel(cells)}>
      {cells.slice(0, n).map((c, i) => <rect key={i} x={x0 + i * (s + gap) + 0.5} y={y + 0.5} width={s - 1} height={s - 1} className={c >= 100 ? 'bl full' : 'bl'} />)}
    </g>
  )
}

function Rank({ title, sub, rows, fmt, name = (k) => k }: { title: string; sub: string; rows: Array<[string, number]>; fmt: (v: number) => string; name?: (k: string) => string }) {
  const mx = Math.max(0, ...rows.map((r) => r[1])) || 1
  return (
    <div className="ug-rank">
      <h3 className="og-h3">{title}<span className="pc">{sub}</span></h3>
      {rows.length ? rows.map(([k, v]) => (
        <div key={k} className="ug-rr">
          <span className="k" title={k}>{name(k)}</span><span className="v">{fmt(v)}</span>
          <span className="tr"><i style={{ width: `${(v / mx) * 100}%` }} /></span>
        </div>
      )) : <div className="og-empty">Nothing in {sub}.</div>}
    </div>
  )
}

function Split({ rows, period, what, name = (k) => k }: { rows: Array<[string, { cost_usd: number; tokens: number; turns: number }]>; period: Period; what: string; name?: (k: string) => string }) {
  if (!rows.length) return <div className="og-empty">No {what} data in {periodLabel(period)}.</div>
  const total = rows.reduce((s, [, g]) => s + g.cost_usd, 0) || 1
  return (
    <>
      <div className="ug-two">
        <Rank title={`$ per ${what}`} sub={periodLabel(period)} rows={rows.map(([k, g]) => [k, g.cost_usd])} fmt={usd} name={name} />
        <Rank title={`Tokens per ${what}`} sub={periodLabel(period)} rows={rows.map(([k, g]) => [k, g.tokens])} fmt={tok} name={name} />
      </div>
      <div className="ug-foot">{rows.map(([k, g]) => <span key={k}><span className="k">{name(k)}</span> {Math.round((100 * g.cost_usd) / total)}%, {g.turns.toLocaleString('en-GB')} turns</span>)}</div>
    </>
  )
}

const models = (s: UsageSession) => (s.models ?? []).map(modelName).filter((m, i, a) => a.indexOf(m) === i).join(' + ') || '–'
const when = (s: UsageSession) => (s.start ? dayShort(localDay(new Date(s.start))) : '–')

function Sessions({ rows, period, phone, runs }: { rows: UsageSession[]; period: Period; phone?: boolean; runs?: boolean }) {
  if (!rows.length) return <div className="og-empty">No sessions in {periodLabel(period)}.</div>
  const mx = Math.max(0, ...rows.map((s) => s.tokens ?? 0)) || 1
  const sumTok = rows.reduce((s, x) => s + (x.tokens ?? 0), 0)
  const sumCost = rows.reduce((s, x) => s + (x.cost_usd ?? 0), 0)
  const foot = (
    <div className="ug-foot">
      <span>{rows.length} {runs ? 'runs' : `session${rows.length === 1 ? '' : 's'}`}</span><span><span className="k">tokens</span> {tok(sumTok)}</span><span><span className="k">cost</span> {usd(sumCost)}</span>
      <span className="r">{runs ? 'Sorted by cost' : 'Sorted by day'}</span>
    </div>
  )
  if (phone) {
    return (
      <>
        <div className="ug-sl" role="list" aria-label={runs ? 'Top runs' : 'Sessions'}>
          {rows.map((s) => (
            <div key={s.id} role="listitem" className={`ug-sr${s.active ? ' on' : ''}`}>
              <span className="og-rt"><b>{s.title ?? s.id}</b><span>{s.project ?? '–'}<Sep />{runs ? s.kind ?? '–' : models(s)}<Sep />{tok(s.tokens ?? 0)}<Sep />{when(s)}</span></span>
              <span className="v">{usd(s.cost_usd ?? 0)}</span>
            </div>
          ))}
        </div>
        {foot}
      </>
    )
  }
  const cols = runs ? ['run', 'project', 'kind', 'account', 'tokens', 'cost'] : ['session', 'project', 'model', 'day', 'tokens', 'cost']
  return (
    <>
      <div className="ug-tw">
        <table className="ug-tbl" aria-label={runs ? 'Top runs' : 'Sessions'}>
          <thead><tr>{cols.map((c) => <th key={c} className={c === 'cost' ? 'rt' : undefined}>{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className={s.active ? 'on' : undefined}>
                <td className="ti" title={s.title}>{s.title ?? s.id}</td>
                <td>{s.project ?? '–'}</td>
                <td>{runs ? s.kind ?? '–' : models(s)}</td>
                <td>{runs ? s.account : when(s)}</td>
                <td className="tk"><span className="tr"><i style={{ width: `${((s.tokens ?? 0) / mx) * 100}%` }} /></span><span className="num">{tok(s.tokens ?? 0)}</span></td>
                <td className="rt num">{usd(s.cost_usd ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {foot}
    </>
  )
}
