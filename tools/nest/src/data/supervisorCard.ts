// The supervisor card on the Desk (item_416): the droid's mood and one plain status line.
// "waiting for you" only for an owner question the supervisor holds; live children alone read
// "supervising N" (a hub at rest was once shown as needs you, 2026-12-02).
import type { Mood } from '../hero/model'

export type SupState = 'idle' | 'supervising' | 'waiting' | 'failed' | 'limit'

export interface SupChild { id: string; title: string; project: string; state: 'working' | 'needs' | 'idle' | 'failed' | 'done'; kind: 'run' | 'session' | 'mission' }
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
