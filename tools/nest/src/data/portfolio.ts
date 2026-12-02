import type { Agent } from './live'
import { shortRef } from './ready'
import type { SectionBody } from './types'

// Projects page (item_329): the core `portfolio` section (crow-portfolio) as cards grouped
// by health, worst first, with one project's road, gantt and start list beside them.

export type Health = 'late' | 'at risk' | 'on time' | 'no date' | 'idle'
export const HEALTHS: Health[] = ['late', 'at risk', 'on time', 'no date', 'idle']

// Tag, colour class and group label, as board B3.
export const HEALTH: Record<Health, { tag: string; c: string; group: string }> = {
  late: { tag: 'LATE', c: 'c-f', group: 'late' },
  'at risk': { tag: 'RISK', c: 'c-n', group: 'at risk' },
  'on time': { tag: 'TRACK', c: 'c-d', group: 'on time' },
  'no date': { tag: 'OPEN', c: 'c-q', group: 'open, no target' },
  idle: { tag: 'IDLE', c: 'c-s', group: 'idle' },
}

export interface Mile { title: string; exit?: string; done: boolean; date?: string }
export interface Road { done: number; total: number; current?: string; exit?: string; start?: string; target?: string; miles: Mile[]; doc?: string }
export interface Milestone { name: string; done: number; of: number; target?: string; exit?: string; lane?: string }
export interface LaneReq { ref: string; title: string; items: number }
export interface ReadyRef { ref: string; title: string; request?: string; path?: string; progress?: string }
export interface InFlight { branch?: string; ticket?: string; summary?: string; mr?: { ref: string; url: string } | null; session?: { conversation_id?: string; account?: string } | null; active_at?: string }

export interface Card {
  name: string
  short?: string
  scope?: string
  nest_scope?: string
  kind?: string
  release?: { label?: string; date?: string; roadmap?: string }
  road?: Road | null
  work?: Record<string, number>
  in_flight?: InFlight[]
  health: { value: Health; reason?: string; pinned_until?: string }
  milestone?: Milestone | null
  lanes?: { now?: LaneReq[]; next?: LaneReq[]; later?: LaneReq[] }
  ready?: ReadyRef[]
  mrs?: { open: number; mine: number; review: number; failed: number }
  blocked?: number
  last_activity?: string
}

const DAY = 24 * 3600 * 1000
const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? new Date(`${s.slice(0, 10)}T00:00:00`) : null)
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const shortDate = (s?: string) => { const d = day(s); return d ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : '' }

export function portfolioOf(b: SectionBody | undefined): Card[] {
  const d = b?.data as { projects?: unknown } | undefined
  if (!Array.isArray(d?.projects)) return []
  return (d.projects as Card[])
    .filter((c) => c && typeof c.name === 'string')
    .map((c) => ({ ...c, health: { ...c.health, value: HEALTHS.includes(c.health?.value) ? c.health.value : 'no date' } }))
}

export function groups(cards: Card[]): { health: Health; cards: Card[] }[] {
  return HEALTHS.map((h) => ({ health: h, cards: cards.filter((c) => c.health.value === h) })).filter((g) => g.cards.length)
}

// "1 late, 11 open, 3 idle" from the scoped cards (the core strip counts every scope).
export function strip(cards: Card[]): string {
  const word: Record<Health, string> = { late: 'late', 'at risk': 'at risk', 'on time': 'on time', 'no date': 'open', idle: 'idle' }
  return groups(cards).map((g) => `${g.cards.length} ${word[g.health]}`).join(', ')
}

// "1 - Projects and roadmap (Now)" -> "Projects and roadmap"
export const mileName = (s?: string) => (s ?? '').replace(/^\s*\d+\s*-\s*/, '').replace(/\s*\((Now|Next|Later)\)\s*$/i, '').trim()

export function readyCount(c: Card) { return c.ready?.length ?? 0 }

export function subline(c: Card): string {
  const m = c.milestone
  if (m && m.of > 0) return `${mileName(m.name)}, ${m.done} of ${m.of}`
  if (m?.target) return `target ${shortDate(m.target)}`
  const fl = c.in_flight?.length ?? 0, rd = readyCount(c)
  if (!fl && !rd) return 'no backlog'
  return `${fl} in flight, ${rd} ready`
}

// Work counts per day over the last `days`, oldest first.
export function spark(work: Record<string, number> | undefined, now: Date, days = 30): number[] {
  const end = day(iso(now))!.getTime()
  return Array.from({ length: days }, (_, i) => work?.[iso(new Date(end - (days - 1 - i) * DAY))] ?? 0)
}

// SVG polyline points for a sparkline of w x h.
export function sparkPoints(v: number[], w = 80, h = 20): string {
  const max = Math.max(1, ...v)
  const step = v.length > 1 ? w / (v.length - 1) : 0
  return v.map((n, i) => `${(i * step).toFixed(1)},${(h - 1 - (n / max) * (h - 2)).toFixed(1)}`).join(' ')
}

export function targetOf(c: Card): string {
  return c.milestone?.target || c.release?.date || c.road?.target || ''
}

export interface Hero { name: string; em: string; tail: string; why: string }
const LONG = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthYear = (s: string) => { const d = day(s); return d ? `${LONG[d.getMonth()]} ${d.getFullYear()}` : '' }

export function hero(c: Card, now: Date): Hero {
  const m = c.milestone, target = targetOf(c), start = c.road?.start
  let em = '', tail = ''
  if (m && m.of > 0) em = `${Math.round((m.done / m.of) * 100)}% done`
  else if (target && day(target)!.getTime() < day(iso(now))!.getTime()) em = `target passed ${shortDate(target)}`
  else if (target) em = `target ${shortDate(target)}`
  else em = `${c.in_flight?.length ?? 0} in flight`
  const s = day(start), t = day(target)
  if (m && m.of > 0 && s && t && t > s) {
    const pct = Math.round(Math.min(1, Math.max(0, (day(iso(now))!.getTime() - s.getTime()) / (t.getTime() - s.getTime()))) * 100)
    tail = `with ${pct}% of the time used`
  }
  const pin = c.health.pinned_until ? `pinned until ${shortDate(c.health.pinned_until)}` : ''
  const lead = target ? `Target ${monthYear(target)}.` : 'No target date.'
  const why = [c.health.reason, pin].filter(Boolean).join(', ')
  return { name: mileName(m?.name) || c.name, em, tail, why: why ? `${lead} ${why[0].toUpperCase()}${why.slice(1)}.` : lead }
}

// Gantt rows, honest with sparse dates: a bar only where dates exist.
export interface GanttRow { title: string; state: 'done' | 'current' | 'next'; done?: number; of?: number; x0?: number; x1?: number; x2?: number; label: string }
export interface Gantt { from: string; to: string; now: number; target?: number; targetLabel?: string; rows: GanttRow[]; ticks: { x: number; label: string }[] }

export function ganttOf(c: Card, now: Date): Gantt {
  const today = day(iso(now))!.getTime()
  const target = day(targetOf(c))?.getTime()
  const start = day(c.road?.start)?.getTime()
  const from = Math.min(start ?? today, today - 60 * DAY)
  const dated = [target, day(c.road?.target)?.getTime(), ...(c.road?.miles ?? []).map((mi) => day(mi.date)?.getTime())]
  const to = Math.max(today + 120 * DAY, ...dated.map((t) => (t ? t + 15 * DAY : 0)))
  const x = (t: number) => (t - from) / (to - from)
  const miles: Mile[] = c.road?.miles?.length
    ? c.road.miles
    : c.milestone ? [{ title: c.milestone.name, done: false, date: c.milestone.target }] : []
  const curTitle = c.road?.current ?? c.milestone?.name
  let seenCurrent = false
  let prev = start ?? from
  const rows = miles.map((mi): GanttRow => {
    const title = mileName(mi.title) || mi.title
    if (mi.done) {
      const d = day(mi.date)?.getTime()
      if (!d) return { title, state: 'done', label: 'done' }
      const x0 = x(Math.min(prev, d))
      prev = d
      return { title, state: 'done', x0, x2: x(d), label: `done ${shortDate(mi.date)}` }
    }
    if (!seenCurrent && (mi.title === curTitle || !curTitle)) {
      seenCurrent = true
      const m = c.milestone
      const end = day(mi.date)?.getTime() ?? target
      return {
        title, state: 'current', done: m?.done, of: m?.of,
        x0: x(start ?? from), x1: x(today), x2: end ? x(end) : 1,
        label: m && m.of > 0 ? `${m.done} of ${m.of}` : 'now',
      }
    }
    const d = day(mi.date)?.getTime()
    return { title, state: 'next', ...(d ? { x2: x(d) } : {}), label: d ? shortDate(mi.date) : 'next' }
  })
  const ticks: Gantt['ticks'] = []
  const t0 = new Date(from)
  for (let m = new Date(t0.getFullYear(), t0.getMonth() + 1, 1); m.getTime() < to; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    ticks.push({ x: x(m.getTime()), label: MONTHS[m.getMonth()] })
  }
  return {
    from: iso(new Date(from)), to: iso(new Date(to)), now: x(today),
    ...(target ? { target: x(target), targetLabel: shortDate(targetOf(c)) } : {}),
    rows, ticks,
  }
}

// Start list: ready items not already running, the first NEXT, the rest READY.
export interface StartRow { ref: string; short: string; title: string; sub: string; tag: 'NEXT' | 'READY' }
export const START_MAX = 8

export function startRows(c: Card, agents: Agent[]): StartRow[] {
  const live = agents.map((a) => `${a.label ?? ''} ${a.title ?? ''} ${a.last_prompt ?? ''}`).join(' ').toLowerCase()
  const reqs = [...(c.lanes?.now ?? []), ...(c.lanes?.next ?? []), ...(c.lanes?.later ?? [])]
  return (c.ready ?? [])
    .filter((i) => !new RegExp(`\\b${shortRef(i.ref)}\\b`, 'i').test(live))
    .map((i, n) => ({
      ref: i.ref, short: shortRef(i.ref), title: i.title,
      sub: reqs.find((r) => r.ref === shortRef(i.request ?? ''))?.title ?? i.request ?? '',
      tag: n === 0 ? 'NEXT' : 'READY',
    }))
}
