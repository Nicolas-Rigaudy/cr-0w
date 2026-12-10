import type { Snapshot } from '../data/feed'
import { mailOf } from '../data/live'
import { mrsOf } from '../data/mrs'
import { workOf } from '../data/work'

// App events (item_420 S3, ask 20261210-143107-30c32d, the owner picked all 12): what the app does
// gets a short head gesture and a page effect. Pure diff logic here; the Shell emits, RoamHead acts.
// The latest event wins: a new one cancels the running one and nothing queues.

export type EvKind = 'route' | 'load' | 'refresh' | 'launch' | 'dispatch' | 'run' | 'mr' | 'answered' | 'mail' | 'rail' | 'theme' | 'down'
export interface AppEvent {
  kind: EvKind
  // What it is about; none means in place.
  el?: Element | null
  // run: ended ok or failed; mr: merged (else opened); rail: held (else released).
  ok?: boolean
}

let subs: ((e: AppEvent) => void)[] = []
export function emit(e: AppEvent) { for (const f of subs) f(e) }
export function onEvent(f: (e: AppEvent) => void) {
  subs.push(f)
  return () => { subs = subs.filter((g) => g !== f) }
}

// The facts a snapshot gives, compared between two snapshots.
export interface Facts {
  sessions: string[] | null
  runs: Record<string, string> | null
  mine: string[] | null
  merged: string[] | null
  answered: string[]
  mail: string[] | null
  down: boolean
}
// A section not loaded yet gives null, so a late section does not count as all new.
export function factsOf(s: Snapshot): Facts {
  const work = s.sections.work?.data ? workOf(s.sections.work) : null
  const m = s.sections.mrs?.data ? mrsOf(s.sections.mrs, s.now) : null
  const mr = m && !m.off ? m : null
  return {
    sessions: work && work.filter((w) => w.kind === 'session').map((w) => w.source.ref),
    runs: work && Object.fromEntries(work.filter((w) => w.kind === 'run').map((w) => [w.source.ref, w.state])),
    mine: mr && mr.mine.map((r) => r.url),
    merged: mr && mr.merged.map((r) => r.url),
    answered: s.inbox.filter((r) => r.state === 'answered').map((r) => r.id),
    mail: s.sections.today?.data ? mailOf(s.sections.today).map((r) => r.id) : null,
    down: s.down,
  }
}
export interface Change { kind: EvKind; key?: string; ok?: boolean }

const fresh = (a: string[] | null, b: string[] | null) => { if (!a || !b) return []; const s = new Set(a); return b.filter((k) => !s.has(k)) }
const ENDED = new Set(['done', 'failed'])

// What changed from one snapshot to the next, most telling first. The first snapshot is no change.
export function diffFacts(prev: Facts | null, next: Facts): Change[] {
  if (!prev) return []
  const out: Change[] = []
  if (next.down !== prev.down) { if (next.down) out.push({ kind: 'down' }); return out }
  for (const [k, s] of prev.runs ? Object.entries(next.runs ?? {}) : []) {
    const was = prev.runs![k]
    if (was === undefined) out.push({ kind: 'dispatch', key: k })
    else if (was !== s && ENDED.has(s)) out.push({ kind: 'run', key: k, ok: s === 'done' })
    else if (was !== s && s === 'working' && !ENDED.has(was)) out.push({ kind: 'run', key: k })
  }
  for (const k of fresh(prev.merged, next.merged)) out.push({ kind: 'mr', key: k, ok: true })
  for (const k of fresh(prev.mine, next.mine)) if (!next.merged?.includes(k)) out.push({ kind: 'mr', key: k })
  for (const k of fresh(prev.sessions, next.sessions)) out.push({ kind: 'launch', key: k })
  for (const k of fresh(prev.answered, next.answered)) out.push({ kind: 'answered', key: k })
  for (const k of fresh(prev.mail, next.mail)) out.push({ kind: 'mail', key: k })
  return out
}

// One event per kind per refresh: the first change of each kind.
export function firstOfEach(cs: Change[]): Change[] {
  const seen = new Set<EvKind>()
  return cs.filter((c) => !seen.has(c.kind) && seen.add(c.kind))
}

// Refresh: a snapshot with new data, at most once a minute so the head does not spin all day.
export const REFRESH_GAP_MS = 60_000
export const refreshDue = (last: number, now: number) => now - last >= REFRESH_GAP_MS

// The page effect of each event, a class put on the target for the length of its animation.
export const FX: Partial<Record<EvKind, { cls: string; ms: number }>> = {
  load: { cls: 'mx-fx-drop', ms: 900 },
  refresh: { cls: 'mx-fx-flash', ms: 900 },
  launch: { cls: 'mx-fx-build', ms: 800 },
  dispatch: { cls: 'mx-fx-stamp', ms: 1400 },
  run: { cls: 'mx-fx-flip', ms: 700 },
  mr: { cls: 'mx-fx-out', ms: 900 },
  answered: { cls: 'mx-fx-fold', ms: 1100 },
  mail: { cls: 'mx-fx-roll', ms: 700 },
  rail: { cls: 'mx-fx-reflow', ms: 400 },
  theme: { cls: 'mx-fx-wipe', ms: 700 },
  down: { cls: 'mx-fx-drop-bar', ms: 500 },
}

// Puts a page effect on an element; a repeat restarts it.
export function fx(el: Element | null | undefined, kind: EvKind) {
  const f = FX[kind]
  if (!el || !f) return
  el.classList.remove(f.cls)
  void (el as HTMLElement).offsetWidth
  el.classList.add(f.cls)
  window.setTimeout(() => el.classList.remove(f.cls), f.ms)
}
