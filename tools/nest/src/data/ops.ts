// Ops timeline (item_190) over GET /api/state/ops and GET /api/runs/{id} (item_257).
import { DASH, fmt } from '../format'

export type SpanState = 'working' | 'idle' | 'waiting' | 'stuck' | 'failed' | 'done'
// ask: a waiting span the owner was asked in, not a finished turn left at the prompt (item_503).
export interface OpsSpan { state: SpanState; start: string; end: string; ask?: boolean }
export interface OpsLane {
  id: string
  day: string
  project: string
  account: string
  kind: 'interactive' | 'run' | 'mission' | 'routine'
  title: string
  model?: string
  state: string
  spans: OpsSpan[]
  keys: string[]
  active_s: number
  wait_s: number
  cost_usd: number
  tokens: number
  commits: number
  runs: number
  // The lane's working directory when known (item_273).
  cwd?: string
  // Last signal of the lane's runs (item_457); older cores omit it.
  signal?: RunSignal
  // Tokens per 10-minute bucket that had any, oldest first (item_503); older cores omit it.
  activity?: OpsBar[]
  // Budget end of the last run (item_486): "paused: budget" or "over budget $5.02 of $5".
  end?: string
}
export interface OpsBar { start: string; tokens: number }
// A line a run wrote with crow-signal (item_457). Signals live on the run, never in the Inbox.
export interface RunSignal { run: string; index: number; level: string; text: string; at: string; open: boolean }
export interface OpsQueued {
  kind: 'mission' | 'launch' | 'routine' | 'afk'; id: string; project?: string; title: string; next?: string; paused?: boolean; over_cap?: boolean
  // Missions and launches (item_453): the account, the expected start (RFC 3339, absent when
  // unknown) and that start in words or why it is unknown ("03:30 reset", "held: ...").
  account?: string; expected_start?: string; reason?: string
  // Launches: what the queued command starts (item_439); older cores omit it.
  launch_kind?: string
  // Launches: failed for good, reason is the cause (item_555).
  failed?: boolean
}
export interface OpsTotal { by: 'project' | 'kind'; name: string; lanes: number; active_s: number; wait_s: number; stuck: number; failed: number; cost_usd: number; tokens: number }
export interface Ops { day?: string; week?: string; days: string[]; lanes: OpsLane[]; queue: OpsQueued[]; totals: OpsTotal[] }

const readable = (t: unknown): t is string => typeof t === 'string' && Number.isFinite(Date.parse(t))

// Drops what the timeline cannot place: a span or a queued start whose time does not parse
// (item_464). The rest of the payload draws as sent.
export function cleanOps(d: Ops): Ops {
  return {
    ...d,
    days: (d.days ?? []).filter((x) => readable(`${x}T12:00:00Z`)),
    lanes: (d.lanes ?? []).map((l) => ({ ...l, spans: (l.spans ?? []).filter((s) => readable(s.start) && readable(s.end)), activity: l.activity?.filter((b) => readable(b.start)) })),
    queue: (d.queue ?? []).map((q) => ({
      ...q,
      next: readable(q.next) ? q.next : undefined,
      expected_start: readable(q.expected_start) ? q.expected_start : undefined,
    })),
  }
}

export interface RunReport {
  run: string
  source: string
  project: string
  label: string
  account: string
  status: string
  started: string | null
  ended: string | null
  cost_usd: number | null
  commits: string[]
  branch: string | null
  worktree: string | null
  item: string | null
  mission: string | null
  report: string
  // What the run was asked; older cores omit them.
  model?: string
  prompt?: string
  end_state?: string
  // The run's signals, oldest first, full text (item_457); absent when none.
  signals?: RunSignal[]
  // Older cores omit it; null for live, mission and non-git runs.
  diffstat?: DiffStat | null
  // Budget end in words, as on the lane (item_486).
  end?: string
  spend?: KindSpend
}

// What the finished runs of one kind cost, this one included (item_486).
export interface KindSpend { kind: string; budget_usd: number | null; runs: number; avg_usd: number; max_usd: number; cut: number }

// How a run ended: a budget end reads as on the Desk, any other keeps its status.
export const endText = (state: string, end?: string) => (!end ? state : end.startsWith('paused') ? end : `done, ${end}`)

// Footer of a run report: spend against budget, then the kind's recent runs.
export function spendText(r: Pick<RunReport, 'cost_usd' | 'spend'>): string {
  const s = r.spend
  if (!s) return ''
  const own = r.cost_usd == null ? '' : `Spent ${usd(r.cost_usd)}${s.budget_usd ? ` of $${s.budget_usd}` : ''}. `
  return `${own}Recent ${s.kind} runs: ${s.runs}, average ${usd(s.avg_usd)}, highest ${usd(s.max_usd)}, ${s.cut} over budget.`
}

export interface FileStat {
  path: string
  insertions: number
  deletions: number
}

// git diff --numstat <start>...HEAD stored when a crow-runs run ends (item_269).
export interface DiffStat {
  base: string
  files: number
  insertions: number
  deletions: number
  per_file: FileStat[]
  truncated: boolean
}

// GET /api/changes?cwd= (item_273): the git state of a live lane's checkout.
export interface Commit { sha: string; subject: string; time: string }
export interface Changes {
  cwd: string
  branch: string
  base: string
  ahead: number
  behind: number
  uncommitted: number
  diffstat: DiffStat
  commits: Commit[]
  more: boolean
}

// The last two segments of a path: "cr-0w.wt/item_262".
export const shortPath = (p: string) => p.replace(/\/+$/, '').split('/').slice(-2).join('/')

// A run report commit line "sha subject" as a Commit without a time.
export function oneline(l: string): Commit {
  const i = l.indexOf(' ')
  return i < 0 ? { sha: l, subject: '', time: '' } : { sha: l.slice(0, i), subject: l.slice(i + 1), time: '' }
}

// Lane states that are live right now (lanes package glyph states).
const LIVE = new Set(['working', 'run', 'needs', 'idle'])
export const isLive = (l: OpsLane) => LIVE.has(l.state)

// The owner reads the axis in Paris time, wherever the page runs.
export const TZ = 'Europe/Paris'
const hm = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const clock = (t: Date | string) => fmt(hm, t)

// Hours since Paris midnight of the instant (DST-safe through the formatter); NaN when unreadable.
export function parisHour(t: Date | string): number {
  const c = clock(t)
  if (c === DASH) return NaN
  const [h, m] = c.split(':').map(Number)
  return h + m / 60
}

// Today in Paris as YYYY-MM-DD.
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ })
export const parisDay = (t: Date) => fmt(ymd, t)

export function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// ISO week (YYYY-Www) holding day.
export function isoWeek(day: string): string {
  const d = new Date(`${day}T12:00:00Z`)
  const wd = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - wd + 3)
  const y = d.getUTCFullYear()
  const first = new Date(Date.UTC(y, 0, 4))
  const n = 1 + Math.round((d.getTime() - first.getTime()) / 864e5 / 7 + ((first.getUTCDay() + 6) % 7 - 3) / 7)
  return `${y}-W${String(n).padStart(2, '0')}`
}

// The axis window in hours. 'full' is the whole day. 'work' is a fixed 08:00-20:00 so days
// compare at a glance, widened to whole hours when a span or the now line falls outside.
export type Scale = 'work' | 'full'
export function axis(ls: OpsLane[], today: boolean, nowH: number, scale: Scale = 'work'): [number, number] {
  if (scale === 'full') return [0, 24]
  let lo = 8, hi = 20
  for (const l of ls) for (const s of l.spans) {
    // A span carried over from the day before starts at 00:00: it draws clipped, never widens.
    const from = parisHour(s.start)
    if (from > 0) lo = Math.min(lo, from)
    hi = Math.max(hi, parisHour(s.end) || 24)
  }
  if (today) {
    lo = Math.min(lo, nowH)
    hi = Math.max(hi, nowH + 0.5)
  }
  return [Math.floor(lo), Math.min(24, Math.ceil(hi))]
}

// Lanes by project, the project with the most active time first; inside, live lanes first.
export function groups(ls: OpsLane[]): Array<{ project: string; lanes: OpsLane[] }> {
  const by = new Map<string, OpsLane[]>()
  for (const l of ls) by.set(l.project, [...(by.get(l.project) ?? []), l])
  const sum = (x: OpsLane[]) => x.reduce((a, l) => a + l.active_s, 0)
  return [...by.entries()]
    .map(([project, lanes]) => ({ project, lanes: [...lanes].sort((a, b) => Number(isLive(b)) - Number(isLive(a)) || first(a) - first(b)) }))
    .sort((a, b) => sum(b.lanes) - sum(a.lanes))
}

const first = (l: OpsLane) => (l.spans[0] ? Date.parse(l.spans[0].start) : Infinity)

// The run id of a lane: a crow-runs key (32 hex, no dashes).
export const runId = (l: OpsLane) => l.keys.find((k) => /^[0-9a-f]{32}$/.test(k))

export interface DayStats { lanes: number; active_s: number; wait_s: number; cost: number; failed: number; sessions: number; runs: number; done: number }
export function stats(ls: OpsLane[]): DayStats {
  const s: DayStats = { lanes: ls.length, active_s: 0, wait_s: 0, cost: 0, failed: 0, sessions: 0, runs: 0, done: 0 }
  for (const l of ls) {
    s.active_s += l.active_s
    s.wait_s += l.wait_s
    s.cost += l.cost_usd
    if (l.state === 'failed' || l.spans.some((x) => x.state === 'failed')) s.failed++
    if (l.kind === 'interactive') s.sessions++
    else s.runs++
    if (l.spans.at(-1)?.state === 'done' && l.kind !== 'interactive') s.done++
  }
  return s
}

// Busy stretches of a day: the union of working spans, in Paris hours.
export function busy(ls: OpsLane[]): Array<[number, number]> {
  const xs = ls.flatMap((l) => l.spans.filter((s) => s.state !== 'idle').map((s) => [parisHour(s.start), parisHour(s.end) || 24] as [number, number]))
  xs.sort((a, b) => a[0] - b[0])
  const out: Array<[number, number]> = []
  for (const x of xs) {
    const last = out.at(-1)
    if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1])
    else out.push([...x])
  }
  return out
}

export const hours = (s: number) => (s / 3600).toFixed(1)
export const usd = (n: number) => `$${n < 10 ? n.toFixed(2) : n.toFixed(0)}`

// Text tag and tone of a lane (item_304 gundam rows): live work, waits on you, stuck, failed, done.
export type OpsTone = 'w' | 'n' | 'f' | 'd' | 'q' | 't' | 'x'
export function opsTag(l: OpsLane): { tag: string; tone: OpsTone } {
  switch (l.state) {
    case 'needs': return { tag: 'WAIT', tone: 'n' }
    case 'working': case 'run': return { tag: 'LIVE', tone: 'w' }
    case 'idle': return { tag: 'IDLE', tone: 'q' }
    case 'stuck': return { tag: 'STUCK', tone: 'n' }
    case 'failed': return { tag: 'FAIL', tone: 'f' }
    case 'done': return { tag: 'DONE', tone: 'd' }
    case 'paused': return { tag: 'PAUS', tone: l.end ? 'n' : 'q' }
    default: return { tag: l.state.slice(0, 5).toUpperCase(), tone: 'q' }
  }
}

// Short kind of a lane row: ses for a session, run for anything crow started.
export const opsKind = (l: OpsLane) => (l.kind === 'interactive' ? 'ses' : 'run')

// Duration as 11h00 (gundam summary and facts).
export const hhmm = (s: number) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` }
