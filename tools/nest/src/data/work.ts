import { ago, time } from '../format'
import type { UiState } from './state'
import type { Mission, MissionState, SectionBody } from './types'

// The core work feed (item_202, GET /api/state/work): every kind of work in one
// list, most urgent first. Same fields as contract.WorkItem.
export type WorkKind = 'session' | 'run' | 'parked' | 'mr' | 'mission'
export const WORK_KINDS: WorkKind[] = ['session', 'run', 'parked', 'mr', 'mission']

// The Inbox ask of an ended run: open waits on the owner, failed was answered and its fresh run could not start.
export interface WorkAsk { id: string; title: string; state: 'open' | 'failed'; reason?: string; since?: string }

export interface WorkItem {
  // <kind>:<source id>
  id: string
  kind: WorkKind
  project: string
  title: string
  state: UiState
  since?: string
  why?: string
  // What a run is about: its mission's end state, else the first line of its prompt.
  sub?: string
  // Seconds the item has waited on the owner (needs only).
  wait_s?: number
  // Usage limit reset, RFC 3339 (sleeping only).
  resets_at?: string
  // Nest only (item_439): when a blocked unit can start, from the ops forecast; null when
  // core does not know, so the row shows its reason alone.
  starts_at?: string | null
  // Mission the item belongs to; a mission item names itself.
  mission?: string
  source: { section: 'dispatch' | 'sessions' | 'mrs' | 'pipelines' | 'missions'; ref: string }
  // A finished run whose commits are not on its remote (item_391): what a Push would send.
  push?: WorkPush
  // A finished personal run with commits off main (item_499): one ask, Land on main.
  land?: WorkLand
  // A finished work run pushed with no MR yet (item_499): Open MR.
  open_mr?: WorkOpenMR
  ask?: WorkAsk // the question an ended run left in the Inbox (item_553)
  // item_494. What the work is: mission kind, or dispatch kind of a run without a mission.
  work_kind?: string
  // Version a core-run mission is on, and the most its kind allows.
  round?: number
  rounds_cap?: number
  // Sum of the known attempt costs; unset while none is known.
  cost_usd?: number
  budget_usd?: number
  // The run delivered, then crossed its budget: "over budget $5.02 of $5" (item_486).
  over_budget?: string
  // Runs of a mission, oldest first; a run without a mission lists itself.
  attempts?: WorkAttempt[]
  // The owner has the session open.
  live?: boolean
}

// One run of a unit. state and the fields after it are set while the dispatch section lists the run.
export interface WorkAttempt extends Pick<WorkItem, 'why' | 'sub' | 'since' | 'wait_s' | 'resets_at' | 'push' | 'land' | 'open_mr' | 'ask' | 'over_budget'> {
  run: string
  started?: string
  ended?: string
  account?: string
  cost_usd?: number
  // False when it continued an earlier run's conversation.
  cold: boolean
  state?: UiState
  project?: string
  title?: string
}

export interface WorkLand {
  branch: string
  main: string
  cwd?: string
  // The run's own commits off main or off the remote.
  count: number
  // Every commit the landing puts on the remote main, later commits of the branch and unpushed ones of main included.
  commits?: string[]
  // Unset: ready to land. landing: the core is landing it now. queued: tapped or auto, it lands by itself after
  // what reason names. stopped: it stopped at step. unclear: the branch of its commits is not known (item_550).
  state?: 'landing' | 'queued' | 'stopped' | 'unclear'
  // The step a running landing is at too, with when it started (item_543).
  step?: string
  since?: string
  reason?: string
  // Nobody tapped: the run lands by itself, Keep on branch stops it (item_552).
  auto?: boolean
}

export interface WorkOpenMR {
  branch: string
  cwd?: string
}

export interface WorkPush {
  remote: string
  branch: string
  // The run's own commits not on the upstream.
  unpushed: number
  // Every commit the push sends, other work's included: "<sha> <subject>".
  commits?: string[]
  // False on main of a work repo: the push needs an MR branch.
  allowed: boolean
  // The project's registry scope (work, personal): Push all takes personal runs only.
  scope?: string
}

export const KIND_LABEL: Record<WorkKind, string> = { session: 'Session', run: 'Run', parked: 'Parked', mr: 'MR', mission: 'Mission' }

const STATES: UiState[] = ['failed', 'needs', 'working', 'paused', 'sleeping', 'queued', 'idle', 'done']
const isItem = (v: unknown): v is WorkItem => {
  const w = v as WorkItem
  return !!w && typeof w.id === 'string' && WORK_KINDS.includes(w.kind) && STATES.includes(w.state) && !!w.source
}

// Items of the work section; null while the section has no data (not loaded, or a core without the feed).
export function workOf(b: SectionBody | undefined): WorkItem[] | null {
  return Array.isArray(b?.data) ? withRunRows((b.data as unknown[]).filter(isItem)) : null
}

// The core folds a mission's runs into its attempts (item_494). The screens still read one row
// per run, so the attempts the feed describes come back as rows. item_497 shows units and drops this.
function withRunRows(items: WorkItem[]): WorkItem[] {
  const ids = new Set(items.map((w) => w.id))
  const runs = items.filter((w) => w.kind === 'mission').flatMap((m) => (m.attempts ?? []).flatMap((a): WorkItem[] => {
    const id = `run:${a.run}`
    if (!a.state || ids.has(id)) return []
    const { run, started: _s, ended: _e, account: _a, cold: _c, cost_usd: _u, state, project, title, ...rest } = a
    return [{ ...rest, id, kind: 'run', state, project: project ?? m.project, title: title ?? '', mission: m.mission, source: { section: 'dispatch', ref: run } }]
  }))
  if (!runs.length) return items
  // The core's order: state, longest wait, newest, id.
  return [...items, ...runs].sort((x, y) => STATES.indexOf(x.state) - STATES.indexOf(y.state)
    || (y.wait_s ?? -1) - (x.wait_s ?? -1) || cmp(y.since, x.since) || cmp(x.id, y.id))
}
const cmp = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0)

export function workCounts(items: WorkItem[]): Record<UiState, number> {
  const c: Record<UiState, number> = { failed: 0, needs: 0, working: 0, paused: 0, sleeping: 0, queued: 0, idle: 0, done: 0 }
  for (const w of items) c[w.state]++
  return c
}

// One Desk row: a work item alone, or a mission goal with the items it rolls up.
export interface WorkGroup { item: WorkItem; children: WorkItem[] }

// The Desk work list (item_204 option A): done items hidden, the feed order kept.
// A mission's items sit under its goal at the goal's place; an item whose mission
// has no shown goal stands alone.
export function deskWork(items: WorkItem[]): WorkGroup[] {
  const shown = items.filter((w) => w.state !== 'done')
  const goals = new Map(shown.filter((w) => w.kind === 'mission').map((w) => [w.source.ref, w]))
  const under = (w: WorkItem) => w.kind !== 'mission' && !!w.mission && goals.has(w.mission)
  return shown.filter((w) => !under(w)).map((w) => ({
    item: w,
    children: w.kind === 'mission' ? shown.filter((c) => under(c) && c.mission === w.source.ref) : [],
  }))
}

const valid = (iso: string | undefined) => !!iso && !isNaN(Date.parse(iso))

// Time line of a row: how long it waits on you, when a usage limit resets, else its age.
export function workWhen(w: WorkItem, now: Date): string {
  if (w.state === 'needs') {
    if (w.wait_s != null) return `waits ${ago(new Date(now.getTime() - w.wait_s * 1000).toISOString(), now)}`
    return valid(w.since) ? `waits ${ago(w.since!, now)}` : ''
  }
  if (w.state === 'sleeping' && valid(w.resets_at)) return `resets ${time(w.resets_at!)}`
  if (w.starts_at !== undefined) return valid(w.starts_at ?? undefined) ? `starts ${time(w.starts_at!)}` : ''
  return valid(w.since) ? ago(w.since!, now) : ''
}

// Linked missions (crow handoff / dispatch, item_203) stay "running" in the store with no run
// of their own; the core rolls their real state up in the work feed. Missions take that state,
// and a linked mission the feed no longer lists is done. Without a feed they are left as is.
export const isLinked = (m: Mission) => m.kind === 'build' && m.state === 'running' && m.runs.length === 0
const AS_MISSION: Record<UiState, MissionState> = { done: 'done', failed: 'failed', needs: 'waiting', working: 'running', paused: 'waiting', sleeping: 'queued', queued: 'queued', idle: 'running' }
export function withLinkedStates(missions: Mission[], work: WorkItem[] | null): Mission[] {
  if (!work || !missions.some(isLinked)) return missions
  const st = new Map(work.filter((w) => w.kind === 'mission').map((w) => [w.source.ref, w.state]))
  return missions.map((m) => (isLinked(m) ? { ...m, state: AS_MISSION[st.get(m.id) ?? 'done'] } : m))
}
