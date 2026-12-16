// The supervisor card on the Desk (item_416): the droid's mood and one plain status line.
// "waiting for you" only for an owner question the supervisor holds; live children alone read
// "supervising N" (a hub at rest was once shown as needs you, 2026-12-02).
import type { Mood } from '../hero/model'
import type { Child } from '../motion/childLinks'
import type { InboxAsk } from './butler'
import type { UiState } from './state'
import type { InboxItem } from './types'
import type { WorkItem } from './work'

export type SupState = 'idle' | 'supervising' | 'waiting' | 'failed' | 'limit'

export interface SupChild { id: string; unit?: string; title: string; project: string; state: 'working' | 'needs' | 'idle' | 'failed' | 'done'; kind: 'run' | 'session' | 'mission' }
export interface SupFix { at: string; text: string; child?: string }
export interface SupervisorView {
  alive: boolean
  failed?: string
  limitUntil?: string
  ownerAsks: number
  children: SupChild[]
  fixes: SupFix[]
}

export interface SupStatus { state: SupState; mood: Mood; line: string }

const live = (c: SupChild) => c.state !== 'done'

export function supervisorStatus(v: SupervisorView): SupStatus {
  if (v.limitUntil) return { state: 'limit', mood: 'fail', line: `limit reached · back at ${v.limitUntil}` }
  if (!v.alive || v.failed) return { state: 'failed', mood: 'fail', line: v.failed ? `failed · ${v.failed}` : 'failed' }
  if (v.ownerAsks > 0) return { state: 'waiting', mood: 'ask', line: v.ownerAsks > 1 ? `waiting for you · ${v.ownerAsks} questions` : 'waiting for you' }
  const n = v.children.filter(live).length
  if (n > 0) return { state: 'supervising', mood: 'run', line: `supervising ${n}` }
  return { state: 'idle', mood: 'idle', line: 'idle' }
}

export const liveChildren = (v: SupervisorView) => v.children.filter(live)

// The supervisor's view from what Nest already reads: the children registry (item_411) named
// by their Desk units, and the asks Butler announced that are still open in the Inbox.
// No feed yet for the fix log or a usage limit: both stay empty until the core serves them.
export interface SupervisorInput {
  present: boolean
  error?: string
  children: Child[]
  work: WorkItem[] | null
  announced: InboxAsk[]
  inbox: InboxItem[]
  fixes?: SupFix[]
}

const KID_STATE: Partial<Record<UiState, SupChild['state']>> = { working: 'working', needs: 'needs', failed: 'failed', done: 'done' }
const RAW_DONE = new Set(['done', 'finished', 'exited', 'stopped', 'closed'])
const RAW_STATE: Record<string, SupChild['state']> = { running: 'working', started: 'working', setup: 'working', working: 'working', needs: 'needs', failed: 'failed' }

function unitOf(c: Child, work: WorkItem[]): WorkItem | undefined {
  if (c.kind === 'session') return c.launch_pid != null ? work.find((w) => w.kind === 'session' && w.source.ref === String(c.launch_pid)) : undefined
  return work.find((w) => (w.kind === 'run' || w.kind === 'mission') && w.source.ref === c.id)
}

export function supervisorViewOf(i: SupervisorInput): SupervisorView {
  const work = i.work ?? []
  const children: SupChild[] = i.children.filter((c) => c.live !== false).map((c) => {
    const u = unitOf(c, work)
    const raw = (c.state ?? '').toLowerCase()
    const state = u ? (KID_STATE[u.state] ?? 'idle') : RAW_DONE.has(raw) ? 'done' : (RAW_STATE[raw] ?? 'idle')
    const kind: SupChild['kind'] = c.kind === 'session' ? 'session' : u?.kind === 'mission' ? 'mission' : 'run'
    return { id: c.id, unit: u?.id, title: u?.title ?? c.id, project: u?.project ?? '', state, kind }
  })
  const open = new Set(i.inbox.filter((r) => r.state === 'open').map((r) => r.id))
  const ownerAsks = new Set(i.announced.filter((a) => open.has(`ask/${a.id}`)).map((a) => a.id)).size
  return { alive: i.present && !i.error, failed: i.error, ownerAsks, children, fixes: i.fixes ?? [] }
}
