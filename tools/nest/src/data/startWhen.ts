// What the Start card says about a choice (item_443): its expected start in words, and where it
// lands among the live and planned work, one row per account.
import { sameDay, time, weekday } from '../format'
import type { StartPreview } from './live'
import { isLive, type Ops } from './ops'

const HOUR = 3600_000
const soon = (iso: string, now: Date) => Date.parse(iso) <= now.getTime() + 60_000

// "18:30", or "Tue 09:00" on another day.
const clockOf = (iso: string, now: Date) => (sameDay(new Date(iso), now) ? time(iso) : `${weekday(new Date(iso))} ${time(iso)}`)

export function startText(p: StartPreview, now: Date, asap = false): string {
  // The no-break space keeps the dot with the name when the line wraps.
  const who = p.account ? ` ·\u00a0${p.account}` : ''
  if (!p.expected_start) return `time unknown${who}`
  if (soon(p.expected_start, now)) return `now${who}`
  const at = clockOf(p.expected_start, now)
  return asap ? `not before ${at}${who}` : `${at}${who}`
}

// The reason core gives, unless it only repeats the time.
export function whyText(p: StartPreview | undefined): string {
  const r = p?.reason ?? ''
  return r === 'now' || r === 'started now' || /^\d\d:\d\d$/.test(r) ? '' : r
}

export interface Bar { key: string; title: string; kind: 'live' | 'plan' | 'this'; from: number; to: number }
export interface Landing { rows: { account: string; bars: Bar[] }[]; ticks: { at: number; label: string }[]; now: number; more: number }

const MAX_ROWS = 6
// Planned work has no known length: every planned bar gets this share of the axis.
const NOMINAL = 0.16

// Positions are shares of the axis (0 to 1). No expected start: no "this" bar.
export function landing(ops: Pick<Ops, 'lanes' | 'queue'>, p: StartPreview | undefined, now: Date): Landing {
  const n = now.getTime()
  const at = p?.expected_start ? Math.max(Date.parse(p.expected_start), n) : null
  const t0 = n - HOUR
  const t1 = Math.max(n + 6 * HOUR, at === null ? 0 : t0 + (at - t0) / (1 - NOMINAL - 0.04))
  const x = (t: number) => (t - t0) / (t1 - t0)
  const placed: { account: string; bar: Bar }[] = []
  if (at !== null) placed.push({ account: p?.account || 'any', bar: { key: 'this', title: 'this', kind: 'this', from: x(at), to: x(at) + NOMINAL } })
  for (const l of ops.lanes) {
    if ((l.kind !== 'run' && l.kind !== 'mission') || !isLive(l) || !l.spans.length) continue
    placed.push({ account: l.account, bar: { key: l.id, title: l.title, kind: 'live', from: Math.max(0, x(Date.parse(l.spans[0].start))), to: x(n) } })
  }
  const planned = ops.queue.flatMap((q) => (q.expected_start && !q.failed ? [{ q, from: x(Math.max(Date.parse(q.expected_start), n)) }] : []))
  for (const { q, from } of planned.sort((a, b) => a.from - b.from)) {
    if (from < 1) placed.push({ account: q.account || 'any', bar: { key: q.id, title: q.title, kind: 'plan', from, to: Math.min(1, from + NOMINAL) } })
  }
  // Bars that would overlap take another row of the same account.
  const rows: Landing['rows'] = []
  for (const { account, bar } of placed) {
    const free = rows.find((r) => r.account === account && r.bars.every((b) => bar.from >= b.to || bar.to <= b.from))
    if (free) free.bars.push(bar)
    else rows.push({ account, bars: [bar] })
  }
  const order = [...new Set(rows.map((r) => r.account))]
  rows.sort((a, b) => order.indexOf(a.account) - order.indexOf(b.account))
  const step = [1, 2, 3, 4, 6, 12, 24].find((h) => (t1 - t0) / (h * HOUR) <= 5) ?? 24
  const ticks: Landing['ticks'] = []
  const d = new Date(t0)
  d.setMinutes(0, 0, 0)
  while (d.getTime() < t0 || d.getHours() % step) d.setHours(d.getHours() + 1)
  for (; d.getTime() <= t1; d.setHours(d.getHours() + step)) ticks.push({ at: x(d.getTime()), label: time(d) })
  return { rows: rows.slice(0, MAX_ROWS), ticks, now: x(n), more: Math.max(0, rows.length - MAX_ROWS) }
}
