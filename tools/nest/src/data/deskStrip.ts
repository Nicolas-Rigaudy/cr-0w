import type { Agent } from './live'
import type { OpsLane } from './ops'

// Activity strip of the Desk detail header (item_503): what a live session did over time, when it
// asked, and how full its context is. Everything comes from the ops lane and the agent row; a part
// without data is left out.

const MIN = 60_000
const BUCKET = 10 * MIN
// The strip reads back at most this far, so the bars keep their width.
const MAX_WINDOW = 8 * 60 * MIN
// Tokens at which a session compacts: crow-ctx's CROW_CTX_CAP default and the auto-compact window
// of the profiles. Claude's own context percentage is measured against it.
export const CONTEXT_CAP = 150_000

// at: place in the window, 0..1. h: height against the busiest bucket, 0..1.
export interface StripBar { at: number; h: number; start: string; tokens?: number }
export interface StripAsk { at: number; start: string; open: boolean }
export interface Strip { minutes: number; bars: StripBar[]; asks: StripAsk[] }

// The lane of today that holds the agent's session or run.
export const laneOf = (a: Agent | undefined, lanes: OpsLane[]) =>
  a && lanes.find((l) => (!!a.session_id && l.keys.includes(a.session_id)) || (!!a.run_id && l.keys.includes(a.run_id)))

export function stripOf(a: Agent, lane: OpsLane, now: Date): Strip | undefined {
  const end = now.getTime()
  const buckets: { t: number; tokens?: number }[] = []
  if (lane.activity?.length) for (const b of lane.activity) buckets.push({ t: Date.parse(b.start), tokens: b.tokens })
  // An older core sends no tokens: one equal bar per bucket of work.
  else for (const s of lane.spans) if (s.state === 'working') for (let t = Date.parse(s.start); t < Date.parse(s.end); t += BUCKET) buckets.push({ t })
  const firsts = [...buckets.map((b) => b.t), ...lane.spans.map((s) => Date.parse(s.start))].filter(Number.isFinite)
  if (!firsts.length) return undefined
  // From the session's start when it is today, else from its first trace of the day.
  const started = Date.parse(a.started_at ?? '')
  const from = Math.max(Number.isFinite(started) ? started : 0, Math.min(...firsts), end - MAX_WINDOW)
  const size = end - from
  if (size <= 0) return undefined
  const at = (t: number) => Math.min(1, Math.max(0, (t - from) / size))
  const seen = buckets.filter((b) => b.t + BUCKET > from && b.t <= end)
  const top = Math.max(1, ...seen.map((b) => b.tokens ?? 1))
  const bars = seen.map((b) => ({ at: at(b.t), h: (b.tokens ?? 1) / top, start: new Date(b.t).toISOString(), tokens: b.tokens }))
  // Asks that touch are one. An idle session waits too, but asked nothing.
  const asks: (StripAsk & { end: number })[] = []
  for (const s of lane.spans) {
    if (!s.ask) continue
    const t = Date.parse(s.start), e = Date.parse(s.end), prev = asks[asks.length - 1]
    if (prev && t - prev.end < MIN) prev.end = e
    else asks.push({ at: at(t), start: s.start, open: false, end: e })
  }
  const last = asks[asks.length - 1]
  if (last && a.state === 'waiting' && lane.spans[lane.spans.length - 1]?.ask) last.open = true
  return {
    minutes: Math.round(size / MIN), bars,
    asks: asks.filter((x) => Date.parse(x.start) >= from).map(({ at, start, open }) => ({ at, start, open })),
  }
}

export function contextOf(a: Agent | undefined): { pct: number; tokens: number } | undefined {
  const tokens = a?.context_tokens
  return tokens ? { pct: Math.min(100, Math.round((tokens / CONTEXT_CAP) * 100)), tokens } : undefined
}

// When the agent last moved: its idle time, else its last recorded action.
export function lastMove(a: Agent | undefined, now: Date): Date | undefined {
  if (a?.last_activity_s != null) return new Date(now.getTime() - a.last_activity_s * 1000)
  const ts = Math.max(...(a?.recent ?? []).map((r) => Date.parse(r.ts)).filter(Number.isFinite))
  return Number.isFinite(ts) ? new Date(ts) : undefined
}

// "35 min", "2 h", "2 h 04".
export function hours(min: number): string {
  const m = Math.max(0, Math.round(min)), h = Math.floor(m / 60)
  return h ? `${h} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min`
}

// What the session cost: the work row's own total, else its lane when that lane is this session
// alone. The lane counts today, so a session from an earlier day says so.
export function costOf(own: number | undefined, a: Agent | undefined, lane: OpsLane | undefined): { usd: number; today: boolean } | undefined {
  if (own) return { usd: own, today: false }
  if (!lane?.cost_usd || lane.runs > 1) return undefined
  return { usd: lane.cost_usd, today: !!a?.started_at && Date.parse(a.started_at) < Date.parse(`${lane.day}T00:00:00`) }
}
