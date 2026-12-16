import { agentIdle, agentNeeds, agentSaid, type Agent, type FinishedRun } from './live'
import type { Mission } from './types'
import type { WorkGroup, WorkItem } from './work'

// Desk layout C (item_295): five deck panes over the work feed.
// Needs you holds what waits on the owner, failures included. Moving holds what runs or
// sleeps on a usage limit. Idle holds live sessions at their prompt (item_373). Queued holds
// jobs that wait for a slot. Done is history: closed sessions, ended runs and missions; a failure
// the owner dismissed stays there with a red DISM tag (live failures sit in Needs you).
// An MR that waits on others (review, author, approved, draft) is not a job: it stays on the MRs screen.
export type PaneId = 'needs' | 'moving' | 'idle' | 'queued' | 'done'
export const PANE_IDS: PaneId[] = ['needs', 'moving', 'idle', 'queued', 'done']
export const PANE_TITLE: Record<PaneId, string> = { needs: 'Needs you', moving: 'Moving', idle: 'Idle', queued: 'Queued', done: 'Done' }
export type Panes = Record<PaneId, WorkItem[]>

const PANE_OF: Record<WorkItem['state'], PaneId> = { needs: 'needs', failed: 'needs', working: 'moving', sleeping: 'moving', queued: 'queued', idle: 'idle', done: 'done' }

// A queued mission the feed does not list yet (it only knows started work).
const missionUnit = (m: Mission): WorkItem => ({
  id: `mission:${m.id}`, kind: 'mission', project: m.project, title: m.goal || m.id, state: 'queued',
  since: m.updated, why: m.state === 'preflight' ? 'preflight' : 'waits for a slot', mission: m.id,
  source: { section: 'missions', ref: m.id },
})

// Without the feed (old core) the live agents stand in: a waiting session needs you, one at its
// prompt is idle, the rest moves.
export const agentUnit = (a: Agent): WorkItem => {
  const run = a.kind === 'run'
  const waiting = agentNeeds(a)
  return {
    id: run ? `run:${a.run_id ?? a.pid}` : `session:${a.pid}`, kind: run ? 'run' : 'session', project: a.project,
    title: (run ? a.label || a.run_id : a.title) || a.project, state: waiting ? 'needs' : !run && agentIdle(a) ? 'idle' : 'working',
    since: a.started_at ?? undefined, why: a.state === 'setup' || a.state === 'failed' || a.state === 'limit' ? agentSaid(a) : undefined,
    source: { section: 'dispatch', ref: run ? String(a.run_id ?? a.pid) : String(a.pid) },
  }
}

// A finished run the feed no longer lists: history for the Done pane.
const finishedUnit = (f: FinishedRun): WorkItem => ({
  id: `run:${f.run_id}`, kind: 'run', project: f.project, title: f.label || f.run_id, state: f.status === 'done' ? 'done' : 'failed',
  since: f.ended_at ?? undefined, why: f.status === 'done' ? undefined : f.status, source: { section: 'dispatch', ref: f.run_id },
})

export function panesOf(work: WorkItem[] | null, agents: Agent[], queue: Mission[], finished: FinishedRun[] = []): Panes {
  const units = work ?? agents.map(agentUnit)
  const known = new Set(units.map((w) => w.id))
  const p: Panes = { needs: [], moving: [], idle: [], queued: [], done: [] }
  for (const w of units) if (!(w.kind === 'mr' && w.state === 'queued')) p[PANE_OF[w.state]].push(w)
  for (const w of queue.map(missionUnit)) if (!known.has(w.id)) p.queued.push(w)
  for (const w of finished.map(finishedUnit)) if (!known.has(w.id)) p.done.push(w)
  p.done = newestFirst(p.done)
  return p
}

// Done is history: newest end first across missions, runs and sessions (item_459). No time sorts last.
const at = (w: WorkItem) => { const t = Date.parse(w.since ?? ''); return Number.isNaN(t) ? -Infinity : t }
export const newestFirst = (items: WorkItem[]) => items.map((w, i) => ({ w, i, t: at(w) }))
  .sort((a, b) => (b.t === a.t ? a.i - b.i : b.t > a.t ? 1 : -1)).map((x) => x.w)

// A pane's rows: a mission's units sit under its goal when the goal is in the same pane.
export function paneGroups(items: WorkItem[]): WorkGroup[] {
  const goals = new Set(items.filter((w) => w.kind === 'mission').map((w) => w.source.ref))
  const under = (w: WorkItem) => w.kind !== 'mission' && !!w.mission && goals.has(w.mission)
  return items.filter((w) => !under(w)).map((w) => ({
    item: w, children: w.kind === 'mission' ? items.filter((c) => under(c) && c.mission === w.source.ref) : [],
  }))
}

// Units a pane lists as rows: Needs you folds the MRs that wait on the owner into one summary
// line (item_312). A red pipeline stays its own failed row (item_382).
const folded = (w: WorkItem) => w.kind === 'mr' && w.state !== 'failed'
export const paneUnits = (id: PaneId, items: WorkItem[]) => (id === 'needs' ? items.filter((w) => !folded(w)) : items)

// The MR summary line of Needs you: each ref opens the MRs screen on the tab that acts on it.
export interface MrLink { ref: string; href: string }
export interface MrSummary { n: number; groups: Array<{ say: string; links: MrLink[] }> }
const MR_TAB = { review: 'review', threads: 'threads' } as const
export function mrSummaryOf(items: WorkItem[]): MrSummary | null {
  const mrs = items.filter(folded)
  if (!mrs.length) return null
  const kind = (w: WorkItem): keyof typeof MR_TAB => (/thread/.test(w.why ?? '') ? 'threads' : 'review')
  const link = (w: WorkItem, k: keyof typeof MR_TAB): MrLink => {
    const ref = w.title.split(' ')[0] || w.title
    return { ref, href: `/mrs?mr=${encodeURIComponent(ref.replace(/^[!#]/, ''))}&tab=${MR_TAB[k]}` }
  }
  const groups = (Object.keys(MR_TAB) as Array<keyof typeof MR_TAB>)
    .map((k) => ({ say: k, links: mrs.filter((w) => kind(w) === k).map((w) => link(w, k)) }))
    .filter((g) => g.links.length)
  return { n: mrs.length, groups }
}

// Row order across panes for j / k: the pane order, each pane in its own order.
export const flatOf = (p: Panes, folded: boolean): WorkItem[] =>
  PANE_IDS.flatMap((id) => (id === 'queued' && folded ? [] : paneGroups(paneUnits(id, p[id])).flatMap((g) => [g.item, ...g.children])))

// The live agent behind a unit, if any.
export function agentOf(w: WorkItem, agents: Agent[]): Agent | undefined {
  if (w.kind === 'run') return agents.find((a) => a.kind === 'run' && (a.run_id === w.source.ref || String(a.pid) === w.source.ref))
  if (w.kind === 'session') return agents.find((a) => a.kind === 'session' && String(a.pid) === w.source.ref)
  return undefined
}

// The unit of a live agent (a ?pid= link, the remembered pick).
export const unitOfAgent = (p: Panes, a: Agent): WorkItem | undefined =>
  PANE_IDS.flatMap((id) => p[id]).find((w) => agentOf(w, [a]) === a)

// The Logics ref a title or label names (item_226, task_033, req_070).
export const itemRef = (s: string | null | undefined) => /\b(item|task|req)_\d+/.exec(s ?? '')?.[0]

// Every Logics ref a text names, first seen first, at most six.
export const itemRefs = (s: string | null | undefined) => [...new Set(Array.from((s ?? '').matchAll(/\b(?:item|task|req)_\d+/g), (m) => m[0]))].slice(0, 6)

export const summaryOf = (p: Panes) => ({ needs: p.needs.length, moving: p.moving.length, idle: p.idle.length, queued: p.queued.length, done: p.done.length })

// Text tag of a Desk row (design-system C-01): four caps letters and a state tone.
// Tone is the state, except an MR waiting on review (t).
export type TagTone = 'f' | 'n' | 't' | 'w' | 'q' | 'i' | 'd'
export function deskTag(w: WorkItem): { tag: string; tone: TagTone } {
  switch (w.state) {
    case 'failed': return { tag: w.kind === 'mr' ? 'PIPE' : 'FAIL', tone: 'f' }
    case 'needs': {
      if (w.kind === 'mr') return { tag: 'REVW', tone: 't' }
      if (w.kind === 'mission') return { tag: 'PICK', tone: 'n' }
      if (w.push) return { tag: 'PUSH', tone: 'n' }
      const tool = /\basks (\w+)/.exec(w.why ?? '')?.[1]
      return { tag: !tool || tool === 'AskUserQuestion' ? 'ASK' : tool.slice(0, 4).toUpperCase(), tone: 'n' }
    }
    case 'working': return { tag: w.kind === 'session' ? 'LIVE' : 'RUN', tone: 'w' }
    case 'sleeping': return { tag: 'HOLD', tone: 'q' }
    case 'queued': return { tag: 'NEXT', tone: 'q' }
    case 'idle': return { tag: 'IDLE', tone: 'i' }
    default: return /dismissed/.test(w.why ?? '') ? { tag: 'DISM', tone: 'f' } : { tag: 'DONE', tone: 'd' }
  }
}
