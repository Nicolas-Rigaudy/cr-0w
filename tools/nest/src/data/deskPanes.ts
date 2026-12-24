import { agentIdle, agentNeeds, agentSaid, type Agent, type FinishedRun } from './live'
import type { OpsQueued } from './ops'
import type { Mission } from './types'
import type { WorkGroup, WorkItem } from './work'

// Desk layout C (item_295): six deck panes over the work feed.
// Needs you holds what waits on the owner, failures included. Blocked holds what core stops
// (item_439): a usage limit with its reset, a mission the tick holds, a launch refused for a
// busy checkout or account, work its budget cut before it delivered (item_486), each with core's reason and its start when core knows it. Moving
// holds what runs. Idle holds live sessions at their prompt (item_373). Queued holds
// jobs that wait for a slot. Done is history: closed sessions, ended runs and missions; a failure
// the owner dismissed stays there with a red DISM tag (live failures sit in Needs you).
// An MR that waits on others (review, author, approved, draft) is not a job: it stays on the MRs screen.
export type PaneId = 'needs' | 'blocked' | 'moving' | 'idle' | 'queued' | 'done'
export const PANE_IDS: PaneId[] = ['needs', 'blocked', 'moving', 'idle', 'queued', 'done']
export const PANE_TITLE: Record<PaneId, string> = { needs: 'Needs you', blocked: 'Blocked', moving: 'Moving', idle: 'Idle', queued: 'Queued', done: 'Done' }
export type Panes = Record<PaneId, WorkItem[]>

const PANE_OF: Record<WorkItem['state'], PaneId> = { needs: 'needs', failed: 'needs', working: 'moving', paused: 'blocked', sleeping: 'blocked', queued: 'queued', idle: 'idle', done: 'done' }

// A queued mission the feed does not list yet (it only knows started work).
const missionUnit = (m: Mission): WorkItem => ({
  id: `mission:${m.id}`, kind: 'mission', project: m.project, title: m.goal || m.id, state: 'queued',
  since: m.updated, why: m.state === 'preflight' ? 'preflight' : 'waits for a slot', mission: m.id,
  source: { section: 'missions', ref: m.id },
})

// A queued mission the tick holds (dispatch refused, Mission.held) is blocked: core's reason, and
// the start the ops forecast gives (an account reset), null when core does not know one.
const heldUnit = (w: WorkItem, m: Mission, f?: OpsQueued): WorkItem =>
  ({ ...w, state: 'sleeping', why: `held: ${m.held}`, starts_at: f?.expected_start || null })

// A launch core refused (waits in the queue: checkout busy, account busy, 5h window). One that
// failed for good needs the owner: its cause and Retry (item_555).
const RESET = /^\d\d:\d\d reset$/
const launchUnit = (q: OpsQueued): WorkItem => ({
  id: `launch:${q.id}`, kind: q.launch_kind === 'run' ? 'run' : 'session', project: q.project ?? '', title: q.title, state: q.failed ? 'failed' : 'sleeping',
  why: q.failed ? q.reason || 'could not start' : !q.reason ? 'launch refused' : RESET.test(q.reason) ? 'usage limit' : q.reason, starts_at: q.expected_start || null,
  source: { section: 'dispatch', ref: q.id },
})

export const failedStart = (w: WorkItem) => w.id.startsWith('launch:') && w.state === 'failed'

// Without the feed (old core) the live agents stand in: a waiting session needs you, one at its
// prompt is idle, the rest moves.
export const agentUnit = (a: Agent): WorkItem => {
  const run = a.kind === 'run'
  const waiting = agentNeeds(a)
  return {
    id: run ? `run:${a.run_id ?? a.pid}` : `session:${a.pid}`, kind: run ? 'run' : 'session', project: a.project,
    title: (run ? a.label || a.run_id : a.title) || a.project,
    state: a.state === 'limit' ? 'sleeping' : waiting ? 'needs' : !run && agentIdle(a) ? 'idle' : 'working',
    since: a.started_at ?? undefined, why: a.state === 'setup' || a.state === 'failed' || a.state === 'limit' ? agentSaid(a) : undefined,
    resets_at: a.state === 'limit' && a.reset_at ? new Date(a.reset_at * 1000).toISOString() : undefined,
    source: { section: 'dispatch', ref: run ? String(a.run_id ?? a.pid) : String(a.pid) },
  }
}

// A finished run the feed no longer lists: history for the Done pane. A budget end is no failure (item_486).
const finishedUnit = (f: FinishedRun): WorkItem => ({
  id: `run:${f.run_id}`, kind: 'run', project: f.project, title: f.label || f.run_id, state: f.status === 'done' || f.status === 'budget' ? 'done' : 'failed',
  since: f.ended_at ?? undefined, why: f.status === 'done' ? undefined : f.status === 'budget' ? 'stopped by its budget' : f.status, source: { section: 'dispatch', ref: f.run_id },
})

// forecast is the ops queue (GET /api/state/ops): the start of a held mission and the refused launches.
export function panesOf(work: WorkItem[] | null, agents: Agent[], queue: Mission[], finished: FinishedRun[] = [], forecast: OpsQueued[] = []): Panes {
  const held = new Map(queue.filter((m) => m.state === 'queued' && m.held).map((m) => [m.id, m]))
  const ahead = new Map(forecast.filter((q) => q.kind === 'mission').map((q) => [q.id, q]))
  const block = (w: WorkItem): WorkItem => {
    const m = w.kind === 'mission' && w.state === 'queued' ? held.get(w.source.ref) : undefined
    return m ? heldUnit(w, m, ahead.get(m.id)) : w
  }
  const units = (work ?? agents.map(agentUnit)).map(block)
  const known = new Set(units.map((w) => w.id))
  const p: Panes = { needs: [], blocked: [], moving: [], idle: [], queued: [], done: [] }
  const put = (w: WorkItem) => p[PANE_OF[w.state]].push(w)
  for (const w of units) if (!(w.kind === 'mr' && w.state === 'queued')) put(w)
  for (const w of queue.map(missionUnit).map(block)) if (!known.has(w.id)) put(w)
  for (const q of forecast) if (q.kind === 'launch') put(launchUnit(q))
  for (const w of finished.map(finishedUnit)) if (!known.has(w.id)) p.done.push(w)
  p.done = newestFirst(p.done)
  return foldLinked(p)
}

// Done is history: newest end first across missions, runs and sessions (item_459). No time sorts last.
const at = (w: WorkItem) => { const t = Date.parse(w.since ?? ''); return Number.isNaN(t) ? -Infinity : t }
export const newestFirst = (items: WorkItem[]) => items.map((w, i) => ({ w, i, t: at(w) }))
  .sort((a, b) => (b.t === a.t ? a.i - b.i : b.t > a.t ? 1 : -1)).map((x) => x.w)

// A pane's rows: a mission's units sit under its goal when the goal is in the same pane.
// A red pipeline MR stays its own row (item_382).
const redMr = (w: WorkItem) => w.kind === 'mr' && w.state === 'failed'
export function paneGroups(items: WorkItem[]): WorkGroup[] {
  const goals = new Set(items.filter((w) => w.kind === 'mission').map((w) => w.source.ref))
  const under = (w: WorkItem) => w.kind !== 'mission' && !redMr(w) && !!w.mission && goals.has(w.mission)
  return items.filter((w) => !under(w)).map((w) => ({
    item: w, children: w.kind === 'mission' ? items.filter((c) => under(c) && c.mission === w.source.ref) : [],
  }))
}

// A linked mission is one Desk row (item_472): its sessions, runs and MRs leave their own panes
// and sit under the mission, whose state core already rolls up from them. A red pipeline MR stays
// its own failed row in Needs you (item_382). The MR screen keeps every MR; the mission detail
// links to each MR's tab (missionMrLinks).
export function foldLinked(p: Panes): Panes {
  const all = PANE_IDS.flatMap((id) => p[id])
  const goal = new Map(all.filter((w) => w.kind === 'mission').map((w) => [w.source.ref, PANE_OF[w.state]] as const))
  const out: Panes = { needs: [], blocked: [], moving: [], idle: [], queued: [], done: [] }
  for (const id of PANE_IDS) {
    for (const w of p[id]) {
      const home = w.kind !== 'mission' && w.mission && !redMr(w) ? goal.get(w.mission) : undefined
      out[home ?? id].push(w)
    }
  }
  out.done = newestFirst(out.done)
  return out
}

// The live session a mission's linked work runs in (item_472): the mission box tells it and the
// mission detail offers its actions. A session waiting on the owner comes first, then a working
// one, then one idle at its prompt.
const SESSION_RANK: Partial<Record<WorkItem['state'], number>> = { needs: 0, working: 1, idle: 2, done: 3 }
export function liveSessionOf(mission: string, work: WorkItem[] | null, agents: Agent[]): Agent | undefined {
  const units = (work ?? []).filter((w) => w.kind === 'session' && w.mission === mission)
    .map((w) => ({ w, a: agentOf(w, agents) })).filter((x) => !!x.a)
    .sort((x, y) => (SESSION_RANK[x.w.state] ?? 9) - (SESSION_RANK[y.w.state] ?? 9))
  return units[0]?.a
}

// Units a pane lists as rows: Needs you folds the MRs that wait on the owner into one summary
// line (item_312). A red pipeline stays its own failed row (item_382).
// An MR of a mission in the same pane is the mission's child, not a summary entry (item_472).
const inMission = (w: WorkItem, items: WorkItem[]) => !!w.mission && items.some((m) => m.kind === 'mission' && m.source.ref === w.mission)
const folded = (w: WorkItem) => w.kind === 'mr' && w.state !== 'failed'
export const paneUnits = (id: PaneId, items: WorkItem[]) => (id === 'needs' ? items.filter((w) => !folded(w) || inMission(w, items)) : items)

// The MR summary line of Needs you: each ref opens the MRs screen on the tab that acts on it.
export interface MrLink { ref: string; href: string }
export interface MrSummary { n: number; groups: Array<{ say: string; links: MrLink[] }> }
const MR_TAB = { review: 'review', threads: 'threads' } as const
export function mrSummaryOf(items: WorkItem[]): MrSummary | null {
  const mrs = items.filter((w) => folded(w) && !inMission(w, items))
  if (!mrs.length) return null
  const kind = (w: WorkItem): keyof typeof MR_TAB => (/thread/.test(w.why ?? '') ? 'threads' : 'review')
  const groups = (Object.keys(MR_TAB) as Array<keyof typeof MR_TAB>)
    .map((k) => ({ say: k, links: mrs.filter((w) => kind(w) === k).map((w) => mrLink(w, MR_TAB[k])) }))
    .filter((g) => g.links.length)
  return { n: mrs.length, groups }
}

const mrLink = (w: WorkItem, tab: string): MrLink => {
  const ref = w.title.split(' ')[0] || w.title
  return { ref, href: `/mrs?mr=${encodeURIComponent(ref.replace(/^[!#]/, ''))}&tab=${tab}` }
}

// The MRs a mission works on, each linked to the MRs screen tab that acts on it (item_472 AC6):
// threads when threads are open, review when a review waits, else the overview.
export const missionMrLinks = (mission: string, work: WorkItem[] | null): Array<MrLink & { tab: string }> =>
  (work ?? []).filter((w) => w.kind === 'mr' && w.mission === mission).map((w) => {
    const tab = /thread/.test(w.why ?? '') ? 'threads' : w.state === 'needs' ? 'review' : 'overview'
    return { ...mrLink(w, tab), tab }
  })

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

export const summaryOf = (p: Panes) => ({ needs: p.needs.length, blocked: p.blocked.length, moving: p.moving.length, idle: p.idle.length, queued: p.queued.length, done: p.done.length })

// The tag of a row that needs the owner says what it needs (item_472). A mission reads the
// reason core gives: its own Inbox ask (choice PICK, approval APPR, review REVW, else ASK), or
// the "<kind>: <why>" of the linked work it rolls up, tagged as that work would be.
const INBOX_TAG: Record<string, string> = { choice: 'PICK', approval: 'APPR', review: 'REVW' }
function needsTag(w: WorkItem): { tag: string; tone: TagTone } {
  const why = w.why ?? ''
  if (w.kind === 'mission') {
    const linked = /^(session|run|mr|parked): ?(.*)$/.exec(why)
    if (linked) return needsTag({ ...w, kind: linked[1] as WorkItem['kind'], why: linked[2] })
    return { tag: INBOX_TAG[why] ?? 'ASK', tone: 'n' }
  }
  if (w.kind === 'mr') return { tag: /thread/.test(why) ? 'THRD' : 'REVW', tone: 't' }
  if (w.push) return { tag: 'PUSH', tone: 'n' }
  if (/\basks you in the Inbox\b/.test(why)) return { tag: 'ASK', tone: 'n' }
  const tool = /\basks (\w+)/.exec(why)?.[1]
  return { tag: !tool || tool === 'AskUserQuestion' ? 'ASK' : tool.slice(0, 4).toUpperCase(), tone: 'n' }
}

// Text tag of a Desk row (design-system C-01): four caps letters and a state tone.
// Tone is the state, except an MR waiting on review (t).
export type TagTone = 'f' | 'n' | 't' | 'w' | 'q' | 'i' | 'd'
export function deskTag(w: WorkItem): { tag: string; tone: TagTone } {
  switch (w.state) {
    case 'failed': return { tag: w.kind === 'mr' ? 'PIPE' : 'FAIL', tone: 'f' }
    case 'needs': return needsTag(w)
    case 'working': return { tag: w.kind === 'session' ? 'LIVE' : 'RUN', tone: 'w' }
    case 'paused': return { tag: 'PAUS', tone: 'n' }
    case 'sleeping': return { tag: 'HOLD', tone: 'q' }
    case 'queued': return { tag: 'NEXT', tone: 'q' }
    case 'idle': return { tag: 'IDLE', tone: 'i' }
    default: return /dismissed/.test(w.why ?? '') ? { tag: 'DISM', tone: 'f' } : { tag: 'DONE', tone: 'd' }
  }
}
